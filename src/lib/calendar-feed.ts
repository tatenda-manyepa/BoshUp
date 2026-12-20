import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import { destination } from "@/lib/directions";
import { buildIcs, type FeedJob } from "@/lib/ics";
import { newToken } from "@/lib/team";

/** The person's private calendar address, made the first time it's needed. */
export async function calendarToken(db: SupabaseClient, businessId: string, userId: string, reset = false): Promise<string | null> {
  const { data: m } = await db.from("business_members").select("calendar_token").eq("business_id", businessId).eq("user_id", userId).maybeSingle<{ calendar_token: string | null }>();
  if (!m) return null;
  if (m.calendar_token && !reset) return m.calendar_token;
  const token = newToken();
  const { error } = await db.from("business_members").update({ calendar_token: token }).eq("business_id", businessId).eq("user_id", userId);
  if (error) {
    console.error("Calendar link not saved", error.message);
    return null;
  }
  return token;
}

export function feedUrls(token: string) {
  const https = `${env.appUrl().replace(/\/$/, "")}/api/calendar/${token}.ics`;
  const webcal = https.replace(/^https?:/, "webcal:");
  return {
    https,
    webcal,
    google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`,
    outlook: `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(https)}&name=${encodeURIComponent("BoshUp! jobs")}`,
  };
}

type Row = {
  id: string;
  starts_at: string;
  ends_at: string;
  status: string;
  address: string | null;
  postcode: string | null;
  lat: number | null;
  lng: number | null;
  job_details: string | null;
  customers: { name: string | null; phone: string | null } | null;
  services: { name: string } | null;
};

/** The feed for one calendar link: the owner's own jobs, or a team member's. Null if the link isn't valid. */
export async function calendarFeed(db: SupabaseClient, token: string, now = new Date()): Promise<string | null> {
  const { data: m } = await db.from("business_members").select("business_id, user_id, role").eq("calendar_token", token).maybeSingle<{ business_id: string; user_id: string; role: string }>();
  if (!m) return null;
  const { data: b } = await db.from("businesses").select("name, suspended_at").eq("id", m.business_id).maybeSingle<{ name: string; suspended_at: string | null }>();
  if (!b || b.suspended_at) return null;
  let q = db
    .from("bookings")
    .select("id, starts_at, ends_at, status, address, postcode, lat, lng, job_details, customers(name, phone), services(name)")
    .eq("business_id", m.business_id)
    .in("status", ["pending", "confirmed", "completed"])
    .gte("starts_at", new Date(now.getTime() - 30 * 86_400_000).toISOString())
    .lte("starts_at", new Date(now.getTime() + 180 * 86_400_000).toISOString())
    .order("starts_at")
    .limit(1000);
  // The owner's calendar has the jobs they do themselves; a team member's has the jobs passed to them.
  q = m.role === "owner" ? q.is("assigned_to", null).is("sub_name", null) : q.eq("assigned_to", m.user_id);
  const { data } = await q.returns<Row[]>();
  const jobs: FeedJob[] = (data ?? []).map((r) => ({
    id: r.id,
    starts_at: r.starts_at,
    ends_at: r.ends_at,
    status: r.status,
    service: r.services?.name ?? null,
    customer: r.customers?.name ?? null,
    phone: r.customers?.phone ?? null,
    place: destination(r),
    details: r.job_details,
  }));
  return buildIcs({ name: `${b.name} · BoshUp!`, jobs, appUrl: env.appUrl().replace(/\/$/, ""), now });
}
