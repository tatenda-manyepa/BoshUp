import type { Metadata } from "next";
import Link from "next/link";
import { DateTime } from "luxon";
import { PageHeader, StatusChip } from "@/components/ui";
import { requireBusiness } from "@/lib/auth";
import { fmtTime } from "@/lib/format";
import { dayRoute } from "@/lib/route";
import { CancelButton, RefundButton } from "../booking-actions";
import { smsConfigured } from "@/lib/sms";
import { doerLabel, hasTeam, inviteState } from "@/lib/team";
import { NewBooking } from "./new-booking";
import { CalendarLink } from "../calendar-link";
import { Directions } from "../directions";
import { calendarToken, feedUrls } from "@/lib/calendar-feed";
import { createAdminClient } from "@/lib/supabase/admin";
import { GetPaid } from "../get-paid";
import { isFixedPrice, suggestedAmount } from "@/lib/payment-rules";
import { JobPhotos } from "../job-photos";
import { loadJobPhotos } from "@/lib/job-photos";
import { PassOn, TellCustomer } from "./pass-on";
import { customerUpdateLink } from "@/lib/handoff-messages";

export const metadata: Metadata = { title: "Diary" };

type Row = {
  id: string;
  starts_at: string;
  ends_at: string;
  status: string;
  source: string;
  postcode: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  job_details: string | null;
  conversation_id: string | null;
  assigned_to: string | null;
  sub_name: string | null;
  customer_told?: string | null;
  handoff_status: string | null;
  deposit_status: string;
  deposit_pence: number | null;
  deposit_full: boolean | null;
  payment_status: string | null;
  amount_due_pence: number | null;
  paid_pence: number | null;
  payment_method: string | null;
  quoted_pence: number | null;
  customers: { name: string | null; phone: string | null } | null;
  services: { name: string; price_from_pence: number | null; price_to_pence: number | null; price_note: string | null } | null;
};

