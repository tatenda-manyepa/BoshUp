import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { connectAccountFor } from "@/lib/deposits";
import { env } from "@/lib/env";
import { inServiceWindow, recordOutbound } from "@/lib/conversations";
import { alertOwner } from "@/lib/owner-alert";
import { hasAnyPlan, hasPro, type BillingFields } from "@/lib/plans";
import { stripe } from "@/lib/stripe";
import { newToken } from "@/lib/team";
import type { Business, Conversation } from "@/lib/types";
import { e164ToWaId, sendText } from "@/lib/whatsapp/api";
import { businessWhatsApp, sendJobTemplate } from "@/lib/whatsapp/handoff-template";
import { isPaymentReminderDue, paymentRequestText, paymentTemplateParams, poundsExact } from "./payment-rules";

/**
 * Getting paid after the job. The owner taps "Job done, get paid": BoshUp!
 * sends the customer a link (/pay/<token>) that opens a Stripe checkout on the
 * trader's own account, so the money goes straight to them. Cash and bank
 * transfers are just recorded. On Pro, one reminder after 3 days if it's still unpaid.
 */

/** Getting paid comes with every plan (and the trial). The automatic reminder is Pro (see sendDuePaymentReminders). */
export function hasPayments(b: BillingFields, now = new Date()): boolean {
  return hasAnyPlan(b, now);
}

export const payLink = (token: string) => `${env.appUrl()}/pay/${token}`;

type JobRow = {
  id: string;
  business_id: string;
  conversation_id: string | null;
  status: string;
  payment_status: string;
  amount_due_pence: number | null;
  payment_token: string | null;
  payment_session_id: string | null;
  payment_session_url: string | null;
  payment_session_at: string | null;
  payment_requested_at: string | null;
  payment_reminded_at: string | null;
  payment_sent: string | null;
  customers: { name: string | null; phone: string | null; wa_id: string | null; opted_out_at: string | null } | null;
  services: { name: string } | null;
};
const JOB_SELECT =
  "id, business_id, conversation_id, status, payment_status, amount_due_pence, payment_token, payment_session_id, payment_session_url, payment_session_at, payment_requested_at, payment_reminded_at, payment_sent, customers(name, phone, wa_id, opted_out_at), services(name)";

async function loadJob(db: SupabaseClient, filter: { id?: string; token?: string }) {
  let q = db.from("bookings").select(JOB_SELECT);
  q = filter.id ? q.eq("id", filter.id) : q.eq("payment_token", filter.token ?? "");
  const { data } = await q.maybeSingle<JobRow>();
  return data;
}

/**
 * Send the customer their payment link on WhatsApp: a normal message if
 * they've written in the last 24 hours (or it's the practise chat), otherwise
 * the payment_request template. "manual" when it can't go, so the owner sends it.
 */
async function sendLink(db: SupabaseClient, business: Business, job: JobRow, amountPence: number, reminder: boolean): Promise<"sent" | "manual"> {
  const link = payLink(job.payment_token!);
  const words = { customerName: job.customers?.name ?? null, businessName: business.name, service: job.services?.name ?? "job", amountPence, link };
  const text = paymentRequestText({ ...words, reminder });
  let conversation: Conversation | null = null;
  if (job.conversation_id) {
    const { data } = await db.from("conversations").select("*").eq("id", job.conversation_id).maybeSingle<Conversation>();
    conversation = data ?? null;
  }
  const meta = { kind: reminder ? "payment_reminder" : "payment_request", booking_id: job.id };
  // Practise chat: it just shows there.
  if (conversation?.channel === "test") {
    await recordOutbound(db, conversation, "agent", text, { meta });
    return "sent";
  }
  if (job.customers?.opted_out_at) return "manual";
  const waId = job.customers?.wa_id || (job.customers?.phone ? e164ToWaId(job.customers.phone) : null);
  if (!waId) return "manual";
  const wa = await businessWhatsApp(db, business.id);
  if (!wa) return "manual";
  try {
    let messageId: string | null = null;
    if (conversation && inServiceWindow(conversation)) messageId = await sendText(wa.account.phone_number_id, wa.token, waId, text);
    else messageId = await sendJobTemplate(db, business.id, `+${waId}`, "payment_request", paymentTemplateParams(words));
    if (!messageId) return "manual";
    if (conversation) await recordOutbound(db, conversation, "agent", text, { waMessageId: messageId === "sent" ? null : messageId, meta });
    return "sent";
  } catch (err) {
    console.error("Payment link not sent", job.id, err);
    return "manual";
  }
}

