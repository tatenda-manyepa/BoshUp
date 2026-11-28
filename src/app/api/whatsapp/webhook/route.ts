import { after, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { processWebhook } from "@/lib/whatsapp/inbound";
import { verifySignature } from "@/lib/whatsapp/signature";

// Replies take a few seconds (Claude + tools), so allow time after responding.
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
  // Store first, so nothing is lost if processing fails.
  const { data: event } = await db
    .from("webhook_events")
    .insert({ provider: "whatsapp", payload })
    .select("id")
    .single();

  // Answer Meta straight away; do the slow work after the response is sent.
  after(async () => {
    try {
      await processWebhook(db, payload as Parameters<typeof processWebhook>[1]);
      if (event) await db.from("webhook_events").update({ processed_at: new Date().toISOString() }).eq("id", event.id);
    } catch (err) {
      console.error("WhatsApp webhook processing failed", err);
      if (event) await db.from("webhook_events").update({ error: String(err) }).eq("id", event.id);
    }
  });

  return new Response("OK", { status: 200 });
}