export default async function DiaryPage({ searchParams }: PageProps<"/app/diary">) {
  const { supabase, business, userId, isOwner } = await requireBusiness();
  const tz = business.timezone;
  const { week, cancelled, who } = await searchParams;
  const parsed = typeof week === "string" ? DateTime.fromISO(week, { zone: tz }) : null;
  const weekStart = (parsed?.isValid ? parsed : DateTime.now().setZone(tz)).startOf("week");
  const weekEnd = weekStart.plus({ days: 7 });
  const showCancelled = cancelled === "1";

  let query = supabase
    .from("bookings")
    .select("id, starts_at, ends_at, status, source, postcode, address, lat, lng, job_details, conversation_id, assigned_to, sub_name, handoff_status, customer_told, deposit_status, deposit_pence, deposit_full, payment_status, amount_due_pence, paid_pence, payment_method, quoted_pence, customers(name, phone), services(name, price_from_pence, price_to_pence, price_note)")
    .eq("business_id", business.id)
    .gte("starts_at", weekStart.toUTC().toISO()!)
    .lt("starts_at", weekEnd.toUTC().toISO()!)
    .order("starts_at");
  if (!showCancelled) query = query.neq("status", "cancelled");
  const [{ data: all }, { data: services }, { data: people }, { data: invites }, { data: waAccount }] = await Promise.all([
    query.returns<Row[]>(),
    supabase.from("services").select("id, name").eq("business_id", business.id).eq("active", true).order("sort"),
    supabase.from("business_members").select("user_id, role, display_name").eq("business_id", business.id).order("created_at"),
    // People invited who haven't joined yet (only the owner can see these).
    isOwner
      ? supabase.from("team_invites").select("email, phone, display_name, created_at, accepted_at, revoked_at").eq("business_id", business.id).is("accepted_at", null).is("revoked_at", null)
      : Promise.resolve({ data: [] as { email: string | null; phone: string | null; display_name: string | null; created_at: string; accepted_at: string | null; revoked_at: string | null }[] }),
    supabase.from("whatsapp_accounts").select("status").eq("business_id", business.id).maybeSingle<{ status: string }>(),
  ]);
  const { data: stripeAcct } = isOwner ? await supabase.from("stripe_connect_accounts").select("charges_enabled").eq("business_id", business.id).maybeSingle<{ charges_enabled: boolean }>() : { data: null };
  const stripeReady = Boolean(stripeAcct?.charges_enabled);
  const now = DateTime.now().toMillis();
  // This person's private "Add to my phone calendar" link.
  const calToken = await calendarToken(createAdminClient(), business.id, userId);
  const waConnected = waAccount?.status === "connected";
  const smsOn = smsConfigured();
  const invited = (invites ?? []).filter((i) => inviteState(i) === "ok").map((i) => i.display_name || i.email || i.phone || "Someone");
  // Everyone on the team, owner first. The owner's own jobs have no one assigned.
  const team = (people ?? []).map((p) => ({ id: p.user_id as string, name: p.role === "owner" ? business.owner_name || "Me" : (p.display_name as string | null) || "Team member", owner: p.role === "owner" }));
  const names = Object.fromEntries(team.map((t) => [t.id, t.name]));
  const hasTeamMembers = team.length > 1;
  const teamOn = hasTeam(business);
  // Whose diary: everyone (owner default), "me", or one person. Team members start on their own.
  const view = typeof who === "string" ? who : isOwner ? "all" : "me";
  const isMine = (b: Row) => (isOwner ? !b.assigned_to && !b.sub_name : b.assigned_to === userId);
  const bookings = (all ?? []).filter((b) =>
    view === "all" ? true : view === "me" ? isMine(b) : view === "subs" ? Boolean(b.sub_name) : b.assigned_to === view || (view === business.owner_id && !b.assigned_to && !b.sub_name),
  );

  const photos = await loadJobPhotos(business.id, bookings.map((b) => b.id));

  const days = Array.from({ length: 7 }, (_, i) => weekStart.plus({ days: i }));
  const keep = (extra: string) => `${showCancelled ? "&cancelled=1" : ""}${view !== (isOwner ? "all" : "me") ? `&who=${encodeURIComponent(view)}` : ""}${extra}`;
  const href = (d: DateTime) => `/app/diary?week=${d.toISODate()}${keep("")}`;
  const whoHref = (w: string) => `/app/diary?week=${weekStart.toISODate()}${showCancelled ? "&cancelled=1" : ""}&who=${encodeURIComponent(w)}`;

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
        {calToken && <CalendarLink urls={feedUrls(calToken)} />}
        <Link className="ml-auto text-muted hover:text-ink" href={`/app/diary?week=${weekStart.toISODate()}${showCancelled ? "" : "&cancelled=1"}${view !== (isOwner ? "all" : "me") ? `&who=${encodeURIComponent(view)}` : ""}`}>
          {showCancelled ? "Hide cancelled" : "Show cancelled"}
        </Link>
      </div>
      {(hasTeamMembers || bookings.some((b) => b.sub_name) || (all ?? []).some((b) => b.sub_name)) && (
        <div className="mb-4 flex flex-wrap gap-2 text-sm" aria-label="Whose diary">
          {[
            { id: "all", label: "Everyone" },
            { id: "me", label: "My jobs" },
            ...(isOwner ? team.filter((t) => !t.owner).map((t) => ({ id: t.id, label: t.name })) : []),
            ...(isOwner ? [{ id: "subs", label: "Subcontractors" }] : []),
          ].map((c) => (
            <Link key={c.id} href={whoHref(c.id)} aria-current={view === c.id ? "page" : undefined} className={view === c.id ? "btn-navy px-3 py-1.5" : "btn-secondary px-3 py-1.5"}>
              {c.label}
            </Link>
          ))}
        </div>
      )}
      <div className="space-y-4">
        {days.map((day) => {
          const list = (bookings ?? []).filter((b) => DateTime.fromISO(b.starts_at, { zone: tz }).hasSame(day, "day"));
          const isToday = day.hasSame(DateTime.now().setZone(tz), "day");
          // Driving and areas are for the owner's own round (or the team member's own).
          const route = dayRoute(list.filter((b) => b.status !== "cancelled" && isMine(b)));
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
                      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-4">
                        <p className="shrink-0 text-sm font-bold sm:w-28">{fmtTime(b.starts_at, tz)}–{fmtTime(b.ends_at, tz)}</p>
                        <div>
                          <p className="font-semibold">
                            {b.services?.name ?? "Booking"}
                            {b.source === "test" && <span className="chip ml-2 bg-gray-100 text-gray-600">Test</span>}
                          </p>
                          <p className="text-sm text-muted">
                            {b.customers?.name ?? "Customer"}{b.customers?.phone ? ` · ${b.customers.phone}` : ""}{b.postcode ? ` · ${b.postcode}` : ""}
                          </p>
                          {b.job_details && <p className="mt-1 text-sm">{b.job_details}</p>}
                          <JobPhotos photos={photos[b.id]} customer={b.customers?.name} />
                          {b.deposit_status !== "none" && (
                            <p className={`mr-2 mt-1 inline-flex chip ${b.deposit_status === "paid" ? "bg-green-50 text-green-800" : b.deposit_status === "refunded" ? "bg-gray-100 text-gray-600" : "bg-amber-50 text-amber-900"}`}>
                              {b.deposit_status === "paid"
                                ? `${b.deposit_full ? "Paid in full" : "Deposit paid"}${b.deposit_pence ? ` £${(b.deposit_pence / 100).toFixed(2)}` : ""}`
                                : b.deposit_status === "refunded"
                                  ? b.deposit_full ? "Payment refunded" : "Deposit refunded"
                                  : b.deposit_full ? "Not paid yet" : "Deposit not paid yet"}
                            </p>
                          )}
                          {doerLabel(b, names) && (
                            <p className={`mt-1 inline-flex chip ${b.handoff_status === "declined" ? "bg-red-50 text-red-700" : "bg-brand-50 text-brand-700"}`}>
                              {b.sub_name ? "Passed to " : "Doing it: "}
                              {doerLabel(b, names)}
                            </p>
                          )}
                          {isOwner && b.customer_told === "manual" && ["pending", "confirmed"].includes(b.status) && (
                            <TellCustomer
                              id={b.id}
                              href={customerUpdateLink(b.customers?.phone ?? null, b.customers?.name ?? null, b.services?.name ?? "booking", business.name, b.sub_name || names[b.assigned_to ?? ""] || "Someone from our team", b.starts_at, tz)}
                            />
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
                        {b.conversation_id && <Link className="link text-xs" href={`/app/inbox/${b.conversation_id}`}>Chat</Link>}
                        {["pending", "confirmed"].includes(b.status) && <Directions place={b} />}
                        {isOwner && ["pending", "confirmed"].includes(b.status) && (
                          <PassOn id={b.id} teamOn={teamOn} invited={invited} smsOn={smsOn} waConnected={waConnected} members={team.filter((t) => teamOn || t.owner || t.id === b.assigned_to).map((t) => ({ id: t.owner ? business.owner_id : t.id, name: t.owner ? `${t.name} (me)` : t.name }))} current={b.assigned_to ?? (b.sub_name ? null : business.owner_id)} isPassed={Boolean(b.assigned_to || b.sub_name)} />
                        )}
                        {isOwner && b.deposit_status === "paid" && <RefundButton id={b.id} full={Boolean(b.deposit_full)} />}
                        {isOwner && !(b.deposit_full && b.deposit_status === "paid") && (b.status === "completed" || (b.status === "confirmed" && Date.parse(b.starts_at) <= now)) && (
                          <GetPaid job={b} stripeReady={stripeReady} assistant={business.agent_name || "Jo"} autoSend={b.quoted_pence != null || isFixedPrice(b.services)} suggested={suggestedAmount(b.quoted_pence ?? b.services?.price_from_pence, b.deposit_status === "paid" ? b.deposit_pence : 0)} />
                        )}
                        {["pending", "confirmed"].includes(b.status) && <CancelButton id={b.id} assistant={business.agent_name || "Jo"} paid={b.deposit_status === "paid"} passedTo={b.sub_name && b.handoff_status !== "declined" ? b.sub_name : null} />}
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
