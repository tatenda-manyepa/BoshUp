import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Business } from "@/lib/types";
import { notifyOwner } from "@/lib/whatsapp/notify";
import { pushToUsers, type PushMessage } from "./push";

/**
 * Tell the owner something: a phone notification from the app first. Only if
 * no device has alerts on does it fall back to the WhatsApp owner alert
 * template (decided 19 Dec 2026: app for owners, WhatsApp for customers).
 * Everything also shows in the app itself.
 */
export async function alertOwner(db: SupabaseClient, business: Business, msg: PushMessage): Promise<"push" | "whatsapp" | "none"> {
  try {
    if ((await pushToUsers(db, business.id, [business.owner_id], msg)) > 0) return "push";
  } catch (err) {
    console.error("Owner push failed", err);
  }
  return (await notifyOwner(db, business, `${msg.title}: ${msg.body}`.slice(0, 1000))) ? "whatsapp" : "none";
}
