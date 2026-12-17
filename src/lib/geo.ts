export type LatLng = { lat: number; lng: number };

const EARTH_RADIUS_KM = 6371;

/** Great-circle distance in kilometres. */
export function distanceKm(a: LatLng, b: LatLng): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

export function kmToMiles(km: number): number {
  return km / 1.609344;
}

/**
 * Rough driving time between two points. Straight-line distance is scaled by
 * 1.3 for roads, driven at an average 30 km/h in town, plus 5 minutes to park.
 * Deliberately cautious: a late arrival costs more trust than a slightly
 * emptier diary.
 */
export function travelMinutes(a: LatLng, b: LatLng): number {
  const roadKm = distanceKm(a, b) * 1.3;
  return Math.ceil((roadKm / 30) * 60) + 5;
}

/** Normalise a UK postcode to "AB1 2CD" form. Returns null if it doesn't look valid. */
export function normalisePostcode(input: string): string | null {
  const compact = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!/^[A-Z]{1,2}[0-9][A-Z0-9]?[0-9][A-Z]{2}$/.test(compact)) return null;
  return `${compact.slice(0, -3)} ${compact.slice(-3)}`;
}

export type PostcodeCheck =
  | ({ status: "found" } & LatLng & { postcode: string })
  | { status: "invalid" }
  | { status: "not_found" }
  | { status: "unavailable" };

/**
 * Check a full UK postcode with postcodes.io (free, no key). "not_found" means
 * Royal Mail doesn't list it; "unavailable" means the service didn't answer,
 * so callers can let people carry on rather than block them.
 */
export async function checkPostcode(postcode: string): Promise<PostcodeCheck> {
  const pc = normalisePostcode(postcode);
  if (!pc) return { status: "invalid" };
  try {
    const res = await fetch(`https://api.postcodes.io/postcodes/${encodeURIComponent(pc)}`, {
      signal: AbortSignal.timeout(4000),
    });
    if (res.status === 404) return { status: "not_found" };
    if (!res.ok) return { status: "unavailable" };
    const json = (await res.json()) as { result?: { latitude: number | null; longitude: number | null; postcode: string } };
    if (!json.result) return { status: "not_found" };
    // A few real postcodes (e.g. some PO boxes) have no coordinates.
    if (json.result.latitude == null || json.result.longitude == null) return { status: "unavailable" };
    return { status: "found", lat: json.result.latitude, lng: json.result.longitude, postcode: json.result.postcode };
  } catch {
    return { status: "unavailable" };
  }
}

/** Look up a full UK postcode. Returns null if it isn't found or the service is unreachable. */
export async function lookupPostcode(postcode: string): Promise<(LatLng & { postcode: string }) | null> {
  const r = await checkPostcode(postcode);
  return r.status === "found" ? { lat: r.lat, lng: r.lng, postcode: r.postcode } : null;
}
