import { DateTime } from "luxon";

/**
 * When a booking's reminder goes out, and what it says. Kept free of server
 * code so it can be unit tested.
 */
export type ReminderBooking = {
  starts_at: string;
  created_at: string;
  customers: { name: string | null } | null;
  services: { name: string } | null;
};
type Biz = { name: string; owner_name: string | null; timezone: string };

const HOURS_BEFORE = 24;
/** Booked this close to the start? They don't need reminding. */
const MIN_LEAD_HOURS = 12;
/** Don't message customers before 8am or after 8pm, their time. */
const QUIET_BEFORE = 8;
const QUIET_FROM = 20;

export function isReminderDue(b: Pick<ReminderBooking, "starts_at" | "created_at">, timezone: string, now: Date): boolean {
  const start = Date.parse(b.starts_at);
  const created = Date.parse(b.created_at);
  const hoursLeft = (start - now.getTime()) / 3_600_000;
  if (hoursLeft <= 0 || hoursLeft > HOURS_BEFORE) return false;
  if ((start - created) / 3_600_000 < MIN_LEAD_HOURS) return false;
  const hour = DateTime.fromJSDate(now, { zone: timezone }).hour;
  return hour >= QUIET_BEFORE && hour < QUIET_FROM;
}

/** "today at 9am", "tomorrow (Thu 14 Jan) at 1:30pm" */
export function whenText(startsAt: string, timezone: string, now: Date): string {
  const start = DateTime.fromISO(startsAt, { zone: timezone });
  const today = DateTime.fromJSDate(now, { zone: timezone }).startOf("day");
  const time = start.toFormat(start.minute ? "h:mma" : "ha").toLowerCase();
  const days = Math.round(start.startOf("day").diff(today, "days").days);
  const date = start.toFormat("ccc d LLL");
  if (days === 0) return `today at ${time}`;
  if (days === 1) return `tomorrow (${date}) at ${time}`;
  return `${date} at ${time}`;
}

export function reminderText(b: ReminderBooking, biz: Biz, now = new Date()): string {
  const name = b.customers?.name?.split(" ")[0];
  const service = b.services?.name?.toLowerCase() ?? "appointment";
  return `Hi${name ? ` ${name}` : ""}, just a reminder of your ${service} with ${biz.name} ${whenText(b.starts_at, biz.timezone, now)}. Reply here if you need to change anything.`;
}

/** Body variables for the approved template: {{1}} name, {{2}} service, {{3}} business, {{4}} when. */
export function reminderParams(b: ReminderBooking, biz: Biz, now = new Date()): string[] {
  return [b.customers?.name?.split(" ")[0] || "there", b.services?.name?.toLowerCase() ?? "appointment", biz.name, whenText(b.starts_at, biz.timezone, now)];
}
