/**
 * The free digital business card: who gets one, and the small pieces every
 * version of it shares (page, downloaded picture, saved contact). Free of
 * server code, so it can be tested and used in the browser.
 */
import { DateTime } from "luxon";
import { outwardCode } from "@/lib/business-page";
import { isPaidPlan, isSuspended, TRIAL_DAYS, type BillingFields } from "@/lib/plans";
import type { Business } from "@/lib/types";

export type CardPicture = "logo" | "photo" | "initials";

export type CardDetails = {
  name: string;
  role: string | null;
  business_name: string | null;
  tagline: string | null;
  phone: string | null;
  email: string | null;
  picture: CardPicture;
};

export type BusinessCard = CardDetails & {
  business_id: string;
  token: string;
  logo_path: string | null;
  photo_path: string | null;
  work_path: string | null;
  earned_at: string | null;
  updated_at: string;
};

export const CARD_TOKEN_RE = /^[A-Za-z0-9_-]{12}$/;

export const trialEnds = (b: Pick<BillingFields, "created_at">) => new Date(Date.parse(b.created_at) + TRIAL_DAYS * 86_400_000);

/** How long new customers get the card on any plan, counted from the day BoshUp! goes on sale. */
export const OFFER_MONTHS = 6;

/** The moment the offer closes (midnight UK time), or null while no launch day is set. A date that can't be read counts as not set. */
export function offerEnds(launchDate: string): Date | null {
  const launch = DateTime.fromFormat(launchDate, "yyyy-MM-dd", { zone: "Europe/London" });
  return launch.isValid ? launch.plus({ months: OFFER_MONTHS }).toJSDate() : null;
}

type CardFields = BillingFields & Pick<Business, "first_subscribed_at">;

/**
 * Whether the business's plan comes with a card. Every paid plan for those who
 * first subscribed before the offer closed; Pro and Growth for everyone else.
 */
export function cardIncluded(b: CardFields, ends: Date | null, now = new Date()): boolean {
  if (!isPaidPlan(b.plan)) return false;
  if (b.plan !== "starter" || !ends) return true;
  return (b.first_subscribed_at ? new Date(b.first_subscribed_at) : now) < ends;
}

/** Tatenda's rule (23 Dec 2026): their plan includes the card, and the 7-day free trial is over. */
export function cardEarned(b: CardFields, ends: Date | null, now = new Date()): boolean {
  return !isSuspended(b) && cardIncluded(b, ends, now) && now >= trialEnds(b);
}

/** Up to two letters for a card without a picture: "Sam Hartley" → "SH". */
export function initials(name: string): string {
  const words = name.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
  const picked = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return picked.map((w) => [...w.replace(/^[^\p{L}\p{N}]+/u, "")][0]?.toUpperCase() ?? "").join("") || "B!";
}

/** Digits only, with a leading + kept. Null if it can't be a phone number. */
export function cleanPhone(phone: string): string | null {
  const d = phone.replace(/\(0\)/g, "").replace(/[^\d+]/g, "");
  return /^\+?\d{8,15}$/.test(d) ? d : null;
}

/** What tel: links and saved contacts use: "07700 900123" → "+447700900123". */
export function dialable(phone: string): string {
  const d = cleanPhone(phone) ?? phone;
  return /^0[1-9]/.test(d) && !d.startsWith("00") ? `+44${d.slice(1)}` : d;
}

/** How people read it: "+447700900123" → "07700 900123". Other numbers stay as they are. */
export function readablePhone(phone: string): string {
  const m = /^\+44(7\d{3})(\d{6})$/.exec(cleanPhone(phone) ?? "");
  return m ? `0${m[1]} ${m[2]}` : phone;
}

const escape = (v: string) => v.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1");

/** vCard lines over 75 bytes are folded, without splitting a letter in half. */
function fold(line: string): string {
  const out: string[] = [];
  let current = "";
  let size = 0;
  for (const ch of line) {
    const bytes = new TextEncoder().encode(ch).length;
    if (size + bytes > 73) {
      out.push(current);
      current = " ";
      size = 1;
    }
    current += ch;
    size += bytes;
  }
  return [...out, current].join("\r\n");
}

/** The file "Save contact" opens in the phone's contacts app. */
export function vCard(c: CardDetails, url: string): string {
  const words = c.name.trim().split(/\s+/);
  const last = words.length > 1 ? words.pop()! : "";
  const lines = ["BEGIN:VCARD", "VERSION:3.0", `N:${escape(last)};${escape(words.join(" "))};;;`, `FN:${escape(c.name.trim())}`];
  if (c.business_name) lines.push(`ORG:${escape(c.business_name)}`);
  if (c.role) lines.push(`TITLE:${escape(c.role)}`);
  if (c.phone) lines.push(`TEL;TYPE=WORK,VOICE:${dialable(c.phone)}`);
  if (c.email) lines.push(`EMAIL;TYPE=WORK:${escape(c.email)}`);
  lines.push(`URL:${url}`, "END:VCARD");
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** Only the letters the card picture's own fonts can draw (European alphabets and common marks). */
export function plainText(v: string): string {
  return v.replace(/[^\u0020-\u024f\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u20ac]/g, "").replace(/\s+/g, " ").trim();
}

/** "Sam Hartley" → "sam-hartley", safe in a download's file name. */
export function fileName(name: string): string {
  return name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "business-card";
}

/** A first card from what BoshUp! already knows. The owner checks it before saving. */
export function startingCard(b: Business, o: { email: string; whatsapp: string | null }): CardDetails {
  const area = outwardCode(b.home_postcode);
  const phone = o.whatsapp ?? b.owner_mobile;
  const where = b.work_mode === "premises" ? (area ? `Based in ${area}` : "") : area ? `Covering ${area} and nearby` : "";
  return {
    name: b.owner_name ?? "",
    role: "Owner",
    business_name: b.name,
    tagline: [b.trade, where].filter(Boolean).join(" · ").slice(0, 90) || null,
    phone: phone ? readablePhone(phone) : null,
    email: o.email || null,
    picture: b.logo_path ? "logo" : "initials",
  };
}
