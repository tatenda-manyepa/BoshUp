import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { runJo, type JoTurn } from "@/lib/jo/run";
import { canAnswerCustomers, hasOwnerJo, planName, whatsappSwitchedOff } from "@/lib/plans";
import type { Business } from "@/lib/types";
import { sendText, waIdToE164 } from "@/lib/whatsapp/api";

const HISTORY_LIMIT = 20;

/** Is this WhatsApp sender the business owner (their saved mobile)? */
export function isOwnerSender(business: Pick<Business, "owner_mobile">, waId: string): boolean {
  if (!business.owner_mobile) return false;
  return business.owner_mobile.replace(/\D/g, "") === waIdToE164(waId).replace(/\D/g, "");
}

/**
 * The owner texted their own business number: Jo answers them as their
 * assistant (the diary on every plan, everything on Pro), never as a customer.
 * The chat is the same one they see in the app.
 */
export async function handleOwnerMessage(
  db: SupabaseClient,
  args: { business: Business; phoneNumberId: string; token: string; waId: string; waMessageId: string; text: string; isMedia: boolean; now?: Date },
): Promise<void> {
  const { business, phoneNumberId, token, waId } = args;
  const now = args.now ?? new Date();
  // Meta can deliver the same message more than once: only answer it the first time.
  const { error: dup } = await db
    .from("jo_messages")
    .insert({ business_id: business.id, user_id: business.owner_id, role: "user", body: args.text.slice(0, 2000) || "[sent a photo or file]", created_at: now.toISOString(), wa_message_id: args.waMessageId });
  if (dup) {
    if (dup.code !== "23505") console.error("Saving owner message failed", dup.message);
    return;
  }
  await db.from("businesses").update({ owner_wa_last_inbound_at: now.toISOString() }).eq("id", business.id);
  if (whatsappSwitchedOff(business) || !canAnswerCustomers(business, now)) return;

  const send = async (body: string) => {
    await sendText(phoneNumberId, token, waId, body);
    await db.from("jo_messages").insert({ business_id: business.id, user_id: business.owner_id, role: "assistant", body, created_at: new Date(Date.now() + 1).toISOString() });
  };

  if (args.isMedia && !args.text.trim()) {
    await send("I can only read text here for now. Tell me what you need and I'll sort it.");
    return;
  }

  const { data: rows } = await db
    .from("jo_messages")
    .select("role, body")
    .eq("business_id", business.id)
    .eq("user_id", business.owner_id)
    .order("created_at", { ascending: false })
    .limit(HISTORY_LIMIT);
  const history = ((rows ?? []) as JoTurn[]).reverse();

  let reply: string;
  try {
    reply = await runJo(db, {
      businessId: business.id,
      history,
      facts: { whatsappConnected: true, planLabel: planName(business.plan), channel: "whatsapp", scope: hasOwnerJo(business, now) ? "full" : "diary" },
      now,
    });
  } catch (err) {
    console.error("Owner WhatsApp: Jo failed", err);
    reply = "Sorry, I couldn't do that just now. Try again in a minute, or use the app.";
  }
  await send(reply);
}
