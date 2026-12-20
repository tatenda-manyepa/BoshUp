import { DateTime } from "luxon";
import type { WorkingHours } from "@/lib/availability";
import { owedPence, receivedPence } from "@/lib/payment-rules";

/**
 * The Books (Penny, money) and The Gaffer (Frank, growth), the Growth plan's advisors.
 *
 * The rules that keep them safe:
 * - Every number is worked out here, in code, from the business's own BoshUp! data.
 *   The AI only puts these figures into words, and its words are checked against them.
 * - Every suggestion shows the evidence behind it.
 * - General information only: nothing about investments, pensions, loans or credit,
 *   and tax only as "ask your accountant".
 * - They suggest, never act: anything that does something waits for the owner's tap.
 *
 * Kept free of server code so it can be unit tested.
 */

export type Advisor = "penny" | "gaffer";
/** As on the product site: The Books (Penny, an owl) and The Gaffer (Frank, a bulldog). */
export const ADVISORS: Record<Advisor, { title: string; name: string; role: string; photo: string }> = {
  penny: { title: "The Books", name: "Penny", role: "Penny, your money whizz", photo: "/advisors/penny.jpg" },
  gaffer: { title: "The Gaffer", name: "Frank", role: "Frank, your growth guy", photo: "/advisors/gaffer.jpg" },
};

export type AdvisorBooking = {
  id: string;
  starts_at: string;
  status: string;
  source: string;
  created_by?: string | null;
  customer_id: string | null;
  assigned_to?: string | null;
  sub_name?: string | null;
  created_at?: string | null;
  payment_status?: string | null;
  amount_due_pence?: number | null;
  paid_pence?: number | null;
  payment_requested_at?: string | null;
  deposit_status?: string | null;
  deposit_pence?: number | null;
  customers?: { name: string | null } | null;
  services: { name: string; duration_minutes: number; price_from_pence: number | null; deposit_pence?: number | null } | null;
};

export type InsightInput = {
  bookings: AdvisorBooking[];
  /** Customer chats started in the last 30 days (not the practise chat). */
  chatsLast30: number;
  feedback: { rating: number | null; created_at: string }[];
  hours: WorkingHours[];
  timeOff: { starts_at: string; ends_at: string }[];
  bufferMinutes: number;
  timezone: string;
  hasReviewLink: boolean;
  unpricedServices: string[];
  now?: Date;
};

export type ServiceRate = { name: string; jobs: number; avgPence: number; perHourPence: number };

export type Figures = {
  last30: { jobs: number; pence: number };
  prev30: { jobs: number; pence: number };
  owed: { pence: number; jobs: number; oldestDays: number; ids: string[] };
  rates: ServiceRate[];
  noShows: { name: string; noShows: number; jobs: number; ratePct: number; hasDeposit: boolean }[];
  quietDays: string[];
  dueAgain: { customers: number; names: string[]; service: string | null };
  chats: { started: number; booked: number; ratePct: number | null };
  repeat: { customers: number; returning: number; ratePct: number | null };
  feedback: { jobs: number; answered: number; avgRating: number | null };
};

export type Suggestion = {
  key: string;
  advisor: Advisor;
  title: string;
  /** The evidence, in plain words, with the numbers from Figures. */
  why: string;
  /** chase_owed sends reminders after the owner approves; open just takes them to the right screen. */
  action?: { kind: "chase_owed"; label: string } | { kind: "open"; label: string; href: string };
};

const DAY = 86_400_000;
const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);
/** What a finished job was worth: money received, else the amount asked for, else the service's "from" price. */
export function jobValue(b: AdvisorBooking): number {
  return receivedPence(b) || b.amount_due_pence || b.services?.price_from_pence || 0;
}
const real = (b: AdvisorBooking) => b.source !== "test";

