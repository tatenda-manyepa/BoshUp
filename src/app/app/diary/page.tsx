import type { Metadata } from "next";
import Link from "next/link";
import { DateTime } from "luxon";
import { PageHeader, StatusChip } from "@/components/ui";
import { requireBusiness } from "@/lib/auth";
import { fmtTime } from "@/lib/format";
import { dayRoute } from "@/lib/route";
import { CancelButton } from "../booking-actions";
import { NewBooking } from "./new-booking";

export const metadata: Metadata = { title: "Diary" };

type Row = {
  id: string;
  starts_at: string;
  ends_at: string;
  status: string;
  source: string;
  postcode: string | null;
  lat: number | null;
  lng: number | null;
  job_details: string | null;
  conversation_id: string | null;
  customers: { name: string | null; phone: string | null } | null;
  services: { name: string } | null;
};

export default async function DiaryPage({ searchParams }: PageProps<"/app/diary">) {
  const { supabase, business } = await requireBusiness();
  const tz = business.timezone;
  const { week, cancelled } = await searchParams;
  const parsed = typeof week === "string" ? DateTime.fromISO(week, { zone: tz }) : null;
  const weekStart = (parsed?.isValid ? parsed : DateTime.now().setZone(tz)).startOf("week");
  const weekEnd = weekStart.plus({ days: 7 });
  const showCancelled = cancelled === "1";

  let query = supabase
    .from("bookings")
    .select("id, starts_at, ends_at, status, source, postcode, lat, lng, job_details, conversation_id, customers(name, phone), services(name)")
    .eq("business_id", business.id)
    .gte("starts_at", weekStart.toUTC().toISO()!)
    .lt("starts_at", weekEnd.toUTC().toISO()!)
    .order("starts_at");
  if (!showCancelled) query = query.neq("status", "cancelled");
  const [{ data: bookings }, { data: services }] = await Promise.all([
    query.returns<Row[]>(),
    supabase.from("services").select("id, name").eq("business_id", business.id).eq("active", true).order("sort"),
  ]);

  const days = Array.from({ length: 7 }, (_, i) => weekStart.plus({ days: i }));
  const href = (d: DateTime) => `/app/diary?week=${d.toISODate()}${showCancelled ? "&cancelled=1" : ""}`;

  return (
    <>
      <PageHeader
        title="Diary"
        subtitle={`${weekStart.toFormat("d LLL")} – ${weekEnd.minus({ days: 1 }).toFormat("d LLL yyyy")}`}
        action={<NewBooking services={services ?? []} defaultDate={DateTime.now().setZone(tz).toISODate()!} />}
      />
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <Link className="btn-secondary px-3 py-1.5" href={href(weekStart.minus({ weeks: 1 }))}>← Previous</Link>
        <Link className="btn-secondary px-3 py-1.5" href="/app/diary">This week</Link>
        <Link className="btn-secondary px-3 py-1.5" href={href(weekStart.plus({ weeks: 1 }))}>Next →</Link>
        <Link className="ml-auto text-muted hover:text-ink" href={`/app/diary?week=${weekStart.toISODate()}${showCancelled ? "" : "&cancelled=1"}`}>
          {showCancelled ? "Hide cancelled" : "Show cancelled"}
        </Link>
      </div>
      <div className="space-y-4">
        {days.map((day) => {
          const list = (bookings ?? []).filter((b) => DateTime.fromISO(b.starts_at, { zone: tz }).hasSame(day, "day"));
          const isToday = day.hasSame(DateTime.now().setZone(tz), "day");
          const route = dayRoute(list.filter((b) => b.status !== "cancelled"));
          return (
            <section key={day.toISODate()}>
              <h2 className={`mb-2 text-sm font-semibold ${isToday ? "eyebrow" : "text-muted"}`}>
                {day.toFormat("cccc d LLLL")}{isToday ? " · Today" : ""}
              </h2>
              {route.areas.length > 0 && (
                <p className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted">
                  {route.areas.map((a) => (
                    <span key={a.area} className="chip bg-brand-50 text-brand-700">
                      {a.area}
                      {a.jobs > 1 ? ` × ${a.jobs}` : ""}
                    </span>
                  ))}
                  {route.driveMinutes > 0 && <span>About {route.driveMinutes} min driving between jobs</span>}
                  {route.zigzag && <span className="text-amber-800">Back and forth between areas: {business.agent_name || "Jo"} will offer new jobs near these first.</span>}
                </p>
              )}
              {list.length ? (
                <div className="space-y-2">
                  {list.map((b) => (
                    <div key={b.id} className="card flex flex-wrap items-center justify-between gap-3 py-4">
                      <div className="flex items-center gap-4">
                        <p className="w-28 text-sm font-bold">{fmtTime(b.starts_at, tz)}–{fmtTime(b.ends_at, tz)}</p>
                        <div>
                          <p className="font-semibold">
                            {b.services?.name ?? "Booking"}
                            {b.source === "test" && <span className="chip ml-2 bg-gray-100 text-gray-600">Test</span>}
                          </p>
                          <p className="text-sm text-muted">
                            {b.customers?.name ?? "Customer"}{b.customers?.phone ? ` · ${b.customers.phone}` : ""}{b.postcode ? ` · ${b.postcode}` : ""}
                          </p>
                          {b.job_details && <p className="mt-1 text-sm">{b.job_details}</p>}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        {b.conversation_id && <Link className="link text-xs" href={`/app/inbox/${b.conversation_id}`}>Chat</Link>}
                        {["pending", "confirmed"].includes(b.status) && <CancelButton id={b.id} />}
                        <StatusChip status={b.status} />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-xl border border-dashed border-line px-4 py-3 text-sm text-muted">Free</p>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
