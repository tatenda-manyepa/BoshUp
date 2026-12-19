import { DateTime } from "luxon";
import { travelMinutes, type LatLng } from "./geo";

/** ISO weekday 1 = Monday ... 7 = Sunday; times are "HH:MM" or "HH:MM:SS" local time. */
export type WorkingHours = { weekday: number; start: string; end: string };

export type BusyBlock = {
  start: string | Date;
  end: string | Date;
  /** Where the existing job is, so we can allow travel time between jobs. */
  location?: LatLng | null;
};

export type AvailabilityInput = {
  timezone: string;
  now: Date;
  hours: WorkingHours[];
  busy: BusyBlock[];
  durationMinutes: number;
  bufferMinutes: number;
  stepMinutes: number;
  minNoticeHours: number;
  maxDaysAhead: number;
  /** First and last day to search, as YYYY-MM-DD in the business's time zone. */
  from?: string;
  to?: string;
  /** Where the new job is. Enables travel-time gaps between jobs. */
  location?: LatLng | null;
  /** Maximum slots returned overall, and per day (so options spread across days). */
  limit?: number;
  perDay?: number;
};

export type Slot = { start: string; end: string; label: string; /** Already working close by that day. */ nearby?: boolean };

type Interval = { start: number; end: number; location?: LatLng | null };

function toMillis(v: string | Date): number {
  return typeof v === "string" ? Date.parse(v) : v.getTime();
}

function normaliseTime(t: string): string {
  return t.length === 5 ? `${t}:00` : t;
}

export function slotLabel(startMillis: number, timezone: string): string {
  const dt = DateTime.fromMillis(startMillis, { zone: timezone });
  const time = dt.minute === 0 ? dt.toFormat("h") : dt.toFormat("h:mm");
  return `${dt.toFormat("ccc d LLL")}, ${time}${dt.toFormat("a").toLowerCase()}`;
}

/** Minutes that must separate the new job from an existing one. */
function requiredGap(input: AvailabilityInput, other: Interval): number {
  let gap = input.bufferMinutes;
  if (input.location && other.location) {
    gap = Math.max(gap, travelMinutes(input.location, other.location));
  }
  return gap;
}

function clashes(input: AvailabilityInput, start: number, end: number, busy: Interval[]): boolean {
  for (const b of busy) {
    const gapMs = requiredGap(input, b) * 60_000;
    if (start < b.end + gapMs && end + gapMs > b.start) return true;
  }
  return false;
}

/** Working windows (as epoch millis) for one local calendar day. */
function windowsForDay(input: AvailabilityInput, day: DateTime): Interval[] {
  return input.hours
    .filter((h) => h.weekday === day.weekday)
    .map((h) => {
      const date = day.toISODate();
      const start = DateTime.fromISO(`${date}T${normaliseTime(h.start)}`, { zone: input.timezone });
      const end = DateTime.fromISO(`${date}T${normaliseTime(h.end)}`, { zone: input.timezone });
      return { start: start.toMillis(), end: end.toMillis() };
    })
    .filter((w) => w.end > w.start)
    .sort((a, b) => a.start - b.start);
}

function searchRange(input: AvailabilityInput): { first: DateTime; last: DateTime } {
  const today = DateTime.fromJSDate(input.now, { zone: input.timezone }).startOf("day");
  const horizon = today.plus({ days: input.maxDaysAhead });
  let first = input.from ? DateTime.fromISO(input.from, { zone: input.timezone }).startOf("day") : today;
  let last = input.to ? DateTime.fromISO(input.to, { zone: input.timezone }).startOf("day") : horizon;
  if (!first.isValid || first < today) first = today;
  if (!last.isValid || last > horizon) last = horizon;
  return { first, last };
}

