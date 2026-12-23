import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { deliver, inServiceWindow, recordOutbound } from "@/lib/conversations";
import { env } from "@/lib/env";
import { alertOwner } from "@/lib/owner-alert";
import { canAnswerCustomers, isSuspended, whatsappSwitchedOff } from "@/lib/plans";
import type { Business, Conversation, Customer } from "@/lib/types";
import { e164ToWaId } from "@/lib/whatsapp/api";
import { sendJobTemplate } from "@/lib/whatsapp/handoff-template";
import { bookable, hasQuotes, isExpired, notReady, pounds, quoteName, quoteTemplateParams, quoteText, quoteTotal, validUntil, type Quote } from "./rules";

export const quoteLink = (q: Pick<Quote, "token">): string => `${env.appUrl()}/quote/${q.token}`;

/** The message and a wa.me link for the owner to send it themselves. */
export function quoteShare(q: Quote, business: Pick<Business, "name" | "timezone">, customer: Pick<Customer, "name" | "phone" | "wa_id"> | null): { text: string; url: string } {
  const text = quoteText({ customerName: customer?.name ?? null, businessName: business.name, title: q.title, totalPence: q.total_pence ?? 0, link: quoteLink(q), validUntil: q.valid_until!, timezone: business.timezone });
  const digits = customer?.wa_id || (customer?.phone ? e164ToWaId(customer.phone) : "");
  return { text, url: `https://wa.me/${digits}?text=${encodeURIComponent(text)}` };
}

export type SendResult = { ok: true; how: "sent" | "manual"; share: string | null } | { ok: false; error: string };

/**
 * The owner approved: send the quote. Only ever called from the owner's own
 * tap, and only for the exact version they were looking at.
 */
export async function sendQuote(db: SupabaseClient, business: Business, quoteId: string, version: number, now = new Date()): Promise<SendResult> {
  if (!hasQuotes(business, now)) return { ok: false, error: "Quotes come with Pro and Growth." };
  const { data: q } = await db.from("quotes").select("*").eq("id", quoteId).eq("business_id", business.id).maybeSingle<Quote>();
  if (!q) return { ok: false, error: "That quote isn't there any more." };
  if (q.status === "sent" || q.status === "accepted") return { ok: false, error: "This quote has already been sent." };
  if (q.status !== "draft") return { ok: false, error: "This quote isn't ready to send." };
  if (q.version !== version) return { ok: false, error: "This quote has changed since you opened it. Check it again, then send." };
  const problem = notReady(q.lines);
  if (problem) return { ok: false, error: problem };

  const sending = { status: "sent" as const, total_pence: quoteTotal(q.lines)!, valid_until: validUntil(now, business.quote_valid_days ?? 30, business.timezone), sent_at: now.toISOString(), sent_how: "manual" as const };
  // Marked first, so the link works the moment it arrives and two taps can't send it twice.
  const { data: mine } = await db.from("quotes").update(sending).eq("id", q.id).eq("status", "draft").eq("version", version).select("id").maybeSingle();
  if (!mine) return { ok: false, error: "This quote has just changed. Check it again, then send." };
  const quote: Quote = { ...q, ...sending };
  // A new quote in the same chat takes the place of the last one.
  if (q.conversation_id) await db.from("quotes").update({ status: "replaced" }).eq("conversation_id", q.conversation_id).eq("status", "sent").neq("id", q.id);

  const { data: customer } = q.customer_id ? await db.from("customers").select("*").eq("id", q.customer_id).maybeSingle<Customer>() : { data: null };
  const { data: conversation } = q.conversation_id ? await db.from("conversations").select("*").eq("id", q.conversation_id).maybeSingle<Conversation>() : { data: null };
  const share = quoteShare(quote, business, customer);
  const done = async (): Promise<SendResult> => {
    await db.from("quotes").update({ sent_how: "sent" }).eq("id", q.id);
    return { ok: true, how: "sent", share: null };
  };

  if (conversation && (conversation.channel !== "whatsapp" || inServiceWindow(conversation, now))) {
    // Only offer tap answers while the assistant is there to act on them.
    const listening = business.agent_enabled && !conversation.agent_paused && canAnswerCustomers(business, now);
    if ((await deliver(db, conversation, "agent", `${share.text}${listening ? "\n[buttons: Yes, go ahead | I have a question]" : ""}`)).ok) return done();
  }
  const waId = customer?.wa_id || (customer?.phone ? e164ToWaId(customer.phone) : null);
  if (!q.is_test && waId && !customer?.opted_out_at && !whatsappSwitchedOff(business)) {
    const id = await sendJobTemplate(db, business.id, `+${waId}`, "quote_ready", quoteTemplateParams({ customerName: customer?.name ?? null, businessName: business.name, title: q.title, totalPence: quote.total_pence!, link: quoteLink(q), validUntil: quote.valid_until!, timezone: business.timezone }));
    if (id) {
      if (conversation) await recordOutbound(db, conversation, "agent", share.text, { waMessageId: id === "sent" ? null : id, meta: { kind: "quote", quote_id: q.id } });
      return done();
    }
  }
  return { ok: true, how: "manual", share: share.url };
}

