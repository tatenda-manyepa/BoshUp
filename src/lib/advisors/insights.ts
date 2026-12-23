import { DateTime } from "luxon";
import type { WorkingHours } from "@/lib/availability";
import { owedPence, receivedBetween, receivedPence } from "@/lib/payment-rules";

/** HMRC's VAT registration threshold (taxable turnover over any rolling 12 months). £90,000 from 1 April 2024, unchanged for 2026/27: check it each April. */
export const VAT_THRESHOLD_PENCE = 9_000_000;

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
export const ADVISORS: Record<Advisor, { title: string; name: string; role: string; photo: string; video: string }> = {
  penny: { title: "The Books", name: "Penny", role: "Penny, your money whizz", photo: "/advisors/penny.jpg", video: "/advisors/penny.mp4" },
  gaffer: { title: "The Gaffer", name: "Frank", role: "Frank, your growth guy", photo: "/advisors/gaffer.jpg", video: "/advisors/gaffer.mp4" },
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
  quoted_pence?: number | null;
  amount_due_pence?: number | null;
  paid_pence?: number | null;
  payment_requested_at?: string | null;
  deposit_status?: string | null;
  deposit_pence?: number | null;
  paid_at?: string | null;
  deposit_paid_at?: string | null;
  customers?: { name: string | null } | null;
  services: { name: string; duration_minutes: number; price_from_pence: number | null; deposit_pence?: number | null; typical_cost_pence?: number | null } | null;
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
  vatRegistered?: boolean;
  taxPotPct?: number | null;
  now?: Date;
};

/** perHourPence is after the service's usual costs when the owner has set them (afterCosts). */
export type ServiceRate = { name: string; jobs: number; avgPence: number; avgProfitPence: number | null; perHourPence: number; afterCosts: boolean };
export type MonthFigures = { label: string; jobs: number; pence: number; paidInPence: number; profitPence: number | null };

export type DiaryDay = { label: string; jobs: number; state: "booked" | "quiet" | "off" };