export function computeFigures(input: InsightInput): Figures {
  const now = input.now ?? new Date();
  const t = now.getTime();
  const bookings = input.bookings.filter(real);
  const done = bookings.filter((b) => b.status === "completed");
  const since = (days: number, to = 0) => (b: AdvisorBooking) => {
    const s = Date.parse(b.starts_at);
    return s >= t - days * DAY && s < t - to * DAY;
  };
  const sum = (list: AdvisorBooking[]) => ({ jobs: list.length, pence: list.reduce((n, b) => n + jobValue(b), 0) });

  // Owed: payment links that haven't been paid.
  const owedJobs = bookings.filter((b) => owedPence(b) > 0);
  const oldest = owedJobs.reduce((min, b) => Math.min(min, Date.parse(b.payment_requested_at ?? b.starts_at)), t);

  // Earnings per hour by service, over 90 days, counting the travel/turnaround buffer as time.
  const byService = new Map<string, { jobs: number; pence: number; minutes: number }>();
  for (const b of done.filter(since(90))) {
    if (!b.services) continue;
    const v = jobValue(b);
    if (!v) continue;
    const s = byService.get(b.services.name) ?? { jobs: 0, pence: 0, minutes: 0 };
    s.jobs++;
    s.pence += v;
    s.minutes += b.services.duration_minutes + input.bufferMinutes;
    byService.set(b.services.name, s);
  }
  const rates = [...byService.entries()]
    .filter(([, s]) => s.jobs >= 2 && s.minutes > 0)
    .map(([name, s]) => ({ name, jobs: s.jobs, avgPence: Math.round(s.pence / s.jobs), perHourPence: Math.round((s.pence / s.minutes) * 60) }))
    .sort((a, b) => b.perHourPence - a.perHourPence);

  // No-shows by service, over 90 days.
  const ns = new Map<string, { noShows: number; jobs: number; hasDeposit: boolean }>();
  for (const b of bookings.filter(since(90))) {
    if (!b.services || (b.status !== "completed" && b.status !== "no_show")) continue;
    const s = ns.get(b.services.name) ?? { noShows: 0, jobs: 0, hasDeposit: (b.services.deposit_pence ?? 0) > 0 };
    s.jobs++;
    if (b.status === "no_show") s.noShows++;
    ns.set(b.services.name, s);
  }
  const noShows = [...ns.entries()].map(([name, s]) => ({ name, ...s, ratePct: pct(s.noShows, s.jobs) })).sort((a, b) => b.ratePct - a.ratePct);

  // Quiet working days in the next 14 days: open hours, no jobs in the owner's own lane, not time off.
  const zone = input.timezone;
  const today = DateTime.fromJSDate(now, { zone }).startOf("day");
  const openDays = new Set(input.hours.map((h) => h.weekday));
  const quietDays: string[] = [];
  for (let i = 1; i <= 14; i++) {
    const day = today.plus({ days: i });
    if (!openDays.has(day.weekday)) continue;
    const start = day.toMillis();
    const end = day.plus({ days: 1 }).toMillis();
    const overlaps = (a: string, b: string) => Date.parse(a) < end && Date.parse(b) > start;
    if (input.timeOff.some((o) => overlaps(o.starts_at, o.ends_at))) continue;
    const busy = bookings.some((b) => (b.status === "pending" || b.status === "confirmed") && !b.assigned_to && !b.sub_name && Date.parse(b.starts_at) >= start && Date.parse(b.starts_at) < end);
    if (!busy) quietDays.push(day.toFormat("ccc d LLL"));
  }

  // Customers due again: last job 11 to 13 months ago (yearly services), and nothing booked since.
  const lastJob = new Map<string, AdvisorBooking>();
  const upcoming = new Set(bookings.filter((b) => (b.status === "pending" || b.status === "confirmed") && b.customer_id).map((b) => b.customer_id));
  for (const b of done) {
    if (!b.customer_id) continue;
    const prev = lastJob.get(b.customer_id);
    if (!prev || prev.starts_at < b.starts_at) lastJob.set(b.customer_id, b);
  }
  const due = [...lastJob.values()].filter((b) => {
    const age = t - Date.parse(b.starts_at);
    return age >= 335 * DAY && age <= 395 * DAY && !upcoming.has(b.customer_id);
  });
  const serviceCounts = new Map<string, number>();
  for (const b of due) if (b.services) serviceCounts.set(b.services.name, (serviceCounts.get(b.services.name) ?? 0) + 1);
  const topDue = [...serviceCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  // Chats that became bookings, last 30 days.
  const bookedByAssistant = bookings.filter((b) => b.created_by === "agent" && b.created_at && Date.parse(b.created_at) >= t - 30 * DAY).length;
  const started = input.chatsLast30;

  // Returning customers over the last year.
  const jobsPerCustomer = new Map<string, number>();
  for (const b of done.filter(since(365))) if (b.customer_id) jobsPerCustomer.set(b.customer_id, (jobsPerCustomer.get(b.customer_id) ?? 0) + 1);
  const returning = [...jobsPerCustomer.values()].filter((n) => n > 1).length;

  const fb = input.feedback.filter((f) => Date.parse(f.created_at) >= t - 90 * DAY);
  const rated = fb.filter((f) => f.rating != null);

  return {
    last30: sum(done.filter(since(30))),
    prev30: sum(done.filter(since(60, 30))),
    owed: { pence: owedJobs.reduce((n, b) => n + owedPence(b), 0), jobs: owedJobs.length, oldestDays: owedJobs.length ? Math.floor((t - oldest) / DAY) : 0, ids: owedJobs.map((b) => b.id) },
    rates,
    noShows,
    quietDays,
    dueAgain: { customers: due.length, names: due.map((b) => b.customers?.name).filter((n): n is string => Boolean(n)).slice(0, 5), service: topDue },
    chats: { started, booked: Math.min(bookedByAssistant, started), ratePct: started ? pct(Math.min(bookedByAssistant, started), started) : null },
    repeat: { customers: jobsPerCustomer.size, returning, ratePct: jobsPerCustomer.size ? pct(returning, jobsPerCustomer.size) : null },
    feedback: { jobs: done.filter(since(90)).length, answered: fb.length, avgRating: rated.length ? Math.round((rated.reduce((n, f) => n + (f.rating ?? 0), 0) / rated.length) * 10) / 10 : null },
  };
}

const money = (pence: number) => `£${Math.round(pence / 100).toLocaleString("en-GB")}`;
const list = (items: string[]) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

/** Penny's and the Gaffer's suggestions: plain rules over the figures, each with its evidence. */
export function suggestions(f: Figures, input: Pick<InsightInput, "hasReviewLink" | "unpricedServices">): Suggestion[] {
  const out: Suggestion[] = [];

  // Penny: money.
  if (f.owed.jobs > 0 && f.owed.oldestDays >= 3) {
    out.push({
      key: `chase:${f.owed.ids.slice().sort().join(",")}`,
      advisor: "penny",
      title: `Chase the ${money(f.owed.pence)} you're owed`,
      why: `${f.owed.jobs} customer${f.owed.jobs === 1 ? " hasn't" : "s haven't"} paid yet. The oldest link went ${f.owed.oldestDays} days ago.`,
      action: { kind: "chase_owed", label: "Send them a reminder" },
    });
  }
  if (f.rates.length >= 2) {
    const top = f.rates[0];
    const low = f.rates[f.rates.length - 1];
    if (low.perHourPence < top.perHourPence * 0.7) {
      out.push({
        key: `rate:${low.name}`,
        advisor: "penny",
        title: `Look at the price of ${low.name}`,
        why: `Counting travel and turnaround time, ${low.name} earns about ${money(low.perHourPence)} an hour (${low.jobs} jobs), while ${top.name} earns about ${money(top.perHourPence)} an hour (${top.jobs} jobs).`,
        action: { kind: "open", label: "Open your prices", href: "/app/settings/services" },
      });
    }
  }
  const worst = f.noShows.find((s) => s.noShows >= 2 && s.ratePct >= 15 && !s.hasDeposit);
  if (worst) {
    out.push({
      key: `deposit:${worst.name}`,
      advisor: "penny",
      title: `Take a deposit for ${worst.name}`,
      why: `${worst.noShows} of the last ${worst.jobs} ${worst.name} bookings were no-shows (${worst.ratePct}%). A small deposit usually cuts that down.`,
      action: { kind: "open", label: "Set a deposit", href: "/app/settings/services" },
    });
  }
  if (input.unpricedServices.length) {
    out.push({
      key: `unpriced:${input.unpricedServices.slice().sort().join(",")}`,
      advisor: "penny",
      title: "Add prices to your services",
      why: `${list(input.unpricedServices.slice(0, 3))} ${input.unpricedServices.length === 1 ? "has" : "have"} no price, so we can't count ${input.unpricedServices.length === 1 ? "it" : "them"} in your figures and the assistant can't quote.`,
      action: { kind: "open", label: "Open your prices", href: "/app/settings/services" },
    });
  }

  // The Gaffer: growth.
  if (f.quietDays.length >= 2) {
    out.push({
      key: `quiet:${f.quietDays.join(",")}`,
      advisor: "gaffer",
      title: `Fill ${f.quietDays.length} quiet days`,
      why: `Nothing's booked yet on ${list(f.quietDays.slice(0, 4))}${f.quietDays.length > 4 ? " and more" : ""}. Share your booking page on your WhatsApp status or social media to bring work in.`,
      action: { kind: "open", label: "Get your booking page link", href: "/app/settings" },
    });
  }
  if (f.dueAgain.customers > 0) {
    out.push({
      key: `due:${f.dueAgain.customers}:${f.dueAgain.service ?? ""}`,
      advisor: "gaffer",
      title: `${f.dueAgain.customers} customer${f.dueAgain.customers === 1 ? " is" : "s are"} due again`,
      why: `${f.dueAgain.names.length ? `${list(f.dueAgain.names)} had` : "They had"} ${f.dueAgain.service ? `a ${f.dueAgain.service}` : "a job"} about a year ago and haven't booked since. A personal message from you is the best way to win them back.`,
      action: { kind: "open", label: "See your customers", href: "/app/customers" },
    });
  }
  if (f.chats.ratePct != null && f.chats.started >= 5 && f.chats.ratePct < 40) {
    out.push({
      key: `chats:${f.chats.started}:${f.chats.booked}`,
      advisor: "gaffer",
      title: "Turn more chats into bookings",
      why: `${f.chats.booked} of ${f.chats.started} new chats in the last 30 days became bookings (${f.chats.ratePct}%). Read a few that didn't: adding missing prices, areas or answers to your notes helps the assistant close more.`,
      action: { kind: "open", label: "Open your chats", href: "/app/inbox" },
    });
  }
  if (!input.hasReviewLink && f.feedback.jobs >= 3) {
    out.push({
      key: "review-link",
      advisor: "gaffer",
      title: "Add your Google review link",
      why: `You finished ${f.feedback.jobs} jobs in the last 90 days. With your review link, happy customers get asked for a Google review, which helps new customers find you.`,
      action: { kind: "open", label: "Add it", href: "/app/settings/automations" },
    });
  }
  return out;
}

/** The figures each advisor talks about, for its AI note and the fact check. */
export function advisorFacts(advisor: Advisor, f: Figures, s: Suggestion[]) {
  const mine = s.filter((x) => x.advisor === advisor).map(({ title, why }) => ({ title, why }));
  return advisor === "penny"
    ? { last30: f.last30, prev30: f.prev30, owed: { pence: f.owed.pence, jobs: f.owed.jobs, oldestDays: f.owed.oldestDays }, rates: f.rates, noShows: f.noShows, suggestions: mine }
    : { quietDays: f.quietDays, dueAgain: f.dueAgain, chats: f.chats, repeat: f.repeat, feedback: f.feedback, jobsLast30: f.last30.jobs, jobsPrev30: f.prev30.jobs, suggestions: mine };
}

/** Every number the figures allow: pence also as whole pounds, so "£80" matches 8000. */
function allowedNumbers(facts: unknown): Set<number> {
  const out = new Set<number>();
  const walk = (v: unknown, key = "") => {
    if (typeof v === "number") {
      out.add(v);
      if (/pence/i.test(key)) {
        out.add(Math.round(v / 100));
        out.add(Math.round(v) / 100);
      }
    } else if (typeof v === "string") {
      for (const m of v.replace(/,(?=\d{3})/g, "").matchAll(/\d+(?:\.\d+)?/g)) out.add(Number(m[0]));
    } else if (Array.isArray(v)) {
      out.add(v.length);
      v.forEach((x) => walk(x, key));
    } else if (v && typeof v === "object") {
      for (const [k, x] of Object.entries(v)) walk(x, k);
    }
  };
  walk(facts);
  for (const n of [7, 12, 14, 30, 60, 90, 365]) out.add(n); // the periods the page names
  return out;
}

/** Numbers in the AI's note that don't come from the figures (dates like "4 Jan" are allowed only if they're in the facts). */
export function unsupportedNumbers(text: string, facts: unknown): string[] {
  const allowed = allowedNumbers(facts);
  const bad: string[] = [];
  for (const m of text.replace(/,(?=\d{3})/g, "").matchAll(/£?\d+(?:\.\d+)?%?/g)) {
    const n = Number(m[0].replace(/[£%]/g, ""));
    if (n <= 3 && !m[0].startsWith("£") && !m[0].endsWith("%")) continue; // "1 or 2 things", "3 tips"
    if (!allowed.has(n)) bad.push(m[0]);
  }
  return bad;
}

/** Words the advisors must never use: regulated advice. */
const OFF_LIMITS = /\b(invest(ing|ment)?s?|pension|ISA|shares|stocks|crypto|loan|borrow|credit card|overdraft|mortgage|tax (return|bill) (is|will be)|you (will|should) owe HMRC)\b/i;
export function offLimits(text: string): boolean {
  return OFF_LIMITS.test(text);
}

/** The plain note shown when there's no AI note (or it failed its checks). */
export function plainNote(advisor: Advisor, f: Figures, s: Suggestion[]): string {
  const mine = s.filter((x) => x.advisor === advisor);
  if (advisor === "penny") {
    const trend = f.prev30.pence ? ` That's ${f.last30.pence >= f.prev30.pence ? "up from" : "down from"} ${money(f.prev30.pence)} the 30 days before.` : "";
    const head = f.last30.jobs ? `Your finished jobs in the last 30 days are worth ${money(f.last30.pence)} (${f.last30.jobs} jobs).${trend}` : "No finished jobs in the last 30 days yet.";
    return mine.length ? `${head} ${mine.length === 1 ? "One thing" : `${mine.length} things`} worth a look below.` : `${head} Nothing needs your attention right now.`;
  }
  const head = f.quietDays.length ? `You've got ${f.quietDays.length} quiet working day${f.quietDays.length === 1 ? "" : "s"} in the next 14.` : "Your next 14 days are looking busy.";
  return mine.length ? `${head} ${mine.length === 1 ? "One idea" : `${mine.length} ideas`} to bring in more work below.` : `${head} Keep it up.`;
}
