/**
 * A last check on the assistant's reply before it goes to a customer: every
 * price, clock time and weekday-with-date it mentions must come from
 * somewhere real (the business's own details, a tool result this turn, or the
 * chat itself). Anything else is treated as made up.
 */

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/** "£80", "£1,250.50" → pence. */
export function moneyIn(text: string): number[] {
  return [...text.matchAll(/£\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?/g)].map((m) => Number(m[1].replace(/,/g, "")) * 100 + Number((m[2] ?? "0").padEnd(2, "0")));
}

/** Pence values written as numbers in data (e.g. "price_from_pence":8000) also count as known prices. */
function penceFields(text: string): number[] {
  return [...text.matchAll(/_pence"?\s*[:=]\s*(\d+)/g)].map((m) => Number(m[1]));
}

/** "9am", "9:30 pm", "14:30", "09:00" → minutes after midnight. */
export function timesIn(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(/\b(\d{1,2})(?:[:.](\d{2}))?\s?(am|pm)\b/gi)) {
    let h = Number(m[1]) % 12;
    if (m[3].toLowerCase() === "pm") h += 12;
    if (Number(m[1]) <= 12) out.push(h * 60 + Number(m[2] ?? 0));
  }
  for (const m of text.matchAll(/\b([01]?\d|2[0-3]):([0-5]\d)\b(?!\s?(?:am|pm))/gi)) out.push(Number(m[1]) * 60 + Number(m[2]));
  return out;
}

/** "Tue 15 Dec", "Tuesday 15th December" → each weekday-and-date pair, so the pair can be checked. */
export function dayDatesIn(text: string): { weekday: number; day: number; month: number; raw: string }[] {
  const re = /\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*/gi;
  return [...text.matchAll(re)].map((m) => ({ weekday: DAYS.indexOf(m[1].toLowerCase().slice(0, 3)), day: Number(m[2]), month: MONTHS.indexOf(m[3].toLowerCase().slice(0, 3)), raw: m[0] }));
}

/** Does this weekday really fall on this date, this year or next (whichever is still to come)? */
function weekdayMatches(d: { weekday: number; day: number; month: number }, now: Date): boolean {
  for (const year of [now.getUTCFullYear() - 1, now.getUTCFullYear(), now.getUTCFullYear() + 1]) {
    const date = new Date(Date.UTC(year, d.month, d.day, 12));
    if (date.getUTCMonth() !== d.month) continue;
    if (Math.abs(date.getTime() - now.getTime()) > 200 * 86_400_000) continue;
    if (date.getUTCDay() === d.weekday) return true;
  }
  return false;
}

const fmtMoney = (p: number) => `£${(p / 100).toFixed(2).replace(/\.00$/, "")}`;
const fmtTime = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;

/**
 * Problems with a reply, in words the assistant can act on. Empty means it's fine.
 * `sources` is everything the reply may rely on: instructions, tool results, the chat.
 */
export function factCheck(reply: string, sources: string[], now = new Date()): string[] {
  const known = sources.join("\n");
  const problems: string[] = [];
  const prices = new Set([...moneyIn(known), ...penceFields(known)]);
  for (const p of new Set(moneyIn(reply))) if (!prices.has(p)) problems.push(`the price ${fmtMoney(p)} isn't in your services or anything a tool returned`);
  const times = new Set(timesIn(known));
  for (const t of new Set(timesIn(reply))) if (!times.has(t)) problems.push(`the time ${fmtTime(t)} wasn't returned by check_availability or said in the chat`);
  for (const d of dayDatesIn(reply)) if (!weekdayMatches(d, now)) problems.push(`"${d.raw}" has the wrong weekday for that date`);
  return problems;
}
