import { DateTime } from "luxon";
import { access, hasPro, isSuspended, type BillingFields } from "@/lib/plans";
import type { Business, Plan } from "@/lib/types";

/**
 * The rules for calls: who gets the assistant, how many minutes, and what
 * happens when they run out. Kept free of server code so it can be tested.
 */

/** AI call minutes a month. Nothing extra is ever charged: past this, callers get a message back. */
export const CALL_MINUTES: Record<Plan, number> = { trial: 30, starter: 0, pro: 200, growth: 500, cancelled: 0 };

/** A call only starts with the assistant if there's time for a proper conversation. */
export const MIN_SECONDS_LEFT = 120;
export const MAX_CALL_MS = 10 * 60_000;
/** The same caller isn't messaged twice for ringing twice. */
export const TEXT_BACK_QUIET_MS = 30 * 60_000;
/** More missed-call messages than this in a day isn't customers. */
export const MAX_TEXT_BACKS_A_DAY = 60;
/** After a plan ends, how long the number is kept. */
export const KEEP_NUMBER_DAYS = 30;

export type PhoneLine = {
  business_id: string;
  number: string;
  twilio_sid: string;
  ai_on: boolean;
  voice_id: string | null;
  voice_name: string | null;
  first_call_at: string | null;
  minutes_alert: string | null;
  ending_at: string | null;
  created_at: string;
};

export type CallAction = { kind: "booked" | "moved" | "cancelled" | "message" | "quote"; booking_id?: string };

export type VoiceCall = {
  id: string;
  business_id: string;
  twilio_call_sid: string;
  retell_call_id: string | null;
  conversation_id: string | null;
  customer_id: string | null;
  caller: string | null;
  mode: "ai" | "text_back";
  status: "live" | "done";
  is_test: boolean;
  plan: string;
  seconds: number;
  actions: CallAction[];
  summary: string | null;
  followup: "whatsapp" | "sms" | "none" | null;
  check_note: string | null;
  started_at: string;
  ended_at: string | null;
};

/** Minutes are counted by calendar month, in the business's own time zone. */
export function monthStart(now: Date, timezone: string): Date {
  return DateTime.fromJSDate(now, { zone: timezone }).startOf("month").toUTC().toJSDate();
}

export function nextReset(now: Date, timezone: string): string {
  return DateTime.fromJSDate(now, { zone: timezone }).startOf("month").plus({ months: 1 }).toFormat("d LLLL");
}

/** Seconds used this month. Trial calls and paid calls are counted apart, so a trial never eats into a plan. */
export function secondsUsed(calls: Pick<VoiceCall, "mode" | "plan" | "seconds">[], plan: Plan): number {
  const trial = plan === "trial";
  return calls.filter((c) => c.mode === "ai" && (c.plan === "trial") === trial).reduce((n, c) => n + c.seconds, 0);
}

export function minutesLeft(plan: Plan, usedSeconds: number): number {
  return Math.max(0, Math.floor((CALL_MINUTES[plan] * 60 - usedSeconds) / 60));
}

export type Handling = "ai" | "text_back" | "off";

/** What happens to this call. */
export function handling(b: BillingFields & { agent_enabled: boolean }, line: Pick<PhoneLine, "ai_on">, usedSeconds: number, now = new Date()): Handling {
  if (isSuspended(b) || access(b, now).state === "ended") return "off";
  if (!line.ai_on || !b.agent_enabled || !hasPro(b, now)) return "text_back";
  return CALL_MINUTES[b.plan] * 60 - usedSeconds >= MIN_SECONDS_LEFT ? "ai" : "text_back";
}

/** Which warning is due, if any: once at 80% used, once when they've run out. */
export function minutesAlert(plan: Plan, usedSeconds: number, now: Date, timezone: string, last: string | null): { key: string; out: boolean } | null {
  const total = CALL_MINUTES[plan] * 60;
  if (!total) return null;
  const month = DateTime.fromJSDate(now, { zone: timezone }).toFormat("yyyy-MM");
  const out = total - usedSeconds < MIN_SECONDS_LEFT;
  if (!out && usedSeconds < total * 0.8) return null;
  const key = `${plan}:${month}:${out ? "out" : "80"}`;
  if (last === key || last === `${plan}:${month}:out`) return null;
  return { key, out };
}

/** The caller's number, or null when it's withheld (Twilio sends words or a made-up number then). */
export function callerNumber(from: string | null | undefined): string | null {
  const n = (from ?? "").trim();
  // +266696687 spells "anonymous"; the others are what networks send for withheld and unknown.
  if (["+266696687", "+7378742833", "+2562533", "+8656696", "+86282452253"].includes(n)) return null;
  return /^\+[1-9]\d{7,14}$/.test(n) ? n : null;
}

/** UK mobiles only: landlines can't get texts, and texts abroad cost far more. 070 numbers aren't mobiles. */
export const isUkMobile = (n: string | null | undefined): n is string => /^\+447[1-57-9]\d{8}$/.test(n ?? "");

/** "+441332123456" → "01332 123456", for reading out and showing. */
export function ukDisplay(n: string): string {
  const local = n.startsWith("+44") ? `0${n.slice(3)}` : n;
  return /^0\d{10}$/.test(local) ? `${local.slice(0, 5)} ${local.slice(5)}` : local;
}

/** The number everyone can ring to try their assistant, tidied up from Netlify's setting. Null when it isn't set up. */
export function tryNumber(raw = process.env.TWILIO_TRY_NUMBER): string | null {
  const n = (raw ?? "").replace(/[^\d+]/g, "").replace(/^0/, "+44").replace(/^44/, "+44");
  return /^\+44\d{9,10}$/.test(n) ? n : null;
}

/** The ways an owner's mobile may be saved, for finding them by the number they ring from. */
export const savedAs = (caller: string): string[] => [caller, caller.slice(1), ...(caller.startsWith("+44") ? [`0${caller.slice(3)}`] : [])];

type Owned = Pick<Business, "id" | "created_at" | "owner_mobile_verified_at">;
/** Whose assistant answers a try-it call: a mobile confirmed by text beats one just typed in, then the newest business. */
export function ownerOf<T extends Owned>(found: T[]): T | null {
  const newest = (a: T, b: T) => b.created_at.localeCompare(a.created_at);
  return found.filter((b) => b.owner_mobile_verified_at).sort(newest)[0] ?? [...found].sort(newest)[0] ?? null;
}

/** The codes that divert calls the owner can't take. The standard GSM ones, dialled like a phone number. */
export function divertCodes(number: string) {
  return {
    all: `**004*${number}#`,
    each: [
      { when: "You don't answer", code: `**61*${number}#` },
      { when: "You're on another call", code: `**67*${number}#` },
      { when: "Your phone is off or has no signal", code: `**62*${number}#` },
    ],
    off: "##004#",
  };
}

/** Words for Retell's prompt: anything in double braces would be treated as one of its variables. */
export const plainForRetell = (s: string) => s.replace(/\{\{/g, "{ {").replace(/\}\}/g, "} }");
