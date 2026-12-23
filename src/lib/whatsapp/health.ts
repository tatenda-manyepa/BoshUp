import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { opsAlert } from "@/lib/ops-alert";
import { alertOwner } from "@/lib/owner-alert";
import type { Business } from "@/lib/types";
import { GraphError } from "./api";

/** Meta's code for "this access token no longer works" (password changed, access removed, expired). */
const TOKEN_DEAD = 190;
/** Meta's code for "this WhatsApp account has no working payment method", which blocks templates such as reminders. */
export const NEEDS_PAYMENT_METHOD = 131042;

/** Worth trying again shortly: Meta is busy, slow or down, rather than saying no to this message. */
export function isTemporary(err: unknown): boolean {
  if (err instanceof GraphError) return err.status >= 500 || err.status === 429;
  return err instanceof Error && ["TimeoutError", "AbortError", "TypeError"].includes(err.name); // no answer from Meta
}

/**
 * After a failed send: if Meta says the connection itself is dead, show it in
 * Settings and tell the owner once, instead of failing quietly on every message.
 */
export async function noteSendFailure(db: SupabaseClient, businessId: string, err: unknown): Promise<void> {
  if (!(err instanceof GraphError) || err.code !== TOKEN_DEAD) return;
  const { data: changed } = await db
    .from("whatsapp_accounts")
    .update({ status: "error", last_error: "WhatsApp has disconnected BoshUp! from this number. Connect it again below." })
    .eq("business_id", businessId)
    .eq("status", "connected")
    .select("business_id")
    .maybeSingle();
  if (!changed) return; // already known
  const { data: business } = await db.from("businesses").select("*").eq("id", businessId).maybeSingle<Business>();
  if (business) {
    await alertOwner(db, business, {
      title: "WhatsApp needs reconnecting",
      body: `${business.agent_name || "Jo"} can't reply to customers until you connect your number again. Tap to do it now.`,
      url: "/app/settings/whatsapp",
      tag: "whatsapp-down",
      urgent: true,
    }).catch((e) => console.error("Reconnect alert failed", e));
  }
  await opsAlert(`whatsapp-token:${businessId}`, "a business's WhatsApp connection stopped working", err);
}
