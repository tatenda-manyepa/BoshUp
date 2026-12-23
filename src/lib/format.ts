import { DateTime } from "luxon";

export const TZ = "Europe/London";

const HANDOVER_TITLES: Record<string, string> = { no_reply: "A customer needs a reply", busy_chat: "An unusually busy chat", tell_the_customer: "Let a customer know", quote_accepted: "Quote accepted: agree a date" };

/** Heading for something under "Needs you". */
export function handoverTitle(reason: string): string {
  const words = HANDOVER_TITLES[reason] ?? reason.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A UK (or international) phone number as +44…, however it was typed. Null if it can't be one. */
export function toE164(raw: string): string | null {
  const d = raw.replace(/\(0\)/g, "").replace(/[^\d+]/g, "").replace(/^00/, "+");
  if (d.startsWith("+")) return /^\+[1-9]\d{7,14}$/.test(d) ? d : null;
  if (/^0[1-9]\d{8,9}$/.test(d)) return `+44${d.slice(1)}`;
  if (/^44[1-9]\d{8,9}$/.test(d)) return `+${d}`;
  return null;
}

export function fmtTime(iso: string, tz = TZ) {
  const dt = DateTime.fromISO(iso, { zone: tz });
  return dt.minute === 0 ? dt.toFormat("ha").toLowerCase() : dt.toFormat("h:mma").toLowerCase();
}

export function fmtDay(iso: string, tz = TZ) {
  return DateTime.fromISO(iso, { zone: tz }).toFormat("ccc d LLL");
}

export function fmtDayTime(iso: string, tz = TZ) {
  return `${fmtDay(iso, tz)}, ${fmtTime(iso, tz)}`;
}

export function fmtRelative(iso: string) {
  return DateTime.fromISO(iso).toRelative({ style: "short" }) ?? "";
}

export function initials(name: string | null | undefined) {
  if (!name) return "?";
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}
