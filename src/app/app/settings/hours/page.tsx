import type { Metadata } from "next";
import { DateTime } from "luxon";
import { ActionForm } from "@/components/action-form";
import { requireBusiness } from "@/lib/auth";
import { addTimeOff } from "../actions";
import { HoursEditor } from "./hours-editor";
import { RemoveTimeOff } from "./remove-time-off";

export const metadata: Metadata = { title: "Hours" };

export default async function HoursPage() {
  const { supabase, business } = await requireBusiness();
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
