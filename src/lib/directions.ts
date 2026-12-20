/** One-tap directions to a job, in Google Maps or Apple Maps. */

export type JobPlace = { address?: string | null; postcode?: string | null; lat?: number | null; lng?: number | null };

/** The destination as text, or null when there's nowhere to go (e.g. the customer comes to the business). */
export function destination(p: JobPlace): string | null {
  const address = (p.address ?? "").trim();
  if (/^At /.test(address)) return null; // "At <business name>": the customer comes to you.
  const postcode = (p.postcode ?? "").trim().toUpperCase();
  if (address && postcode && !address.toUpperCase().includes(postcode.replace(/\s+/g, " "))) return `${address}, ${postcode}`;
  if (address) return address;
  if (postcode) return postcode;
  if (p.lat != null && p.lng != null) return `${p.lat},${p.lng}`;
  return null;
}

export function googleMapsLink(p: JobPlace): string | null {
  const to = destination(p);
  return to ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(to)}&travelmode=driving` : null;
}

export function appleMapsLink(p: JobPlace): string | null {
  const to = destination(p);
  return to ? `https://maps.apple.com/?daddr=${encodeURIComponent(to)}&dirflg=d` : null;
}
