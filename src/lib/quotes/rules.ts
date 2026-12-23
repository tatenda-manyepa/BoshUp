/**
 * JobQuote: the plain rules, kept free of the database and Claude so they can
 * be tested. The AI only picks lines from the owner's price list and how many;
 * every price and total is worked out here.
 */
import { DateTime } from "luxon";
import { access, isSuspended, type BillingFields } from "@/lib/plans";
import type { Service } from "@/lib/types";

export type QuoteStatus = "drafting" | "draft" | "sent" | "accepted" | "declined" | "dismissed" | "replaced";

export type QuoteLine = {
  name: string;
  unit: string;
  qty: number;
  /** Null until the owner fills it in: not on their price list. */
  unit_pence: number | null;
  /** For the owner only: why it's there, or what to check. */
  hint?: string | null;
  /** For the owner only: the quantity was judged from a photo or assumed, not said by the customer. */
  estimated?: boolean;
};

export type Quote = {
  id: string;
  business_id: string;
  conversation_id: string | null;
  customer_id: string | null;
  service_id: string | null;
  number: number | null;
  token: string;
  status: QuoteStatus;
  is_test: boolean;
  title: string | null;
  request: string | null;
  postcode: string | null;
  photos: string[];
  lines: QuoteLine[];
  total_pence: number | null;
  duration_minutes: number | null;
  note: string | null;
  checks: string[];
  by_ai: boolean;
  version: number;
  attempts: number;
  draft_started_at: string | null;
  edited_at: string | null;
  drafted_at: string | null;
  nudged_at: string | null;
  valid_until: string | null;
  sent_at: string | null;
  sent_how: "sent" | "manual" | null;
  responded_at: string | null;
  created_at: string;
};

export type QuotePrice = { id: string; business_id: string; name: string; unit: string; price_pence: number; sort: number };

type QuoteFields = BillingFields & { quotes_enabled?: boolean };

/** JobQuote comes with Pro and Growth, and with the free trial so everyone can try it. */
export function hasQuotes(b: BillingFields, now = new Date()): boolean {
  if (isSuspended(b)) return false;
  const a = access(b, now);
  return a.state === "trial" || (a.state === "paid" && a.plan !== "starter");
}

/** On the plan, and the owner hasn't switched it off. */
export const quotesOn = (b: QuoteFields, now = new Date()): boolean => b.quotes_enabled !== false && hasQuotes(b, now);

export const MAX_LINES = 30;
/** Longer than a working day: the owner arranges the dates themselves. */
export const MAX_AUTO_MINUTES = 480;
export const MAX_QUOTE_PENCE = 10_000_000;