export type Figures = {
  last30: { jobs: number; pence: number };
  prev30: { jobs: number; pence: number };
  owed: { pence: number; jobs: number; oldestDays: number; ids: string[] };
  rates: ServiceRate[];
  noShows: { name: string; noShows: number; jobs: number; ratePct: number; hasDeposit: boolean }[];
  quietDays: string[];
  /** The next 14 days in the owner's own diary, for Frank's picture of the fortnight. */
  days: DiaryDay[];
  dueAgain: { customers: number; names: string[]; service: string | null };
  chats: { started: number; booked: number; ratePct: number | null };
  repeat: { customers: number; returning: number; ratePct: number | null };
  feedback: { jobs: number; answered: number; avgRating: number | null };
  lastMonth: MonthFigures;
  monthBefore: MonthFigures;
  /** Next 4 weeks: booked work still to be paid, plus money already owed. Only if every job goes ahead and gets paid. */
  cashFlow: { weeks: { label: string; jobs: number; pence: number }[]; bookedPence: number; owedPence: number; expectedPence: number };
  vat: { registered: boolean; turnover12mPence: number; thresholdPence: number; pct: number };
  taxPot: { pct: number | null; paidInThisMonthPence: number; potPence: number | null; month: string };
  /** Share of working hours booked in the owner's own diary over the next 14 days. */
  bookedPct: number | null;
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
  return receivedPence(b) || b.amount_due_pence || b.quoted_pence || b.services?.price_from_pence || 0;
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
  const byService = new Map<string, { jobs: number; pence: number; cost: number | null; minutes: number }>();
  for (const b of done.filter(since(90))) {
    if (!b.services) continue;
    const v = jobValue(b);
    if (!v) continue;
    const s = byService.get(b.services.name) ?? { jobs: 0, pence: 0, cost: b.services.typical_cost_pence ?? null, minutes: 0 };
    s.jobs++;
    s.pence += v;
    s.minutes += b.services.duration_minutes + input.bufferMinutes;
    byService.set(b.services.name, s);
  }
  const rates = [...byService.entries()]
    .filter(([, s]) => s.jobs >= 2 && s.minutes > 0)
    .map(([name, s]) => {
      const profit = s.cost != null ? s.pence - s.cost * s.jobs : null;
      return {
        name,
        jobs: s.jobs,
        avgPence: Math.round(s.pence / s.jobs),
        avgProfitPence: profit != null ? Math.round(profit / s.jobs) : null,
        perHourPence: Math.round(((profit ?? s.pence) / s.minutes) * 60),
        afterCosts: profit != null,
      };
    })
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
  const days: DiaryDay[] = [];
  const mins = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
  let openMinutes = 0;
  let bookedMinutes = 0;
  const ownLane = (b: AdvisorBooking) => (b.status === "pending" || b.status === "confirmed") && !b.assigned_to && !b.sub_name;
  for (let i = 1; i <= 14; i++) {
    const day = today.plus({ days: i });
    const start = day.toMillis();
    const end = day.plus({ days: 1 }).toMillis();
    const jobs = bookings.filter((b) => ownLane(b) && Date.parse(b.starts_at) >= start && Date.parse(b.starts_at) < end);
    const shown: DiaryDay = { label: day.toFormat("ccc d"), jobs: jobs.length, state: jobs.length ? "booked" : "off" };
    days.push(shown);
    if (!openDays.has(day.weekday)) continue;
    const overlaps = (a: string, b: string) => Date.parse(a) < end && Date.parse(b) > start;
    if (input.timeOff.some((o) => overlaps(o.starts_at, o.ends_at))) continue;
    openMinutes += input.hours.filter((h) => h.weekday === day.weekday).reduce((n, h) => n + Math.max(0, mins(h.end) - mins(h.start)), 0);
    bookedMinutes += jobs.reduce((n, b) => n + (b.services?.duration_minutes ?? 60) + input.bufferMinutes, 0);
    if (!jobs.length) {
      quietDays.push(day.toFormat("ccc d LLL"));
      shown.state = "quiet";
    }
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

  // Calendar months, in the business's time.
  const monthStart = DateTime.fromJSDate(now, { zone }).startOf("month");
  const month = (from: DateTime, to: DateTime): MonthFigures => {
    const list = done.filter((b) => Date.parse(b.starts_at) >= from.toMillis() && Date.parse(b.starts_at) < to.toMillis());
    const costs = list.map((b) => b.services?.typical_cost_pence);
    const pence = list.reduce((n, b) => n + jobValue(b), 0);
    return {
      label: from.toFormat("LLLL yyyy"),
      jobs: list.length,
      pence,
      paidInPence: receivedBetween(bookings, from.toJSDate(), to.toJSDate()).pence,
      profitPence: list.length && costs.every((c) => c != null) ? pence - costs.reduce((n: number, c) => n + (c ?? 0), 0) : null,
    };
  };

  // Cash flow: the next 4 weeks of booked work (less deposits already paid), plus what's owed now.
  const weekStart = DateTime.fromJSDate(now, { zone }).startOf("week");
  const weeks = [0, 1, 2, 3].map((w) => {
    const from = weekStart.plus({ weeks: w });
    const to = from.plus({ weeks: 1 });
    const list = bookings.filter((b) => (b.status === "pending" || b.status === "confirmed") && Date.parse(b.starts_at) >= Math.max(from.toMillis(), t) && Date.parse(b.starts_at) < to.toMillis());
    return { label: `w/c ${from.toFormat("d LLL")}`, jobs: list.length, pence: list.reduce((n, b) => n + Math.max(0, (b.quoted_pence ?? b.services?.price_from_pence ?? 0) - receivedPence(b)), 0) };
  });
  const bookedPence = weeks.reduce((n, w) => n + w.pence, 0);
  const owedTotal = owedJobs.reduce((n, b) => n + owedPence(b), 0);

  // VAT: what finished jobs were worth over the last 12 months.
  const turnover = done.filter(since(365)).reduce((n, b) => n + jobValue(b), 0);
  const paidInThisMonth = receivedBetween(bookings, monthStart.toJSDate(), now).pence;
  const potPct = input.taxPotPct ?? null;

  const fb = input.feedback.filter((f) => Date.parse(f.created_at) >= t - 90 * DAY);
  const rated = fb.filter((f) => f.rating != null);

  return {
    last30: sum(done.filter(since(30))),
    prev30: sum(done.filter(since(60, 30))),
    owed: { pence: owedTotal, jobs: owedJobs.length, oldestDays: owedJobs.length ? Math.floor((t - oldest) / DAY) : 0, ids: owedJobs.map((b) => b.id) },
    rates,
    noShows,
    quietDays,
    days,
    dueAgain: { customers: due.length, names: due.map((b) => b.customers?.name).filter((n): n is string => Boolean(n)).slice(0, 5), service: topDue },
    chats: { started, booked: Math.min(bookedByAssistant, started), ratePct: started ? pct(Math.min(bookedByAssistant, started), started) : null },
    repeat: { customers: jobsPerCustomer.size, returning, ratePct: jobsPerCustomer.size ? pct(returning, jobsPerCustomer.size) : null },
    feedback: { jobs: done.filter(since(90)).length, answered: fb.length, avgRating: rated.length ? Math.round((rated.reduce((n, f) => n + (f.rating ?? 0), 0) / rated.length) * 10) / 10 : null },
    lastMonth: month(monthStart.minus({ months: 1 }), monthStart),
    monthBefore: month(monthStart.minus({ months: 2 }), monthStart.minus({ months: 1 })),
    cashFlow: { weeks, bookedPence, owedPence: owedTotal, expectedPence: bookedPence + owedTotal },
    vat: { registered: Boolean(input.vatRegistered), turnover12mPence: turnover, thresholdPence: VAT_THRESHOLD_PENCE, pct: pct(turnover, VAT_THRESHOLD_PENCE) },
    taxPot: { pct: potPct, paidInThisMonthPence: paidInThisMonth, potPence: potPct ? Math.round((paidInThisMonth * potPct) / 100) : null, month: monthStart.toFormat("LLLL") },
    bookedPct: openMinutes ? Math.min(100, pct(bookedMinutes, openMinutes)) : null,
  };
}

const money = (pence: number) => `£${Math.round(pence / 100).toLocaleString("en-GB")}`;
const count = (jobs: number) => `${jobs} job${jobs === 1 ? "" : "s"}`;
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
        why: `Counting travel and turnaround time${low.afterCosts && top.afterCosts ? " and your usual costs" : ""}, ${low.name} earns about ${money(low.perHourPence)} an hour (${low.jobs} jobs), while ${top.name} earns about ${money(top.perHourPence)} an hour (${top.jobs} jobs).`,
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
  if (!f.vat.registered && f.vat.pct >= 75) {
    out.push({
      key: `vat:${Math.floor(f.vat.pct / 5) * 5}`,
      advisor: "penny",
      title: f.vat.pct >= 100 ? "You may need to register for VAT" : "Keep an eye on VAT",
      why: `Your finished jobs over the last 12 months are worth about ${money(f.vat.turnover12mPence)}, ${f.vat.pct}% of the ${money(f.vat.thresholdPence)} VAT registration threshold. Have a word with your accountant about when to register.`,
      action: { kind: "open", label: "I'm already VAT registered", href: "/app/money#penny-settings" },
    });
  }
  if (f.taxPot.pct == null) {
    out.push({
      key: "taxpot:setup",
      advisor: "penny",
      title: "Set up a tax pot",
      why: "Putting a share of every payment aside means the tax bill is never a shock. Ask your accountant what share suits you, then set it below and I'll remind you each month.",
      action: { kind: "open", label: "Set my tax pot", href: "/app/money#penny-settings" },
    });
  } else if (f.taxPot.potPence && f.taxPot.potPence > 0) {
    out.push({
      key: `taxpot:${f.taxPot.month}:${f.taxPot.potPence}`,
      advisor: "penny",
      title: `Put ${money(f.taxPot.potPence)} in your tax pot`,
      why: `You've been paid ${money(f.taxPot.paidInThisMonthPence)} through BoshUp! in ${f.taxPot.month} so far, and your tax pot is set to ${f.taxPot.pct}%. Add any cash or bank payments you took outside BoshUp! too.`,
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
  if (f.bookedPct != null && f.bookedPct >= 85 && f.last30.jobs >= 5 && f.last30.jobs >= f.prev30.jobs) {
    out.push({
      key: `prices:${Math.floor(f.bookedPct / 5) * 5}:${f.last30.jobs}`,
      advisor: "gaffer",
      title: "Time to look at your prices",
      why: `${f.bookedPct}% of your working hours in the next 14 days are booked, and you did ${f.last30.jobs} jobs in the last 30 days (${f.prev30.jobs} the 30 before). When you're this busy, a small price rise usually costs you very little work.`,
      action: { kind: "open", label: "Open your prices", href: "/app/settings/services" },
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
    ? {
        last30: f.last30,
        prev30: f.prev30,
        lastMonth: f.lastMonth,
        monthBefore: f.monthBefore,
        owed: { pence: f.owed.pence, jobs: f.owed.jobs, oldestDays: f.owed.oldestDays },
        rates: f.rates,
        noShows: f.noShows,
        cashFlow: f.cashFlow,
        vat: f.vat,
        taxPot: f.taxPot,
        suggestions: mine,
      }
    : {
        quietDays: f.quietDays,
        bookedPct: f.bookedPct,
        dueAgain: f.dueAgain,
        chats: f.chats,
        repeat: f.repeat,
        feedback: f.feedback,
        last30: f.last30,
        prev30: f.prev30,
        lastMonth: { label: f.lastMonth.label, jobs: f.lastMonth.jobs, pence: f.lastMonth.pence },
        monthBefore: { label: f.monthBefore.label, jobs: f.monthBefore.jobs, pence: f.monthBefore.pence },
        suggestions: mine,
      };
}

/**
 * The numbers the figures allow, by kind: pounds only from amounts in pence, percentages
 * only from percentage fields (or the evidence text), anything else from any number.
 */
function allowedNumbers(facts: unknown) {
  const any = new Set<number>();
  const pounds = new Set<number>();
  const percents = new Set<number>();
  const fromText = (v: string) => {
    const clean = v.replace(/,(?=\d{3})/g, "");
    for (const m of clean.matchAll(/(£?)(\d+(?:\.\d+)?)(%?)/g)) {
      const n = Number(m[2]);
      any.add(n);
      if (m[1]) pounds.add(n);
      if (m[3]) percents.add(n);
    }
  };
  const walk = (v: unknown, key = "") => {
    if (typeof v === "number") {
      any.add(v);
      if (/pence/i.test(key)) {
        pounds.add(Math.round(v / 100));
        pounds.add(Math.round(v) / 100);
        any.add(Math.round(v / 100));
      }
      if (/pct/i.test(key)) percents.add(v);
    } else if (typeof v === "string") {
      fromText(v);
    } else if (Array.isArray(v)) {
      any.add(v.length);
      v.forEach((x) => walk(x, key));
    } else if (v && typeof v === "object") {
      for (const [k, x] of Object.entries(v)) walk(x, k);
    }
  };
  walk(facts);
  for (const n of [4, 7, 12, 14, 30, 60, 90, 365]) any.add(n); // the periods the page names
  return { any, pounds, percents };
}

/** Numbers in the AI's text that don't come from the figures. */
export function unsupportedNumbers(text: string, facts: unknown): string[] {
  const allowed = allowedNumbers(facts);
  const bad: string[] = [];
  for (const m of text.replace(/,(?=\d{3})/g, "").matchAll(/(£?)(\d+(?:\.\d+)?)(%?)/g)) {
    const n = Number(m[2]);
    const ok = m[1] ? allowed.pounds.has(n) : m[3] ? allowed.percents.has(n) : n <= 3 || allowed.any.has(n);
    if (!ok) bad.push(m[0]);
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
    const head = f.last30.jobs ? `Your finished jobs in the last 30 days are worth ${money(f.last30.pence)} (${count(f.last30.jobs)}).${trend}` : "No finished jobs in the last 30 days yet.";
    return mine.length ? `${head} ${mine.length === 1 ? "One thing" : `${mine.length} things`} worth a look below.` : `${head} Nothing needs your attention right now.`;
  }
  const head = f.quietDays.length ? `You've got ${f.quietDays.length} quiet working day${f.quietDays.length === 1 ? "" : "s"} in the next 14.` : f.bookedPct == null ? "Set your working hours and I can spot the gaps in your diary." : "You've got work in on every working day for the next 14 days.";
  return mine.length ? `${head} ${mine.length === 1 ? "One idea" : `${mine.length} ideas`} to bring in more work below.` : `${head} Keep it up.`;
}

/**
 * The first thing Penny or the Gaffer says: the one fact that matters most today, by name.
 * Written here in code, so it's always right, always current and never a paragraph.
 */
export function opening(advisor: Advisor, f: Figures, owner: string | null): string {
  const name = owner?.trim().split(/\s+/)[0];
  const to = name ? `, ${name}` : "";
  if (advisor === "penny") {
    if (f.owed.pence > 0) return `You've got ${money(f.owed.pence)} still to come in${to}.`;
    if (f.cashFlow.bookedPence > 0) return `${money(f.cashFlow.bookedPence)} of work booked in${to}, and nobody owes you a penny.`;
    if (f.last30.pence > 0) return `All paid up${to}. Let's get the next jobs in.`;
    return `Your books are ready${to}. Let's get that first job on them.`;
  }
  const quiet = f.quietDays.length;
  if (f.bookedPct == null) return `Set your working hours${to}, and I'll find the gaps.`;
  if (f.bookedPct >= 85) return `You're nearly full${to}. Cracking work.`;
  if (quiet >= 2) return `${quiet} quiet days coming up${to}. Let's fill them.`;
  if (quiet === 1) return `Just the one quiet day coming up${to}: ${f.quietDays[0]}.`;
  return `Work in every day for the next fortnight${to}. Keep it up.`;
}

/** Longer than this isn't something a person would say in passing, so it isn't shown in the speech bubble. */
export const MAX_NOTE = 220;

/** The few headline figures on each advisor's card. */
export function advisorStats(advisor: Advisor, f: Figures): { label: string; value: string; note: string }[] {
  if (advisor === "penny") {
    const stats = [
      { label: "Next 4 weeks", value: money(f.cashFlow.expectedPence), note: `${money(f.cashFlow.bookedPence)} booked + ${money(f.cashFlow.owedPence)} owed, if it all gets paid` },
      {
        label: f.lastMonth.label,
        value: money(f.lastMonth.pence),
        note: f.lastMonth.profitPence != null ? `${count(f.lastMonth.jobs)} · about ${money(f.lastMonth.profitPence)} after usual costs` : `${count(f.lastMonth.jobs)} · add usual costs for profit`,
      },
    ];
    if (f.taxPot.pct != null) stats.push({ label: `Tax pot (${f.taxPot.pct}%)`, value: money(f.taxPot.potPence ?? 0), note: `of ${money(f.taxPot.paidInThisMonthPence)} paid in ${f.taxPot.month}` });
    else if (!f.vat.registered) stats.push({ label: "VAT threshold", value: `${f.vat.pct}%`, note: `${money(f.vat.turnover12mPence)} of ${money(f.vat.thresholdPence)} over 12 months` });
    return stats;
  }
  return [
    { label: "Next 14 days", value: f.bookedPct == null ? "–" : `${f.bookedPct}%`, note: f.quietDays.length ? `booked · ${f.quietDays.length} quiet day${f.quietDays.length === 1 ? "" : "s"}` : "booked · no quiet days" },
    { label: "Last 30 days", value: count(f.last30.jobs), note: `${f.prev30.jobs} the 30 days before` },
    { label: "Chats to bookings", value: f.chats.ratePct == null ? "–" : `${f.chats.ratePct}%`, note: `${f.chats.booked} of ${f.chats.started} in 30 days` },
  ];
}

/** JobBrief (Pro): the plain Monday summary, worked out in code. */
export function mondayBrief(f: Figures): string {
  const week = f.cashFlow.weeks[0];
  const parts = [`This week: ${week.jobs} job${week.jobs === 1 ? "" : "s"} booked, worth ${money(week.pence)}.`];
  if (f.owed.jobs) parts.push(`${money(f.owed.pence)} still owed by ${f.owed.jobs} customer${f.owed.jobs === 1 ? "" : "s"}.`);
  if (f.quietDays.length) parts.push(`Quiet days ahead: ${list(f.quietDays.slice(0, 3))}.`);
  parts.push(`Last 30 days: ${f.last30.jobs} job${f.last30.jobs === 1 ? "" : "s"}, ${money(f.last30.pence)}.`);
  return parts.join(" ");
}