export type AnswerResult = { ok: true; quote: Quote; bookable: boolean } | { ok: false; reason: "gone" | "changed" | "expired" | "answered"; error: string };

/**
 * The customer says yes or no, on the quote's page or in the chat. Only the
 * exact version they were shown can be accepted, once, while it's still valid.
 */
export async function answerQuote(db: SupabaseClient, business: Business, q: Quote, accept: boolean, version: number, now = new Date()): Promise<AnswerResult> {
  if (isSuspended(business)) return { ok: false, reason: "gone", error: "This quote isn't available. Please contact the business." };
  if (q.status === "accepted" || q.status === "declined") return { ok: false, reason: "answered", error: `This quote has already been ${q.status}.` };
  if (q.status !== "sent") return { ok: false, reason: "gone", error: "This quote has been changed or withdrawn. Ask the business for the latest one." };
  if (q.version !== version) return { ok: false, reason: "changed", error: "This quote has changed. Please read it again." };
  if (accept && isExpired(q, now)) return { ok: false, reason: "expired", error: "This quote has run out. Ask the business for a new one." };
  const patch = { status: accept ? ("accepted" as const) : ("declined" as const), responded_at: now.toISOString() };
  const { data: mine } = await db.from("quotes").update(patch).eq("id", q.id).eq("status", "sent").eq("version", version).select("id").maybeSingle();
  if (!mine) return { ok: false, reason: "changed", error: "This quote has just changed. Please open it again." };

  const { data: customer } = q.customer_id ? await db.from("customers").select("name, phone").eq("id", q.customer_id).maybeSingle<Pick<Customer, "name" | "phone">>() : { data: null };
  const who = customer?.name || "A customer";
  const canBook = bookable(q);
  if (!q.is_test) {
    if (accept && !canBook) {
      await db.from("handovers").insert({
        business_id: business.id,
        conversation_id: q.conversation_id,
        reason: "quote_accepted",
        summary: `${who}${customer?.phone ? ` (${customer.phone})` : ""} accepted ${quoteName(q).toLowerCase()}${q.title ? `, ${q.title}` : ""}, ${pounds(q.total_pence ?? 0)}. Agree a date with them.`,
        urgent: false,
      });
    }
    await alertOwner(db, business, {
      title: accept ? `${who} accepted your quote` : `${who} said no to your quote`,
      body: `${quoteName(q)}${q.title ? `, ${q.title}` : ""}, ${pounds(q.total_pence ?? 0)}.${accept ? (canBook ? ` ${business.agent_name || "Jo"} is asking them to pick a time.` : " Agree a date with them.") : ""}`,
      url: `/app/quotes/${q.id}`,
      tag: `quote-${q.id}`,
    });
  }
  return { ok: true, quote: { ...q, ...patch }, bookable: canBook };
}

/** Accepted on the web page: carry on in the chat, if WhatsApp still allows it. */
export async function inviteToBook(db: SupabaseClient, business: Business, q: Quote, now = new Date()): Promise<boolean> {
  if (!q.conversation_id) return false;
  const { data: conversation } = await db.from("conversations").select("*").eq("id", q.conversation_id).maybeSingle<Conversation>();
  if (!conversation || (conversation.channel === "whatsapp" && !inServiceWindow(conversation, now))) return false;
  const listening = business.agent_enabled && !conversation.agent_paused && canAnswerCustomers(business, now);
  const thanks = `Thank you for accepting ${quoteName(q).toLowerCase()}${q.title ? ` (${q.title})` : ""}.`;
  const text = bookable(q) && listening ? `${thanks} When would suit you?\n[buttons: Show me times]` : `${thanks} ${business.owner_name || business.name} will be in touch to arrange a time.`;
  return (await deliver(db, conversation, "agent", text)).ok;
}