/** Free start times for a job of the given length, earliest first, spread across days. */
export function findSlots(input: AvailabilityInput): Slot[] {
  const limit = input.limit ?? 6;
  const perDay = input.perDay ?? 3;
  const durationMs = input.durationMinutes * 60_000;
  const stepMs = Math.max(5, input.stepMinutes) * 60_000;
  const earliest = input.now.getTime() + input.minNoticeHours * 3_600_000;
  const busy: Interval[] = input.busy.map((b) => ({
    start: toMillis(b.start),
    end: toMillis(b.end),
    location: b.location,
  }));

  const { first, last } = searchRange(input);
  const slots: Slot[] = [];

  for (let day = first; day <= last && slots.length < limit; day = day.plus({ days: 1 })) {
    let today = 0;
    for (const w of windowsForDay(input, day)) {
      for (let t = w.start; t + durationMs <= w.end; t += stepMs) {
        if (slots.length >= limit || today >= perDay) break;
        if (t < earliest) continue;
        if (clashes(input, t, t + durationMs, busy)) continue;
        slots.push({
          start: new Date(t).toISOString(),
          end: new Date(t + durationMs).toISOString(),
          label: slotLabel(t, input.timezone),
        });
        today++;
      }
    }
  }
  return slots;
}

/** Travel this short (minutes) to another job the same day counts as "in the area". */
export const NEARBY_MINUTES = 20;

/**
 * Route-smart ordering: from a wide list of free slots, offer up to two on
 * days the owner is already working nearby (fewer miles, more jobs), then the
 * earliest others. Returned in time order, marked `nearby`.
 */
export function preferNearby(input: Pick<AvailabilityInput, "timezone" | "busy" | "location">, slots: Slot[], limit = 6, maxNearby = 2): Slot[] {
  if (!input.location) return slots.slice(0, limit);
  const here = input.location;
  const located = input.busy.filter((b) => b.location);
  const marked = slots.map((s) => {
    const day = DateTime.fromISO(s.start, { zone: input.timezone });
    const nearby = located.some((b) => DateTime.fromMillis(toMillis(b.start), { zone: input.timezone }).hasSame(day, "day") && travelMinutes(here, b.location!) <= NEARBY_MINUTES);
    return nearby ? { ...s, nearby: true } : s;
  });
  const near = marked.filter((s) => s.nearby).slice(0, maxNearby);
  const rest = marked.filter((s) => !near.includes(s));
  // Keep the earliest few too, spread over days as findSlots chose them.
  const picked = [...near, ...rest.slice(0, Math.max(0, limit - near.length))];
  return picked.sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}

export type SlotCheck = { ok: true } | { ok: false; reason: string };

/** Re-check one specific start time just before booking it. */
export function checkSlot(input: AvailabilityInput, start: string | Date): SlotCheck {
  const t = toMillis(start);
  if (Number.isNaN(t)) return { ok: false, reason: "That time isn't valid." };
  const end = t + input.durationMinutes * 60_000;
  if (t < input.now.getTime() + input.minNoticeHours * 3_600_000) {
    return { ok: false, reason: `Bookings need at least ${input.minNoticeHours} hours' notice.` };
  }
  const { first, last } = searchRange({ ...input, from: undefined, to: undefined });
  const day = DateTime.fromMillis(t, { zone: input.timezone }).startOf("day");
  if (day < first || day > last) {
    return { ok: false, reason: `Bookings can only be made up to ${input.maxDaysAhead} days ahead.` };
  }
  const inHours = windowsForDay(input, day).some((w) => t >= w.start && end <= w.end);
  if (!inHours) return { ok: false, reason: "That's outside working hours." };
  const busy: Interval[] = input.busy.map((b) => ({ start: toMillis(b.start), end: toMillis(b.end), location: b.location }));
  if (clashes(input, t, end, busy)) return { ok: false, reason: "That time has just been taken." };
  return { ok: true };
}

/** Plain-English summary of working hours for the agent's instructions. */
export function describeHours(hours: WorkingHours[]): string {
  const names = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const lines: string[] = [];
  for (let d = 1; d <= 7; d++) {
    const rows = hours.filter((h) => h.weekday === d).sort((a, b) => a.start.localeCompare(b.start));
    const text = rows.length
      ? rows.map((r) => `${r.start.slice(0, 5)}-${r.end.slice(0, 5)}`).join(", ")
      : "closed";
    lines.push(`${names[d]}: ${text}`);
  }
  return lines.join("; ");
}
