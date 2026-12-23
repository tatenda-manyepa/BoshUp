/**
 * Which job a customer's photo belongs to. A customer has one long WhatsApp
 * chat, so a photo is matched to a booking by when it was sent. Worked out when
 * a page is shown (nothing extra is stored), so moving or cancelling a booking
 * never leaves photos behind. Kept free of server code so it can be unit tested.
 */
export type JobPhoto = { path: string; kind: "image" | "video"; at: string; caption: string | null };
export type PhotoJob = { id: string; created_at: string; ends_at: string; status: string; photos?: string[] | null };

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Sent just before booking: part of agreeing that job, even with another one already in the diary. */
const JUST_BEFORE = 3 * HOUR;
/** Sent earlier, e.g. while they waited for a quote. */
const BEFORE = 60 * DAY;
/** Sent once the job is over, e.g. "it's leaking again". */
const AFTER = 14 * DAY;

/** The job this photo is about, or null. `jobs` are all of one customer's bookings. */
export function jobForPhoto(photo: Pick<JobPhoto, "path" | "at">, jobs: PhotoJob[]): string | null {
  const live = jobs.filter((j) => j.status !== "cancelled").sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  // The photos on an accepted quote go with the job it became.
  const quoted = live.find((j) => j.photos?.includes(photo.path));
  if (quoted) return quoted.id;
  const at = Date.parse(photo.at);
  const next = live.find((j) => Date.parse(j.created_at) >= at);
  const wait = next ? Date.parse(next.created_at) - at : Infinity;
  if (next && wait <= JUST_BEFORE) return next.id;
  const booked = live.filter((j) => Date.parse(j.created_at) < at);
  const open = booked.filter((j) => Date.parse(j.ends_at) >= at).at(-1);
  if (open) return open.id;
  if (next && wait <= BEFORE) return next.id;
  const over = booked.sort((a, b) => Date.parse(a.ends_at) - Date.parse(b.ends_at)).at(-1);
  return over && at - Date.parse(over.ends_at) <= AFTER ? over.id : null;
}

/** "[Sent a photo with the caption: the leak]" → "the leak"; other placeholders → nothing. */
export function captionFrom(body: string): string | null {
  if (!body.startsWith("[")) return body || null;
  return /caption: ([\s\S]*)\]$/.exec(body)?.[1] ?? null;
}