/** The customer already paid by card, so there's nothing to ask for or record. */
export class AlreadyPaidError extends Error {
  constructor() {
    super("The customer has already paid for this by card.");
  }
}

/**
 * Ask Stripe about the last checkout opened for this job. Paid (even if the
 * customer closed the page before we heard) is recorded now, so nobody is
 * chased for, or charged for, something they've paid.
 */
async function lastCheckout(db: SupabaseClient, job: Pick<JobRow, "id" | "business_id" | "payment_session_id">): Promise<"paid" | "open" | "processing" | "none"> {
  if (!job.payment_session_id || !env.stripeConfigured()) return "none";
  const acct = await connectAccountFor(db, job.business_id);
  if (!acct) return "none";
  const s = await stripe<SessionState & { status?: string }>("GET", `checkout/sessions/${job.payment_session_id}`, {}, undefined, acct.account_id);
  if (s.payment_status === "paid") {
    await markCardPaid(db, job.id, s);
    return "paid";
  }
  if (s.status === "complete") return "processing";
  return s.status === "open" ? "open" : "none";
}

/** Before the amount changes or the job is marked paid another way: close the old checkout, so it can't be paid as well. */
async function closeCheckout(db: SupabaseClient, job: Pick<JobRow, "id" | "business_id" | "payment_session_id" | "payment_status">) {
  if (job.payment_status === "paid") throw new AlreadyPaidError();
  const state = await lastCheckout(db, job);
  if (state === "paid" || state === "processing") throw new AlreadyPaidError();
  if (state !== "open") return;
  const acct = await connectAccountFor(db, job.business_id);
  if (acct) await stripe("POST", `checkout/sessions/${job.payment_session_id}/expire`, {}, undefined, acct.account_id);
}

/** Ask for payment after the job. Marks the job done. Returns how the link went and the link itself. */
export async function requestJobPayment(db: SupabaseClient, business: Business, bookingId: string, amountPence: number): Promise<{ sent: "sent" | "manual"; link: string }> {
  const job = await loadJob(db, { id: bookingId });
  if (!job || job.business_id !== business.id) throw new Error("Booking not found");
  await closeCheckout(db, job);
  const token = job.payment_token ?? newToken();
  const now = new Date().toISOString();
  // A new amount means a new checkout; the old one (if any) is dropped.
  const { error } = await db
    .from("bookings")
    .update({ status: job.status === "cancelled" ? job.status : "completed", payment_status: "requested", amount_due_pence: amountPence, payment_token: token, payment_session_id: null, payment_session_url: null, payment_session_at: null, payment_requested_at: now, payment_reminded_at: null })
    .eq("id", job.id);
  if (error) throw new Error(`Saving payment request failed: ${error.message}`);
  const sent = await sendLink(db, business, { ...job, payment_token: token }, amountPence, false);
  await db.from("bookings").update({ payment_sent: sent }).eq("id", job.id);
  return { sent, link: payLink(token) };
}

/** Cash, bank transfer or anything else the owner took themselves. */
export async function recordJobPaid(db: SupabaseClient, businessId: string, bookingId: string, amountPence: number, method: "cash" | "bank" | "other") {
  const job = await loadJob(db, { id: bookingId });
  if (!job || job.business_id !== businessId) throw new Error("Booking not found");
  await closeCheckout(db, job);
  const { error } = await db
    .from("bookings")
    .update({ status: "completed", payment_status: "paid", paid_pence: amountPence, payment_method: method, paid_at: new Date().toISOString() })
    .eq("id", bookingId)
    .eq("business_id", businessId);
  if (error) throw new Error(`Saving payment failed: ${error.message}`);
}

/**
 * Where /pay/<token> sends the customer: Stripe's checkout for the amount owed
 * (reused for 20 hours, then a fresh one), or the thank-you page once paid.
 */
