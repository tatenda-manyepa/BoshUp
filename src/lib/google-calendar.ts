import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import type { BusyBlock } from "@/lib/availability";

/**
 * Google Calendar, both ways, for the owner's own diary:
 *  - bookings are added to (and removed from) their Google Calendar by the
 *    15-minute job;
 *  - anything already in their calendar counts as busy when Jo offers times.
 * Over Google's REST API, no SDK.
 */

export const GOOGLE_SCOPES = ["openid", "email", "https://www.googleapis.com/auth/calendar.events", "https://www.googleapis.com/auth/calendar.freebusy"];

export function googleConfigured(): boolean {
  return Boolean(env.googleClientId() && env.googleClientSecret());
}

const redirectUri = () => `${env.appUrl()}/api/google/callback`;

/** A signed state, so the callback knows which business and person started it. */
export function signState(businessId: string, userId: string, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ b: businessId, u: userId, t: now })).toString("base64url");
  const sig = createHmac("sha256", env.googleClientSecret()).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function readState(state: string, now = Date.now()): { b: string; u: string } | null {
  const [body, sig] = state.split(".");
  if (!body || !sig) return null;
  const want = createHmac("sha256", env.googleClientSecret()).update(body).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(want);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const v = JSON.parse(Buffer.from(body, "base64url").toString()) as { b: string; u: string; t: number };
    if (now - v.t > 30 * 60 * 1000) return null; // 30 minutes to finish
    return { b: v.b, u: v.u };
  } catch {
    return null;
  }
}

export function authUrl(state: string): string {
  const p = new URLSearchParams({
    client_id: env.googleClientId(),
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: GOOGLE_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

type TokenResponse = { access_token: string; expires_in: number; refresh_token?: string; id_token?: string; error?: string; error_description?: string };

async function token(params: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env.googleClientId(), client_secret: env.googleClientSecret(), ...params }),
    signal: AbortSignal.timeout(10_000),
  });
  const json = (await res.json()) as TokenResponse;
  if (!res.ok || json.error) throw new Error(`Google token error: ${json.error_description ?? json.error ?? res.status}`);
  return json;
}

/** Finish connecting: swap the code for tokens and save them. */
export async function connectFromCode(db: SupabaseClient, businessId: string, userId: string, code: string): Promise<void> {
  const t = await token({ code, grant_type: "authorization_code", redirect_uri: redirectUri() });
  if (!t.refresh_token) throw new Error("Google didn't give a refresh token. Remove BoshUp! from your Google account's connected apps and try again.");
  let email: string | null = null;
  if (t.id_token) {
    try {
      email = (JSON.parse(Buffer.from(t.id_token.split(".")[1], "base64url").toString()) as { email?: string }).email ?? null;
    } catch {
      email = null;
    }
  }
  await db.from("google_calendar_links").upsert({
    business_id: businessId,
    user_id: userId,
    google_email: email,
    refresh_token: t.refresh_token,
    access_token: t.access_token,
    access_expires_at: new Date(Date.now() + (t.expires_in - 60) * 1000).toISOString(),
    connected_at: new Date().toISOString(),
    last_error: null,
  });
}

type Link = { business_id: string; calendar_id: string; refresh_token: string; access_token: string | null; access_expires_at: string | null };

async function linkFor(db: SupabaseClient, businessId: string): Promise<Link | null> {
  const { data } = await db.from("google_calendar_links").select("business_id, calendar_id, refresh_token, access_token, access_expires_at").eq("business_id", businessId).maybeSingle<Link>();
  return data;
}

async function accessToken(db: SupabaseClient, link: Link): Promise<string> {
  if (link.access_token && link.access_expires_at && Date.parse(link.access_expires_at) > Date.now()) return link.access_token;
  const t = await token({ refresh_token: link.refresh_token, grant_type: "refresh_token" });
  const expires = new Date(Date.now() + (t.expires_in - 60) * 1000).toISOString();
  await db.from("google_calendar_links").update({ access_token: t.access_token, access_expires_at: expires }).eq("business_id", link.business_id);
  link.access_token = t.access_token;
  link.access_expires_at = expires;
  return t.access_token;
}

