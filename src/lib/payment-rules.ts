/**
 * Getting paid after the job: the plain rules, kept free of the database and
 * Stripe so they can be tested.
 */

/** "£120", "120.50", "120" → pence. Null when it isn't a sensible amount. */
export function parsePounds(input: string): number | null {
  const clean = input.replace(/[£,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const pence = Math.round(Number(clean) * 100);
  if (pence < 30 || pence > 2_500_000) return null; // Stripe's minimum is 30p; £25,000 cap guards typos.
  return pence;
}

/** £120.00 style, always with pence, for messages about money owed. */
export function poundsExact(pence: number): string {
  return `£${(pence / 100).toFixed(2)}`;
}

/** The amount to suggest: the service price, less any deposit already paid. */
export function suggestedAmount(pricePence: number | null | undefined, depositPaidPence: number | null | undefined): number | null {
  if (pricePence == null || pricePence <= 0) return null;
  const left = pricePence - (depositPaidPence ?? 0);
  return left > 0 ? left : null;
}

/** The WhatsApp message with the payment link. */
export function paymentRequestText(p: { customerName: string | null; businessName: string; service: string; amountPence: number; link: string; reminder?: boolean }): string {
  const name = p.customerName?.split(" ")[0] || "there";
  const service = p.service.toLowerCase();
  return p.reminder
    ? `Hi ${name}, a friendly reminder from ${p.businessName}: ${poundsExact(p.amountPence)} is still to pay for your ${service}. You can pay securely by card, Apple Pay or Google Pay here: ${p.link} If you've already paid, thank you, and please ignore this.`
    : `Hi ${name}, thank you for choosing ${p.businessName} for your ${service}. The amount to pay is ${poundsExact(p.amountPence)}. You can pay securely by card, Apple Pay or Google Pay here: ${p.link} Reply here if you have any questions.`;
}

/** The template's four values, in the same words as the message above. */
export function paymentTemplateParams(p: { customerName: string | null; businessName: string; service: string; amountPence: number; link: string }): [string, string, string, string] {
  return [p.customerName?.split(" ")[0] || "there", p.businessName, `${p.service.toLowerCase()} (${poundsExact(p.amountPence)} to pay)`, p.link];
}

export const PAYMENT_REMINDER_DAYS = 3;

/** One polite reminder, 3 days after the link went, if it's still unpaid. */
export function isPaymentReminderDue(b: { payment_status: string; payment_requested_at: string | null; payment_reminded_at: string | null; payment_sent: string | null }, now = new Date()): boolean {
  if (b.payment_status !== "requested" || !b.payment_requested_at || b.payment_reminded_at) return false;
  return now.getTime() - Date.parse(b.payment_requested_at) >= PAYMENT_REMINDER_DAYS * 86_400_000;
}

export type PaidJob = { payment_status?: string | null; paid_pence?: number | null; paid_at?: string | null; deposit_status?: string | null; deposit_pence?: number | null; deposit_paid_at?: string | null; amount_due_pence?: number | null };

/** Money actually received for a job: the deposit (unless refunded) plus the balance. */
export function receivedPence(b: PaidJob): number {
  const deposit = b.deposit_status === "paid" ? (b.deposit_pence ?? 0) : 0;
  const balance = b.payment_status === "paid" ? (b.paid_pence ?? 0) : 0;
  return deposit + balance;
}

/** Still owed: a payment asked for and not yet paid. */
export function owedPence(b: PaidJob): number {
  return b.payment_status === "requested" ? (b.amount_due_pence ?? 0) : 0;
}

/** Money actually in during a period: deposits and upfront payments by when they were paid, balances likewise. */
export function receivedBetween(rows: PaidJob[], from: Date, to: Date): { pence: number; payments: number } {
  let pence = 0;
  let payments = 0;
  const inRange = (iso: string | null | undefined) => Boolean(iso) && Date.parse(iso!) >= from.getTime() && Date.parse(iso!) < to.getTime();
  for (const b of rows) {
    if (b.deposit_status === "paid" && inRange(b.deposit_paid_at)) {
      pence += b.deposit_pence ?? 0;
      payments++;
    }
    if (b.payment_status === "paid" && inRange(b.paid_at)) {
      pence += b.paid_pence ?? 0;
      payments++;
    }
  }
  return { pence, payments };
}

/** A set price with nothing to add (no "up to", no "plus parts"): safe to send the link straight away. */
export function isFixedPrice(s: { price_from_pence?: number | null; price_to_pence?: number | null; price_note?: string | null } | null | undefined): boolean {
  if (!s?.price_from_pence || s.price_from_pence <= 0) return false;
  if (s.price_to_pence != null && s.price_to_pence !== s.price_from_pence) return false;
  return !s.price_note?.trim();
}