/** £120.00 style, with commas for big jobs. */
export const pounds = (pence: number): string => `£${(pence / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const lineTotal = (l: Pick<QuoteLine, "qty" | "unit_pence">): number | null => (l.unit_pence == null ? null : Math.round(l.qty * l.unit_pence));

/** The whole quote, or null while any line still needs a price. */
export function quoteTotal(lines: Pick<QuoteLine, "qty" | "unit_pence">[]): number | null {
  if (!lines.length) return null;
  let total = 0;
  for (const l of lines) {
    const t = lineTotal(l);
    if (t == null) return null;
    total += t;
  }
  return total;
}

/** Why this can't be sent yet, in the owner's words. Null when it's ready. */
export function notReady(lines: QuoteLine[]): string | null {
  if (!lines.length) return "Add at least one line first.";
  const missing = lines.find((l) => l.unit_pence == null);
  if (missing) return `Add a price for "${missing.name}" first.`;
  const total = quoteTotal(lines)!;
  if (total < 100) return "The total needs to be at least £1.";
  if (total > MAX_QUOTE_PENCE) return "That total looks too high. Check the prices and quantities.";
  return null;
}

/** "2 hours", "12.5 m²"; nothing for a single item. */
export function qtyText(l: Pick<QuoteLine, "qty" | "unit">): string {
  const each = !l.unit || l.unit.toLowerCase() === "each";
  if (each) return l.qty === 1 ? "" : `× ${l.qty}`;
  return `${l.qty} ${l.qty !== 1 && /^(hour|day|metre|room|visit|item)$/i.test(l.unit) ? `${l.unit}s` : l.unit}`;
}

export type PriceEntry = { ref: string; name: string; unit: string; pence: number | null; service?: Service; hint: string | null; about: string | null };

/** Everything the AI may pick from: the owner's services, then their quote prices. */
export function priceEntries(services: Service[], prices: QuotePrice[]): PriceEntry[] {
  const fromServices = services.map((s): Omit<PriceEntry, "ref"> => {
    const range = s.price_from_pence != null && s.price_to_pence != null && s.price_to_pence > s.price_from_pence;
    const hints = [
      s.price_from_pence == null ? "You haven't set a price for this service" : null,
      range ? `Your price is ${pounds(s.price_from_pence!)} to ${pounds(s.price_to_pence!)}, so this starts at the lowest` : null,
      s.price_note ? `Your price note says "${s.price_note}"` : null,
    ].filter(Boolean);
    return { name: s.name, unit: "each", pence: s.price_from_pence, service: s, hint: hints.join(". ") || null, about: [s.description, s.price_note].filter(Boolean).join("; ") || null };
  });
  const fromPrices = prices.map((p): Omit<PriceEntry, "ref"> => ({ name: p.name, unit: p.unit, pence: p.price_pence, hint: null, about: null }));
  return [...fromServices, ...fromPrices].map((e, i) => ({ ...e, ref: `P${i + 1}` }));
}

/** What Claude hands back. No prices: it isn't asked for any. */
export type DraftAnswer = {
  title: string;
  lines: { ref: string; quantity: number; quantity_from: "customer_said" | "seen_in_photo" | "assumed"; reason: string }[];
  missing: { name: string; reason: string }[];
  checks: string[];
};

const clean = (s: unknown, max: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const MONEY = /£|\bGBP\b|\bpounds?\b|\bquid\b/i;

/** Turn Claude's picks into priced lines, using only the owner's own prices. */
export function buildDraft(answer: DraftAnswer, entries: PriceEntry[]): { title: string | null; lines: QuoteLine[]; checks: string[]; service: Service | null; minutes: number | null } {
  const lines: QuoteLine[] = [];
  const checks: string[] = [];
  let service: Service | null = null;
  let minutes = 0;
  const used = new Set<string>();
  for (const pick of answer.lines) {
    const entry = entries.find((e) => e.ref === pick.ref);
    if (!entry || used.has(entry.ref)) continue; // not on the list, or twice
    used.add(entry.ref);
    const ok = Number.isFinite(pick.quantity) && pick.quantity > 0 && pick.quantity <= 10_000;
    const qty = ok ? Math.max(0.01, Math.round(pick.quantity * 100) / 100) : 1;
    if (!ok) checks.push(`Check how many for "${entry.name}".`);
    service ??= entry.service ?? null;
    minutes += (entry.service?.duration_minutes ?? 0) * qty;
    lines.push({
      name: entry.name,
      unit: entry.unit,
      qty,
      unit_pence: entry.pence,
      hint: [entry.hint, clean(pick.reason, 200)].filter(Boolean).join(". ") || null,
      estimated: !ok || pick.quantity_from !== "customer_said",
    });
  }
  for (const m of answer.missing) {
    const name = clean(m.name, 80);
    if (!name || MONEY.test(name)) continue;
    lines.push({ name, unit: "each", qty: 1, unit_pence: null, hint: ["Not on your price list", clean(m.reason, 200)].filter(Boolean).join(". "), estimated: true });
  }
  for (const c of answer.checks) {
    const text = clean(c, 240);
    // The AI doesn't get to suggest amounts, even to the owner.
    if (text && !MONEY.test(text)) checks.push(text);
  }
  const title = clean(answer.title, 80);
  return { title: title && !MONEY.test(title) ? title : null, lines: lines.slice(0, MAX_LINES), checks: checks.slice(0, 6), service, minutes: minutes > 0 && minutes <= MAX_AUTO_MINUTES ? Math.ceil(minutes / 15) * 15 : null };
}

/** The last moment a quote can be accepted: the end of the day, N days after it's sent. */
export const validUntil = (now: Date, days: number, timezone: string): string => DateTime.fromJSDate(now, { zone: timezone }).plus({ days }).endOf("day").toUTC().toISO()!;
export const isExpired = (q: { valid_until: string | null }, now = new Date()): boolean => Boolean(q.valid_until && Date.parse(q.valid_until) < now.getTime());
export const validDay = (iso: string, timezone: string): string => DateTime.fromISO(iso, { zone: timezone }).toFormat("cccc d LLLL");

export const quoteName = (q: { number: number | null }): string => (q.number ? `Quote ${q.number}` : "Quote");

type Words = { customerName: string | null; businessName: string; title: string | null; totalPence: number; link: string; validUntil: string; timezone: string };
const firstName = (name: string | null) => name?.split(" ")[0] || "there";

/** The WhatsApp message with the quote. */
export function quoteText(w: Words): string {
  return `Hi ${firstName(w.customerName)}, your quote from ${w.businessName} is ready. ${w.title ? `${w.title}: ` : "The total is "}*${pounds(w.totalPence)}*\n\nSee what's included and accept it here: ${w.link}\n\nIt's valid until ${validDay(w.validUntil, w.timezone)}. Reply here with any questions.`;
}

/** The template's four values, for customers who last wrote more than 24 hours ago. */
export function quoteTemplateParams(w: Words): [string, string, string, string] {
  return [firstName(w.customerName), w.businessName, `${w.title ? `${w.title}, ` : ""}${pounds(w.totalPence)} in total, valid until ${validDay(w.validUntil, w.timezone)}`, w.link];
}

/** The customer can pick a time in the chat: we know what the job is and how long it takes. */
export const bookable = (q: Pick<Quote, "service_id" | "duration_minutes">): boolean => Boolean(q.service_id && q.duration_minutes);

/** "£12.50", "1,200" → pence; null when blank or not an amount. */
export function parsePrice(input: string): number | null {
  const v = input.replace(/[£,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(v)) return null;
  const pence = Math.round(Number(v) * 100);
  return pence <= 2_500_000 ? pence : null;
}

/** Waiting for approval this long in working hours gets the owner one nudge, so quotes go out the same day. */
export const NUDGE_AFTER_HOURS = 3;
export function isNudgeDue(q: Pick<Quote, "status" | "drafted_at" | "nudged_at" | "is_test">, timezone: string, now = new Date()): boolean {
  if (q.status !== "draft" || q.is_test || q.nudged_at || !q.drafted_at) return false;
  const hour = DateTime.fromJSDate(now, { zone: timezone }).hour;
  return hour >= 8 && hour < 19 && now.getTime() - Date.parse(q.drafted_at) >= NUDGE_AFTER_HOURS * 3_600_000;
}
