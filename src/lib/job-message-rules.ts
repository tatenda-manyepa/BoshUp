import { DateTime } from "luxon";
import { whenText } from "./reminder-rules";

/**
 * When the owner's pre-job checklist and the customer's after-job message go
 * out, and what they say. Kept free of server code so it can be unit tested.
 */

/** The checklist goes out up to 15 hours before a job: the evening before a morning job. */
const CHECKLIST_LEAD_HOURS = 15;
/** ...but not in the last half hour, when it's too late to help. */
const CHECKLIST_MIN_HOURS = 0.5;
/** Owner messages only between 6am and 9pm, their time. */
const OWNER_QUIET_BEFORE = 6;
const OWNER_QUIET_FROM = 21;

/** The customer's follow-up goes out from 1 hour after the job ends, for up to 2 days. */
const FOLLOWUP_AFTER_HOURS = 1;
const FOLLOWUP_UNTIL_HOURS = 48;
/** Customer messages only between 9am and 8pm, their time. */
const CUSTOMER_QUIET_BEFORE = 9;
const CUSTOMER_QUIET_FROM = 20;

const localHour = (now: Date, tz: string) => DateTime.fromJSDate(now, { zone: tz }).hour;

export function isChecklistDue(startsAt: string, timezone: string, now: Date): boolean {
  const hoursLeft = (Date.parse(startsAt) - now.getTime()) / 3_600_000;
  if (hoursLeft <= CHECKLIST_MIN_HOURS || hoursLeft > CHECKLIST_LEAD_HOURS) return false;
  const h = localHour(now, timezone);
  return h >= OWNER_QUIET_BEFORE && h < OWNER_QUIET_FROM;
}

export function isFollowupDue(endsAt: string, timezone: string, now: Date): boolean {
  const hoursSince = (now.getTime() - Date.parse(endsAt)) / 3_600_000;
  if (hoursSince < FOLLOWUP_AFTER_HOURS || hoursSince > FOLLOWUP_UNTIL_HOURS) return false;
  const h = localHour(now, timezone);
  return h >= CUSTOMER_QUIET_BEFORE && h < CUSTOMER_QUIET_FROM;
}

export type ChecklistJob = {
  starts_at: string;
  service: string;
  customer: string | null;
  postcode: string | null;
  job_details: string | null;
};

/** One message for the owner: the coming jobs and what to bring. */
export function checklistText(jobs: ChecklistJob[], items: string[], timezone: string, now: Date, assistant = "Jo"): string {
  const sorted = [...jobs].sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  const lines = sorted.map((j) => {
    const details = j.job_details?.trim() ? ` (${j.job_details.trim().slice(0, 120)})` : "";
    return `- ${whenText(j.starts_at, timezone, now)}: ${j.service} for ${j.customer?.split(" ")[0] || "a customer"}${j.postcode ? ` in ${j.postcode}` : ""}${details}`;
  });
  const kit = items.length ? `\n\nBefore you go, have you got:\n${items.map((i) => `- ${i}`).join("\n")}` : "";
  return `${assistant} here. Coming up:\n${lines.join("\n")}${kit}\n\nMissing anything? Reply and I'll find the nearest place to get it.`;
}

/** The same, on one line, for WhatsApp templates (they can't hold line breaks). */
export function oneLine(text: string): string {
  return text
    .replace(/\n+- /g, " · ")
    .replace(/:\n/g, ": ")
    .replace(/\n+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, 1000);
}

/** After the job (Pro): aftercare advice and the first feedback question. */
export function followupText(opts: { customerName: string | null; businessName: string; aftercare?: string | null; firstQuestion?: string | null }): string {
  const name = opts.customerName?.split(" ")[0];
  const parts = [`Hi${name ? ` ${name}` : ""}, thanks for choosing ${opts.businessName}.`];
  if (opts.aftercare?.trim()) parts.push(opts.aftercare.trim());
  if (opts.firstQuestion?.trim()) parts.push(`${opts.firstQuestion.trim()} Just reply here.`);
  return parts.join("\n\n");
}

/** A 1–5 rating in a short reply: "5", "4/5", "a 3 I'd say", "five". */
export function parseRating(text: string): number | null {
  const t = text.toLowerCase().trim();
  if (t.length > 80) return null;
  const digit = /(?:^|\D)([1-5])(?:\s*(?:\/|out of)\s*5)?(?:\D|$)/.exec(t);
  if (digit) return Number(digit[1]);
  const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5 };
  for (const [w, n] of Object.entries(words)) if (new RegExp(`\\b${w}\\b`).test(t)) return n;
  return null;
}

/** STOP / START replies from customers (WhatsApp opt-out). */
export function optKeyword(text: string): "stop" | "start" | null {
  const t = text.trim().toLowerCase().replace(/[.!]+$/, "");
  if (["stop", "unsubscribe", "opt out", "optout", "stop all", "cancel messages"].includes(t)) return "stop";
  if (["start", "unstop", "opt in", "subscribe"].includes(t)) return "start";
  return null;
}

/**
 * The day-before reminder for someone doing a passed-on job: same timing as
 * the owner's checklist, but not within an hour of them saying yes (they've
 * only just read the details).
 */
export function isSubReminderDue(startsAt: string, acceptedAt: string | null, timezone: string, now: Date): boolean {
  if (acceptedAt && now.getTime() - Date.parse(acceptedAt) < 3_600_000) return false;
  return isChecklistDue(startsAt, timezone, now);
}

/** What the customer is told when someone else is doing their job. */
export function customerUpdateText(doer: string, startsAt: string, timezone: string, now: Date): string {
  return `${doer} will be doing the job ${whenText(startsAt, timezone, now)}.`;
}
