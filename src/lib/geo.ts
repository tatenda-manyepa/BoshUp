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

/**
 * Look up a full UK postcode with postcodes.io (free, no key).
 * Returns null if the postcode isn't found or the service is unreachable.
 */
export async function lookupPostcode(postcode: string): Promise<(LatLng & { postcode: string }) | null> {
  const pc = normalisePostcode(postcode);
  if (!pc) return null;
  try {
    const res = await fetch(`https://api.postcodes.io/postcodes/${encodeURIComponent(pc)}`, {
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { result?: { latitude: number; longitude: number; postcode: string } };
    if (!json.result) return null;
    return { lat: json.result.latitude, lng: json.result.longitude, postcode: json.result.postcode };
  } catch {
    return null;
  }
}
