import { travelMinutes, type LatLng } from "./geo";

type RouteJob = { starts_at: string; postcode: string | null; lat?: number | null; lng?: number | null };

/** "M14 5RT" → "M14" (the postcode district). */
export function postcodeArea(postcode: string | null | undefined): string | null {
  const m = /^([A-Z]{1,2}\d[A-Z\d]?)\s*\d[A-Z]{2}$/i.exec((postcode ?? "").trim());
  return m ? m[1].toUpperCase() : null;
}

/**
 * A day's jobs in the diary, by area: which postcode districts, roughly how
 * long driving between them in time order, and whether the day goes back and
 * forth between areas (A, B, A).
 */
export function dayRoute(jobs: RouteJob[]): { areas: { area: string; jobs: number }[]; driveMinutes: number; zigzag: boolean } {
  const sorted = [...jobs].sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  const counts = new Map<string, number>();
  const order: string[] = [];
  for (const j of sorted) {
    const area = postcodeArea(j.postcode);
    if (!area) continue;
    counts.set(area, (counts.get(area) ?? 0) + 1);
    if (order[order.length - 1] !== area) order.push(area);
  }
  let drive = 0;
  const located = sorted.filter((j) => j.lat != null && j.lng != null).map((j) => ({ lat: j.lat!, lng: j.lng! }) as LatLng);
  for (let i = 1; i < located.length; i++) drive += travelMinutes(located[i - 1], located[i]);
  const zigzag = order.length > new Set(order).size;
  return { areas: [...counts].map(([area, n]) => ({ area, jobs: n })), driveMinutes: Math.round(drive), zigzag };
}
