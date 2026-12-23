import type { NextRequest } from "next/server";
import { env } from "@/lib/env";
import { opsAlert } from "@/lib/ops-alert";
import { createAdminClient } from "@/lib/supabase/admin";
import { processWebhook } from "@/lib/whatsapp/inbound";
import { verifySignature } from "@/lib/whatsapp/signature";

// Replies take a few seconds (Claude + tools). We finish the reply before answering
// Meta: Netlify stops the function as soon as the response is sent, so work left
// for later (after()) was cut off. Meta retries are safe: repeats are ignored.
export const maxDuration = 60;

/** Meta calls this once when you save the webhook URL, to check the verify token. */
export function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  if (params.get("hub.mode") === "subscribe" && params.get("hub.verify_token") === env.whatsappVerifyToken()) {
    return new Response(params.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

/** Every incoming WhatsApp message and status update arrives here. */
export async function POST(request: NextRequest) {
  const raw = await request.text();
  if (!verifySignature(raw, request.headers.get("x-hub-signature-256"), env.metaAppSecret())) {
    return new Response("Invalid signature", { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }

  const db = createAdminClient();
  // Store first, so nothing is lost if processing fails: the 15-minute job retries
  // anything left unfinished. If even that fails, a 500 makes Meta send it again.
  const { data: event, error: saveError } = await db
    .from("webhook_events")
    .insert({ provider: "whatsapp", payload })
    .select("id")
    .single();
  if (saveError) {
    console.error("WhatsApp delivery not saved", saveError.message);
    return new Response("Try again", { status: 500 });
  }

  try {
    await processWebhook(db, payload as Parameters<typeof processWebhook>[1]);
    if (event) await db.from("webhook_events").update({ processed_at: new Date().toISOString() }).eq("id", event.id);
  } catch (err) {
    console.error("WhatsApp webhook processing failed", err);
    if (event) await db.from("webhook_events").update({ error: String(err).slice(0, 1000) }).eq("id", event.id);
    await opsAlert("webhook", "a WhatsApp message failed (it will be retried)", err);
  }

  return new Response("OK", { status: 200 });
}
