import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { BusyBlock, WorkingHours } from "./availability";
import { googleBusy } from "./google-calendar";
import type { Business, Service, WorkingHoursRow } from "./types";

export type BusinessContext = {
  business: Business;
  services: Service[];
  hours: WorkingHours[];
};

export async function loadBusinessContext(db: SupabaseClient, businessId: string): Promise<BusinessContext> {
  const [b, s, h] = await Promise.all([
    db.from("businesses").select("*").eq("id", businessId).single(),
    db.from("services").select("*").eq("business_id", businessId).eq("active", true).order("sort"),
    db.from("working_hours").select("*").eq("business_id", businessId),
  ]);
  if (b.error || !b.data) throw new Error(`Business ${businessId} not found: ${b.error?.message}`);
  return {
    business: b.data as Business,
    services: (s.data ?? []) as Service[],
    hours: ((h.data ?? []) as WorkingHoursRow[]).map((r) => ({
      weekday: r.weekday,
      start: r.start_time,
      end: r.end_time,
    })),
  };
}

/** Live bookings and time off that overlap [from, to]. */
export async function loadBusy(
  db: SupabaseClient,
  businessId: string,
  from: Date,
  to: Date,
): Promise<BusyBlock[]> {
  const [bookings, off, google] = await Promise.all([
    db
      .from("bookings")
      .select("starts_at, ends_at, lat, lng")
      .eq("business_id", businessId)
      .in("status", ["pending", "confirmed"])
      // Only the owner's own diary lane: jobs passed to a team member or
      // someone outside BoshUp! free the owner's time for Jo to fill (0011).
      .is("assigned_to", null)
      .is("sub_name", null)
      .lt("starts_at", to.toISOString())
      .gt("ends_at", from.toISOString()),
    db
      .from("time_off")
      .select("starts_at, ends_at")
      .eq("business_id", businessId)
      .lt("starts_at", to.toISOString())
      .gt("ends_at", from.toISOString()),
    // Anything already in the owner's Google Calendar (0013), if they linked it.
    googleBusy(db, businessId, from, to),
  ]);
  const busy: BusyBlock[] = [...google];
  for (const r of bookings.data ?? []) {
    busy.push({
      start: r.starts_at,
      end: r.ends_at,
      location: r.lat != null && r.lng != null ? { lat: r.lat, lng: r.lng } : null,
    });
  }
  for (const r of off.data ?? []) busy.push({ start: r.starts_at, end: r.ends_at });
  return busy;
}

/** Travels to customers (always, or as one option). Needs a base and a radius. */
export function isMobileBusiness(b: Business): boolean {
  return b.work_mode !== "premises" && b.home_lat != null && b.home_lng != null && b.travel_radius_miles > 0;
}

/** Offers both: customers can come to the business, or it goes to them. */
export function offersBoth(b: Business): boolean {
  return b.work_mode === "both" && isMobileBusiness(b);
}
