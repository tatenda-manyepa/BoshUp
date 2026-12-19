import type { Metadata } from "next";
import { DateTime } from "luxon";
import { ActionForm } from "@/components/action-form";
import { requireBusiness } from "@/lib/auth";
import { Notice } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { googleConfigured } from "@/lib/google-calendar";
import { createAdminClient } from "@/lib/supabase/admin";
import { disconnectGoogleCalendar } from "../../google-actions";
import { addTimeOff } from "../actions";
import { HoursEditor } from "./hours-editor";
import { RemoveTimeOff } from "./remove-time-off";

export const metadata: Metadata = { title: "Hours" };

export default async function HoursPage({ searchParams }: PageProps<"/app/settings/hours">) {
  const { supabase, business } = await requireBusiness();
  const { google } = await searchParams;
  const gcal = googleConfigured()
    ? (await createAdminClient().from("google_calendar_links").select("google_email, last_synced_at, last_error").eq("business_id", business.id).maybeSingle<{ google_email: string | null; last_synced_at: string | null; last_error: string | null }>()).data
    : null;
  const an = business.agent_name || "Jo";
  const [{ data: hours }, { data: off }] = await Promise.all([
    supabase.from("working_hours").select("weekday, start_time, end_time").eq("business_id", business.id).order("weekday").order("start_time"),
    supabase.from("time_off").select("id, starts_at, ends_at, reason").eq("business_id", business.id).gte("ends_at", new Date().toISOString()).order("starts_at"),
  ]);
  const tz = business.timezone;
  return (
    <div className="space-y-6">
      <div>
        <h2 className="h2 mb-1">Working hours</h2>
        <p className="mb-3 text-sm text-muted">{business.agent_name || "Jo"} only offers times inside these hours. Add a second shift for evenings, e.g. after your day job.</p>
        <HoursEditor initial={(hours ?? []).map((h) => ({ weekday: h.weekday, start: h.start_time, end: h.end_time }))} />
      </div>
      <section className="card">
        <h2 className="h2">Google Calendar</h2>
        {!googleConfigured() ? (
          <p className="mt-1 text-sm text-muted">Calendar sync isn&apos;t available yet.</p>
        ) : gcal ? (
          <>
            <p className="mt-1 text-sm">
              <span className="chip mr-2 bg-green-50 text-green-800">Connected{gcal.google_email ? `: ${gcal.google_email}` : ""}</span>
              Your bookings appear in your Google Calendar, and anything already in it counts as busy, so {an} won&apos;t book over it.
            </p>
            {gcal.last_error && /invalid_grant/.test(gcal.last_error) && (
              <div className="mt-3"><Notice tone="warning">Google has stopped letting BoshUp! in. Disconnect and connect again.</Notice></div>
            )}
            <p className="hint mt-2">New bookings show in Google within 15 minutes. Jobs you pass to others aren&apos;t added.</p>
            <form action={disconnectGoogleCalendar} className="mt-3">
              <SubmitButton className="btn-secondary" pendingText="Disconnecting…">Disconnect</SubmitButton>
            </form>
          </>
        ) : (
          <>
            <p className="mt-1 text-sm text-muted">
              Connect your Google Calendar: your bookings appear in it, and your personal plans there (school run, dentist) count as busy so {an} never books over them.
            </p>
            {google === "error" && <div className="mt-3"><Notice tone="error">That didn&apos;t connect. Try again.</Notice></div>}
            <a className="btn-primary mt-3 inline-flex" href="/api/google/connect">Connect Google Calendar</a>
          </>
        )}
        {google === "done" && gcal && <div className="mt-3"><Notice tone="success">Connected. Your bookings will appear in Google shortly.</Notice></div>}
      </section>
      <div>
        <h2 className="h2 mb-3">Holidays and days off</h2>
        <div className="card">
          {off?.length ? (
            <ul className="mb-4 divide-y divide-line">
              {off.map((o) => (
                <li key={o.id} className="flex items-center justify-between py-2 text-sm">
                  <span>
                    {DateTime.fromISO(o.starts_at, { zone: tz }).toFormat("ccc d LLL")} – {DateTime.fromISO(o.ends_at, { zone: tz }).toFormat("ccc d LLL")}
                    {o.reason ? <span className="text-muted"> · {o.reason}</span> : null}
                  </span>
                  <RemoveTimeOff id={o.id} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="mb-4 text-sm text-muted">No time off booked.</p>
          )}
          <ActionForm action={addTimeOff} submitLabel="Add time off">
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-sm">From<input type="date" name="from" className="input mt-1" required /></label>
              <label className="text-sm">To<input type="date" name="to" className="input mt-1" required /></label>
              <label className="text-sm">Reason (optional)<input name="reason" className="input mt-1" placeholder="Holiday" /></label>
            </div>
          </ActionForm>
        </div>
      </div>
    </div>
  );
}