async function gcal<T>(db: SupabaseClient, link: Link, method: string, path: string, body?: unknown): Promise<T | null> {
  const res = await fetch(`https://www.googleapis.com/calendar/v3/${path}`, {
    method,
    headers: { Authorization: `Bearer ${await accessToken(db, link)}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(8_000),
  });
  if (res.status === 404 || res.status === 410) return null;
  if (!res.ok) throw new Error(`Google Calendar ${method} ${path.split("?")[0]} failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
  return res.status === 204 ? null : ((await res.json()) as T);
}

/** Busy times in the owner's Google Calendar. Never throws: a Google hiccup must not stop bookings. */
export async function googleBusy(db: SupabaseClient, businessId: string, from: Date, to: Date): Promise<BusyBlock[]> {
  if (!googleConfigured()) return [];
  try {
    const link = await linkFor(db, businessId);
    if (!link) return [];
    const r = await gcal<{ calendars: Record<string, { busy?: { start: string; end: string }[] }> }>(db, link, "POST", "freeBusy", {
      timeMin: from.toISOString(),
      timeMax: to.toISOString(),
      items: [{ id: link.calendar_id }],
    });
    return (r?.calendars?.[link.calendar_id]?.busy ?? []).map((b) => ({ start: b.start, end: b.end }));
  } catch (err) {
    console.error("Google busy times failed", businessId, err);
    return [];
  }
}

type SyncRow = {
  id: string;
  business_id: string;
  status: string;
  starts_at: string;
  ends_at: string;
  postcode: string | null;
  address: string | null;
  job_details: string | null;
  google_event_id: string | null;
  google_synced_start: string | null;
  customers: { name: string | null; phone: string | null } | null;
  services: { name: string } | null;
};

/**
 * Bring each linked calendar up to date with the owner's own bookings (not
 * jobs passed to others): add new ones, move changed ones, remove cancelled ones.
 * Run by the 15-minute job.
 */
export async function syncCalendars(db: SupabaseClient, now = new Date()): Promise<{ added: number; moved: number; removed: number; failed: number }> {
  const run = { added: 0, moved: 0, removed: 0, failed: 0 };
  if (!googleConfigured()) return run;
  const { data: links } = await db.from("google_calendar_links").select("business_id, calendar_id, refresh_token, access_token, access_expires_at").limit(500);
  for (const link of (links ?? []) as Link[]) {
    const { data: biz } = await db.from("businesses").select("name, timezone").eq("id", link.business_id).maybeSingle<{ name: string; timezone: string }>();
    const { data: rows } = await db
      .from("bookings")
      .select("id, business_id, status, starts_at, ends_at, postcode, address, job_details, google_event_id, google_synced_start, assigned_to, sub_name, customers(name, phone), services(name)")
      .eq("business_id", link.business_id)
      .neq("source", "test")
      .gte("ends_at", new Date(now.getTime() - 86_400_000).toISOString())
      .lte("starts_at", new Date(now.getTime() + 90 * 86_400_000).toISOString())
      .limit(500)
      .returns<(SyncRow & { assigned_to: string | null; sub_name: string | null })[]>();
    let error: string | null = null;
    for (const b of rows ?? []) {
      const live = ["pending", "confirmed"].includes(b.status) && !b.assigned_to && !b.sub_name;
      try {
        if (live && !b.google_event_id) {
          const ev = await gcal<{ id: string }>(db, link, "POST", `calendars/${encodeURIComponent(link.calendar_id)}/events`, eventBody(b, biz));
          if (ev) await db.from("bookings").update({ google_event_id: ev.id, google_synced_start: b.starts_at }).eq("id", b.id);
          run.added++;
        } else if (live && b.google_event_id && b.google_synced_start && Date.parse(b.google_synced_start) !== Date.parse(b.starts_at)) {
          await gcal(db, link, "PATCH", `calendars/${encodeURIComponent(link.calendar_id)}/events/${encodeURIComponent(b.google_event_id)}`, eventBody(b, biz));
          await db.from("bookings").update({ google_synced_start: b.starts_at }).eq("id", b.id);
          run.moved++;
        } else if (!live && b.google_event_id && b.status !== "completed") {
          await gcal(db, link, "DELETE", `calendars/${encodeURIComponent(link.calendar_id)}/events/${encodeURIComponent(b.google_event_id)}`);
          await db.from("bookings").update({ google_event_id: null, google_synced_start: null }).eq("id", b.id);
          run.removed++;
        }
      } catch (err) {
        run.failed++;
        error = err instanceof Error ? err.message : String(err);
        if (/invalid_grant/.test(error)) break; // access was removed in Google; stop for this business
      }
    }
    await db.from("google_calendar_links").update({ last_synced_at: now.toISOString(), last_error: error }).eq("business_id", link.business_id);
  }
  return run;
}

function eventBody(b: SyncRow, biz: { name: string; timezone: string } | null) {
  const who = b.customers?.name ?? "Customer";
  return {
    summary: `${b.services?.name ?? "Booking"}: ${who}${b.status === "pending" ? " (to approve)" : ""}`,
    location: [b.address, b.postcode].filter(Boolean).join(", ") || undefined,
    description: [b.job_details, b.customers?.phone ? `Phone: ${b.customers.phone}` : null, `Booked through BoshUp!${biz ? ` for ${biz.name}` : ""}.`].filter(Boolean).join("\n"),
    start: { dateTime: b.starts_at, timeZone: biz?.timezone ?? "Europe/London" },
    end: { dateTime: b.ends_at, timeZone: biz?.timezone ?? "Europe/London" },
    extendedProperties: { private: { boshup_booking: b.id } },
    reminders: { useDefault: true },
  };
}

/** Disconnect: tell Google to forget the access, then delete the tokens. */
export async function disconnectGoogle(db: SupabaseClient, businessId: string): Promise<void> {
  const link = await linkFor(db, businessId);
  if (!link) return;
  await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(link.refresh_token)}`, { method: "POST", signal: AbortSignal.timeout(8_000) }).catch(() => undefined);
  await db.from("google_calendar_links").delete().eq("business_id", businessId);
  await db.from("bookings").update({ google_event_id: null, google_synced_start: null }).eq("business_id", businessId).not("google_event_id", "is", null);
}