export async function checkoutForToken(db: SupabaseClient, token: string): Promise<{ url: string } | { paid: string } | null> {
  const job = await loadJob(db, { token });
  if (!job) return null;
  if (job.payment_status === "paid") return { paid: job.id };
  if (job.payment_status !== "requested" || !job.amount_due_pence) return null;
  const last = await lastCheckout(db, job);
  if (last === "paid" || last === "processing") return { paid: job.id };
  if (last === "open" && job.payment_session_url && job.payment_session_at && Date.now() - Date.parse(job.payment_session_at) < 20 * 3_600_000) return { url: job.payment_session_url };
  const [acct, { data: business }] = await Promise.all([
    connectAccountFor(db, job.business_id),
    db.from("businesses").select("id, name").eq("id", job.business_id).maybeSingle<{ id: string; name: string }>(),
  ]);
  if (!acct?.charges_enabled || !business || !env.stripeConfigured()) return null;
  const service = job.services?.name ?? "Job";
  const session = await stripe<{ id: string; url: string }>(
    "POST",
    "checkout/sessions",
    {
      mode: "payment",
      line_items: [{ quantity: 1, price_data: { currency: "gbp", unit_amount: job.amount_due_pence, product_data: { name: `${service}, ${business.name}` } } }],
      payment_intent_data: { description: `${service} with ${business.name}`, metadata: { booking_id: job.id, business_id: job.business_id } },
      metadata: { booking_id: job.id, business_id: job.business_id, kind: "boshup_job_payment" },
      success_url: `${env.appUrl()}/paid?b=${job.id}&k=job&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${env.appUrl()}/paid?b=${job.id}&k=job&cancelled=1`,
      expires_at: Math.floor(Date.now() / 1000) + 23 * 3600,
    },
    undefined,
    acct.account_id,
  );
  await db.from("bookings").update({ payment_session_id: session.id, payment_session_url: session.url, payment_session_at: new Date().toISOString() }).eq("id", job.id);
  return { url: session.url };
}

type SessionState = { id: string; payment_status?: string; payment_intent?: string | null; amount_total?: number | null; metadata?: Record<string, string> };

async function markCardPaid(db: SupabaseClient, bookingId: string, s: SessionState) {
  const { data } = await db
    .from("bookings")
    .update({ payment_status: "paid", paid_pence: s.amount_total ?? null, payment_method: "card", paid_at: new Date().toISOString(), payment_intent: typeof s.payment_intent === "string" ? s.payment_intent : null })
    .eq("id", bookingId)
    .neq("payment_status", "paid")
    .select("id, business_id, paid_pence, services(name), customers(name)")
    .maybeSingle<{ id: string; business_id: string; paid_pence: number | null; services: { name: string } | null; customers: { name: string | null } | null }>();
  if (!data) return; // already marked
  const { data: business } = await db.from("businesses").select("*").eq("id", data.business_id).maybeSingle<Business>();
  if (!business) return;
  await alertOwner(db, business, {
    title: "Payment received",
    body: `${data.customers?.name ?? "A customer"} paid ${poundsExact(data.paid_pence ?? 0)} for ${data.services?.name ?? "their job"}. It's in your Stripe account.`,
    url: "/app/money",
    tag: `payment-${data.id}`,
  }).catch((err) => console.error("Payment alert failed", err));
}

