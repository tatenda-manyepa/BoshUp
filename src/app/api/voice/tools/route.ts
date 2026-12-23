import { createAdminClient } from "@/lib/supabase/admin";
import { callTool } from "@/lib/voice/calls";
import { verifyRetell } from "@/lib/voice/retell";

export const maxDuration = 30;

/** During a call, the assistant checks the diary, books and takes messages through here. */
export async function POST(request: Request) {
  const raw = await request.text();
  if (!verifyRetell(raw, request.headers.get("x-retell-signature"))) return new Response("Invalid signature", { status: 401 });
  try {
    const { name, call, args } = JSON.parse(raw) as { name?: string; call?: { call_id?: string }; args?: Record<string, unknown> };
    if (!name || !call?.call_id) return new Response("Bad request", { status: 400 });
    return Response.json(await callTool(createAdminClient(), call.call_id, name, args ?? {}));
  } catch (err) {
    console.error("Call tool failed", err);
    return Response.json({ ok: false, reason: "internal_error", message: "Something went wrong. Apologise, and take a message with hand_over_to_owner." });
  }
}
