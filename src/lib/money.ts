import { DateTime } from "luxon";

/**
 * Money totals for the Money screen, worked out from bookings and each
 * service's "from" price, or the quoted price when the customer accepted a quote. Kept free of server code so it can be unit tested.
 */
export type MoneyBooking = {
  starts_at: string;
  status: string;
  source: string;
  quoted_pence?: number | null;
  services: { name: string; price_from_pence: number | null; trade?: string | null } | null;
};

export type Total = { pence: number; jobs: number; unpriced: number };

const empty = (): Total => ({ pence: 0, jobs: 0, unpriced: 0 });

function add(t: Total, b: MoneyBooking) {
  t.jobs++;
  const p = b.quoted_pence ?? b.services?.price_from_pence;
  if (p == null) t.unpriced++;
  else t.pence += p;
}

export function moneySummary(bookings: MoneyBooking[], timezone: string, now = new Date()) {
  const today = DateTime.fromJSDate(now, { zone: timezone });
  const weekStart = today.startOf("week");
  const monthStart = today.startOf("month");
  const lastMonthStart = monthStart.minus({ months: 1 });
  const out = { thisWeek: empty(), thisMonth: empty(), lastMonth: empty(), bookedAhead: empty() };
  const byService = new Map<string, Total>();
  const byTrade = new Map<string, Total>();
  const sixtyDaysAgo = today.minus({ days: 60 });

  for (const b of bookings) {
    if (b.source === "test") continue;
    const start = DateTime.fromISO(b.starts_at, { zone: timezone });
    if (b.status === "completed") {
      if (start >= sixtyDaysAgo && start <= today) {
        const trade = b.services?.trade?.trim() || "Other";
        add(byTrade.get(trade) ?? byTrade.set(trade, empty()).get(trade)!, b);
      }
      if (start >= weekStart && start <= today) add(out.thisWeek, b);
      if (start >= monthStart && start <= today) {
        add(out.thisMonth, b);
        const name = b.services?.name ?? "Other";
        add(byService.get(name) ?? byService.set(name, empty()).get(name)!, b);
      }
      if (start >= lastMonthStart && start < monthStart) add(out.lastMonth, b);
    } else if ((b.status === "confirmed" || b.status === "pending") && start > today) {
      add(out.bookedAhead, b);
    }
  }
  const topServices = [...byService.entries()].map(([name, t]) => ({ name, ...t })).sort((a, b) => b.pence - a.pence || b.jobs - a.jobs);
  const sort = (m: Map<string, Total>) => [...m.entries()].map(([name, t]) => ({ name, ...t })).sort((a, b) => b.pence - a.pence || b.jobs - a.jobs);
  return { ...out, topServices, byTrade: sort(byTrade) };
}

export function poundsText(t: Total): string {
  const pounds = Math.round(t.pence / 100).toLocaleString("en-GB");
  return `£${pounds}${t.unpriced ? "+" : ""}`;
}