/** From the thank-you page: ask Stripe if this checkout was paid. Safe to call more than once. */
export async function settleJobPayment(db: SupabaseClient, bookingId: string, sessionId: string | null): Promise<boolean> {
  const { data: b } = await db.from("bookings").select("id, business_id, payment_status").eq("id", bookingId).maybeSingle<{ id: string; business_id: string; payment_status: string }>();
  if (!b) return false;
  if (b.payment_status === "paid") return true;
  if (!sessionId || !/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return false;
  const acct = await connectAccountFor(db, b.business_id);
  if (!acct) return false;
  const s = await stripe<SessionState>("GET", `checkout/sessions/${sessionId}`, {}, undefined, acct.account_id);
  if (s.payment_status !== "paid" || s.metadata?.booking_id !== b.id || s.metadata?.kind !== "boshup_job_payment") return false;
  await markCardPaid(db, b.id, s);
  return true;
}

/** From the Connect webhook: a job payment checkout finished. */
export async function jobPaymentSessionCompleted(db: SupabaseClient, s: SessionState) {
  const bookingId = s.metadata?.booking_id;
  if (!bookingId || s.metadata?.kind !== "boshup_job_payment" || s.payment_status !== "paid") return;
  await markCardPaid(db, bookingId, s);
}

/**
 * Runs on the 15-minute job: one reminder 3 days after the link, and a nudge to
 * the owner. Pro, Growth and the trial; on Starter the owner resends the link
 * from Money. Starter jobs are still claimed, so they don't hold up the queue
 * or all get chased at once if the owner moves to Pro later.
 */
export async function sendDuePaymentReminders(db: SupabaseClient, now = new Date()): Promise<{ reminded: number }> {
  const cutoff = new Date(now.getTime() - 3 * 86_400_000).toISOString();
  const { data, error } = await db.from("bookings").select(JOB_SELECT).eq("payment_status", "requested").is("payment_reminded_at", null).lte("payment_requested_at", cutoff).limit(50).returns<JobRow[]>();
  if (error) throw new Error(`Loading unpaid jobs failed: ${error.message}`);
  let reminded = 0;
  for (const job of data ?? []) {
    if (!isPaymentReminderDue(job, now) || !job.payment_token || !job.amount_due_pence) continue;
    // Paid without us hearing? Then there's nothing to chase. If Stripe can't say, wait for the next run.
    const last = await lastCheckout(db, job).catch((err) => {
      console.error("Checking payment failed", job.id, err);
      return "processing" as const;
    });
    if (last === "paid" || last === "processing") continue;
    // Claim it first so two runs never both send.
    const { data: claimed } = await db.from("bookings").update({ payment_reminded_at: now.toISOString() }).eq("id", job.id).is("payment_reminded_at", null).select("id").maybeSingle();
    if (!claimed) continue;
    const { data: business } = await db.from("businesses").select("*").eq("id", job.business_id).maybeSingle<Business>();
    if (!business || !hasPro(business, now)) continue;
    const sent = await sendLink(db, business, job, job.amount_due_pence, true);
    await alertOwner(db, business, {
      title: "Still unpaid",
      body: `${job.customers?.name ?? "A customer"} hasn't paid ${poundsExact(job.amount_due_pence)} for ${job.services?.name ?? "their job"} yet. ${sent === "sent" ? "We've sent them a friendly reminder." : "Tap to send them a reminder."}`,
      url: "/app/money",
      tag: `unpaid-${job.id}`,
    }).catch((err) => console.error("Unpaid alert failed", err));
    reminded++;
  }
  return { reminded };
}

/** The ready-made WhatsApp message for the owner to send from their own phone. */
export function paymentShareLink(phone: string | null, words: { customerName: string | null; businessName: string; service: string; amountPence: number; link: string }): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(paymentRequestText(words))}`;
}

/**
 * Penny's "Send them a reminder", after the owner taps it: a friendly reminder to every
 * customer who still owes, unless they had one in the last day.
 */
export async function chaseUnpaid(db: SupabaseClient, business: Business, now = new Date()): Promise<{ sent: number; manual: number }> {
  const dayAgo = new Date(now.getTime() - 86_400_000).toISOString();
  const { data, error } = await db
    .from("bookings")
    .select(JOB_SELECT)
    .eq("business_id", business.id)
    .eq("payment_status", "requested")
    .lte("payment_requested_at", dayAgo)
    .limit(50)
    .returns<JobRow[]>();
  if (error) throw new Error(`Loading unpaid jobs failed: ${error.message}`);
  let sent = 0;
  let manual = 0;
  for (const job of data ?? []) {
    if (!job.payment_token || !job.amount_due_pence) continue;
    if (job.payment_reminded_at && Date.parse(job.payment_reminded_at) > Date.parse(dayAgo)) continue;
    const last = await lastCheckout(db, job).catch(() => "processing" as const);
    if (last === "paid" || last === "processing") continue;
    await db.from("bookings").update({ payment_reminded_at: now.toISOString() }).eq("id", job.id);
    if ((await sendLink(db, business, job, job.amount_due_pence, true)) === "sent") sent++;
    else manual++;
  }
  return { sent, manual };
}
