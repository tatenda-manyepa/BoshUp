/**
 * Shops near a place, for Jo: "where can I get a compression fitting near my
 * next job?". Uses OpenStreetMap (Overpass API, free, no key), and always adds a
 * Google Maps search link so the owner can see opening times and more options.
 */
import { distanceKm, kmToMiles, type LatLng } from "@/lib/geo";

export const SHOP_KINDS = ["trade_counter", "plumbing", "electrical", "building", "hardware", "beauty", "garden", "car_parts", "recycling_tip"] as const;
export type ShopKind = (typeof SHOP_KINDS)[number];

/** OpenStreetMap shop= values for each kind of shop a tradesperson might need. */
const SHOP_TAGS: Record<Exclude<ShopKind, "recycling_tip">, string[]> = {
  trade_counter: ["trade", "hardware", "doityourself", "building_materials"],
  plumbing: ["trade", "plumbing", "bathroom_furnishing", "hardware", "doityourself"],
  electrical: ["electrical", "trade", "hardware", "doityourself", "lighting"],
  building: ["trade", "building_materials", "doityourself", "hardware", "timber"],
  hardware: ["hardware", "doityourself", "trade"],
  beauty: ["beauty", "cosmetics", "hairdresser_supply", "chemist", "wholesale"],
  garden: ["garden_centre", "doityourself", "hardware", "agrarian"],
  car_parts: ["car_parts", "motorcycle", "tyres"],
};

export type Shop = {
  name: string;
  miles: number;
  address: string | null;
  opening_hours: string | null;
  phone: string | null;
  map: string;
};

type OverpassElement = { lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> };

export function overpassQuery(kind: ShopKind, at: LatLng, radiusMetres: number): string {
  const around = `(around:${Math.round(radiusMetres)},${at.lat},${at.lng})`;
  if (kind === "recycling_tip") {
    // Household waste recycling centres (the tip) and waste transfer stations, which take trade waste.
    return `[out:json][timeout:12];(nwr["amenity"="recycling"]["recycling_type"="centre"]${around};nwr["amenity"="waste_transfer_station"]${around};);out center tags 60;`;
  }
  const tags = SHOP_TAGS[kind].join("|");
  return `[out:json][timeout:12];nwr["shop"~"^(${tags})$"]["name"]${around};out center tags 60;`;
}

export function mapsSearchLink(what: string, near: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${what} near ${near}`)}`;
}

/** Turns Overpass results into the nearest named shops, closest first. */
export function parseShops(elements: OverpassElement[], at: LatLng, limit = 6): Shop[] {
  const seen = new Set<string>();
  const shops: Shop[] = [];
  for (const e of elements) {
    const t = e.tags ?? {};
    const lat = e.lat ?? e.center?.lat;
    const lng = e.lon ?? e.center?.lon;
    if (t.amenity && !t.name) t.name = t.amenity === "waste_transfer_station" ? "Waste transfer station" : "Recycling centre";
    if (!t.name || lat == null || lng == null) continue;
    const key = `${t.name.toLowerCase()}|${lat.toFixed(3)}|${lng.toFixed(3)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const address = [[t["addr:housenumber"], t["addr:street"]].filter(Boolean).join(" "), t["addr:city"] ?? t["addr:town"], t["addr:postcode"]]
      .filter(Boolean)
      .join(", ");
    shops.push({
      name: t.brand && !t.name.toLowerCase().includes(t.brand.toLowerCase()) ? `${t.name} (${t.brand})` : t.name,
      miles: Math.round(kmToMiles(distanceKm(at, { lat, lng })) * 10) / 10,
      address: address || null,
      opening_hours: t.opening_hours ?? null,
      phone: t.phone ?? t["contact:phone"] ?? null,
      map: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`,
    });
  }
  return shops.sort((a, b) => a.miles - b.miles).slice(0, limit);
}

const OVERPASS_URL = "https://overpass-api.de/api/interpreter";

/** The nearest shops of a kind, looking 5 miles out and then 15. Empty if the map service is down. */
export async function findShops(kind: ShopKind, at: LatLng, fetcher: typeof fetch = fetch): Promise<Shop[]> {
  for (const radius of [8_000, 24_000]) {
    try {
      const res = await fetcher(OVERPASS_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "BoshUp/1.0 (kai-teq.com)" },
        body: `data=${encodeURIComponent(overpassQuery(kind, at, radius))}`,
        signal: AbortSignal.timeout(9_000),
      });
      if (!res.ok) return [];
      const json = (await res.json()) as { elements?: OverpassElement[] };
      const shops = parseShops(json.elements ?? [], at);
      if (shops.length) return shops;
    } catch (err) {
      console.error("Shop search failed", err);
      return [];
    }
  }
  return [];
}
