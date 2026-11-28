import { DateTime } from "luxon";

export const TZ = "Europe/London";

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
