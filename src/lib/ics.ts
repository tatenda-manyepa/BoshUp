/**
 * A calendar feed (iCalendar, RFC 5545) of someone's BoshUp! jobs, for Apple
 * Calendar, Outlook, Samsung and anything else that can subscribe to a link.
 */

export type FeedJob = {
  id: string;
  starts_at: string;
  ends_at: string;
  status: string;
  service: string | null;
  customer: string | null;
  phone: string | null;
  place: string | null;
  details: string | null;
  updated?: string | null;
};

/** Text values escape backslashes, semicolons, commas and new lines. */
export function icsText(v: string): string {
  return v.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** Lines longer than 75 bytes are folded onto the next line with a leading space. */
export function fold(line: string): string {
  const bytes = new TextEncoder();
  if (bytes.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = "";
  for (const ch of line) {
    if (bytes.encode(current + ch).length > (parts.length ? 74 : 75)) {
      parts.push(current);
      current = ch;
    } else current += ch;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

export function buildIcs(opts: { name: string; jobs: FeedJob[]; appUrl: string; now?: Date }): string {
  const now = stamp((opts.now ?? new Date()).toISOString());
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//KAI-TEQ//BoshUp!//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsText(opts.name)}`,
    "X-PUBLISHED-TTL:PT15M",
    "REFRESH-INTERVAL;VALUE=DURATION:PT15M",
  ];
  for (const j of opts.jobs) {
    const title = [j.service || "Job", j.customer].filter(Boolean).join(" · ");
    const description = [j.customer ? `Customer: ${j.customer}` : null, j.phone ? `Phone: ${j.phone}` : null, j.details ? `Details: ${j.details}` : null, `Open in BoshUp!: ${opts.appUrl}/app/diary`]
      .filter(Boolean)
      .join("\n");
    lines.push(
      "BEGIN:VEVENT",
      `UID:${j.id}@boshup`,
      `DTSTAMP:${now}`,
      ...(j.updated ? [`LAST-MODIFIED:${stamp(j.updated)}`] : []),
      `DTSTART:${stamp(j.starts_at)}`,
      `DTEND:${stamp(j.ends_at)}`,
      `SUMMARY:${icsText(j.status === "pending" ? `(To confirm) ${title}` : title)}`,
      ...(j.place ? [`LOCATION:${icsText(j.place)}`] : []),
      `DESCRIPTION:${icsText(description)}`,
      `STATUS:${j.status === "cancelled" ? "CANCELLED" : j.status === "pending" ? "TENTATIVE" : "CONFIRMED"}`,
      "TRANSP:OPAQUE",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
