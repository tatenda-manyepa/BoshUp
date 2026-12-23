import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { deliver, inServiceWindow, recordOutbound, whatsappConversation } from "@/lib/conversations";
import { whatsappSwitchedOff } from "@/lib/plans";
import { pushToUsers } from "@/lib/push";
import type { Business, Conversation } from "@/lib/types";
import { sendSms } from "@/lib/sms";
import { isUkMobile } from "@/lib/voice/rules";
import { sendJobTemplate } from "@/lib/whatsapp/handoff-template";
import { e164ToWaId } from "@/lib/whatsapp/api";

type Row = {
  id: string;
  source: string;
  conversation_id: string | null;
  customer_id: string | null;
  customers: { name: string | null; phone: string | null; wa_id: string | null; opted_out_at: string | null } | null;
  services: { name: string } | null;
};

/**
 * Tell the customer the owner confirmed, declined or cancelled their booking.
 * A normal WhatsApp message if they've written in the last 24 hours, otherwise
 * the job_update template. If neither can go, it's put under "Needs you" so
 * the owner tells them, rather than the customer never hearing.
 */
export async function updateCustomer(db: SupabaseClient, business: Business, bookingId: string, words: { text: string; update: string }, now = new Date()): Promise<"sent" | "manual" | "none"> {
  const { data: b } = await db
    .from("bookings")
    .select("id, source, conversation_id, customer_id, customers(name, phone, wa_id, opted_out_at), services(name)")
    .eq("id", bookingId)
    .eq("business_id", business.id)
    .maybeSingle<Row>();
  if (!b) return "none";
  let conversation: Conversation | null = null;
  if (b.conversation_id) {
    const { data } = await db.from("conversations").select("*").eq("id", b.conversation_id).eq("business_id", business.id).maybeSingle<Conversation>();
    conversation = data ?? null;
  }
  // Booked on a phone call: the update goes to their WhatsApp.
  if (conversation?.channel === "voice") {
    conversation = b.customer_id && b.customers ? await whatsappConversation(db, business.id, { id: b.customer_id, phone: b.customers.phone, wa_id: b.customers.wa_id }) : null;
  }
  // The practise chat just shows it. A message in the 24-hour window goes as normal.
  if (conversation && (conversation.channel !== "whatsapp" || inServiceWindow(conversation, now))) {
    if ((await deliver(db, conversation, "agent", words.text)).ok) return "sent";
  }
  if (b.source === "test") return "none";
  const waId = b.customers?.wa_id || (b.customers?.phone ? e164ToWaId(b.customers.phone) : null);
  if (!waId && !conversation) return "none"; // added by hand with no number: only the owner knows how to reach them
  if (waId && !b.customers?.opted_out_at && !whatsappSwitchedOff(business)) {
    const name = b.customers?.name?.split(" ")[0] || "there";
    const service = b.services?.name?.toLowerCase() ?? "booking";
    const messageId = await sendJobTemplate(db, business.id, `+${waId}`, "job_update", [name, service, business.name, words.update]);
    if (messageId) {
      const text = `Hi ${name}, an update about your ${service} with ${business.name}: ${words.update} Reply here if you have any questions.`;
      if (conversation) await recordOutbound(db, conversation, "agent", text, { waMessageId: messageId === "sent" ? null : messageId, meta: { kind: "job_update", booking_id: b.id } });
      return "sent";
    }
    if (b.source === "voice" && isUkMobile(b.customers?.phone) && (await sendSms(b.customers.phone, `${words.text} From ${business.name}.`))) return "sent";
  }
  await db.from("handovers").insert({
    business_id: business.id,
    conversation_id: b.conversation_id,
    reason: "tell_the_customer",
    summary: `WhatsApp couldn't reach ${b.customers?.name || "the customer"}${b.customers?.phone ? ` (${b.customers.phone})` : ""}. Please let them know: ${words.update}`,
    urgent: false,
  });
  return "manual";
}

/** Whoever the job was passed to hears that it's off. Returns a name the owner still needs to tell, if any. */
export async function tellDoerCancelled(db: SupabaseClient, business: Pick<Business, "id" | "name">, b: { id: string; assigned_to?: string | null; sub_name?: string | null; handoff_status?: string | null }, when: string): Promise<string | null> {
  if (b.assigned_to) {
    const reached = await pushToUsers(db, business.id, [b.assigned_to], { title: "Job cancelled", body: `${business.name}: the job on ${when} is off.`, url: "/app/diary", tag: `job-${b.id}` }).catch(() => 0);
    if (reached) return null;
    const { data: m } = await db.from("business_members").select("display_name").eq("business_id", business.id).eq("user_id", b.assigned_to).maybeSingle<{ display_name: string | null }>();
    return m?.display_name || "your team member";
  }
  return b.sub_name && b.handoff_status !== "declined" ? b.sub_name : null;
}
