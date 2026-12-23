import { opsAlert } from "@/lib/ops-alert";
import { createAdminClient } from "@/lib/supabase/admin";
import { callEvent } from "@/lib/voice/calls";
import { verifyRetell, type RetellCall } from "@/lib/voice/retell";

export const maxDuration = 60;

/** Retell tells us when a call has ended and when its summary is ready. An error makes it try again. */
export async function POST(request: Request) {
  const raw = await request.text();
  if (!verifyRetell(raw, request.headers.get("x-retell-signature"))) return new Response("Invalid signature", { status: 401 });
  try {
    const { event, call } = JSON.parse(raw) as { event?: string; call?: RetellCall };
    if (event && call?.call_id) await callEvent(createAdminClient(), event, call);
    return new Response(null, { status: 204 });
  } catch (err) {
    console.error("Call event failed", err);
    await opsAlert("voice-event", "finishing a phone call failed (it will be retried)", err);
    return new Response("Try again", { status: 500 });
  }
}
