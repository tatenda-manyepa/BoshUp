import type { Metadata } from "next";
import { doerLabel } from "@/lib/team";
import Link from "next/link";
import { DateTime } from "luxon";
import { Empty, Hero, Notice, StatusChip } from "@/components/ui";
import { requireBusiness } from "@/lib/auth";
import { UpgradePrompt } from "@/components/upgrade-prompt";
import { todayPrompt } from "@/lib/upgrade-prompts";
import { hasOwnerJo, hasPro } from "@/lib/plans";
import { env } from "@/lib/env";
import { AskJoButton } from "./jo-panel";
import { PushSetup } from "./push-setup";
import { fmtDayTime, fmtRelative, fmtTime, handoverTitle } from "@/lib/format";
import { ApproveButtons, DoneButtons, ResolveButton } from "./booking-actions";
import { GetPaid } from "./get-paid";
import { Directions } from "./directions";
import { JobPhotos } from "./job-photos";
import { loadJobPhotos } from "@/lib/job-photos";
import { QuoteToApprove } from "./quotes/quote-card";
import type { Quote } from "@/lib/quotes/rules";
import { isFixedPrice, suggestedAmount } from "@/lib/payment-rules";

export const metadata: Metadata = { title: "Today" };

type BookingRow = {
  id: string;
  starts_at: string;
  ends_at: string;
  status: string;
  source: string;
  postcode: string | null;
  address?: string | null;
  lat?: number | null;
  lng?: number | null;
  job_details: string | null;
  conversation_id: string | null;
  assigned_to?: string | null;
  sub_name?: string | null;
  handoff_status?: string | null;
  deposit_status?: string | null;
  deposit_pence?: number | null;
  deposit_full?: boolean | null;
  payment_status?: string | null;
  amount_due_pence?: number | null;
  paid_pence?: number | null;
  payment_method?: string | null;
  quoted_pence?: number | null;
  customers: { name: string | null; phone: string | null } | null;
  services: { name: string; price_from_pence?: number | null; price_to_pence?: number | null; price_note?: string | null } | null;
};

export default async function TodayPage({ searchParams }: PageProps<"/app">) {
  const { supabase, business, userId, isOwner } = await requireBusiness();
  const { welcome, joined } = await searchParams;
  const tz = business.timezone;
  const now = DateTime.now().setZone(tz);
  const greeting = now.hour < 12 ? "Morning" : now.hour < 18 ? "Afternoon" : "Evening";
  const dayStart = now.startOf("day");
  const dayEnd = dayStart.endOf("day");

  const select = "id, starts_at, ends_at, status, source, postcode, job_details, conversation_id, assigned_to, sub_name, handoff_status, customers(name, phone), services(name)";
  const todaySelect = "id, starts_at, ends_at, status, source, postcode, address, lat, lng, job_details, conversation_id, assigned_to, sub_name, handoff_status, deposit_status, deposit_pence, deposit_full, payment_status, amount_due_pence, paid_pence, payment_method, quoted_pence, customers(name, phone), services(name, price_from_pence, price_to_pence, price_note)";
  const [pending, today, handovers, wa, recent, quotes] = await Promise.all([
    supabase.from("bookings").select(select).eq("business_id", business.id).eq("status", "pending").order("starts_at").returns<BookingRow[]>(),
    supabase
      .from("bookings")
      .select(todaySelect)
      .eq("business_id", business.id)
      .in("status", ["confirmed", "completed", "no_show"])
      .gte("starts_at", dayStart.toUTC().toISO()!)
      .lte("starts_at", dayEnd.toUTC().toISO()!)
      .order("starts_at")
      .returns<BookingRow[]>(),
    supabase
      .from("handovers")
      .select("id, reason, summary, urgent, created_at, conversation_id")
      .eq("business_id", business.id)
      .is("resolved_at", null)
      .order("created_at", { ascending: false }),
    supabase.from("whatsapp_accounts").select("display_phone, status").eq("business_id", business.id).maybeSingle(),
    supabase
      .from("conversations")
      .select("id, channel, status, last_message_at, customers(name, phone)")
      .eq("business_id", business.id)
      .neq("channel", "test")
      .order("last_message_at", { ascending: false })
      .limit(5)
      .returns<{ id: string; channel: string; status: string; last_message_at: string; customers: { name: string | null; phone: string | null } | null }[]>(),
    // Quotes waiting for the owner's yes (team members can't see prices, so they get none).
    supabase.from("quotes").select("*, customers(name)").eq("business_id", business.id).eq("status", "draft").order("created_at").returns<(Quote & { customers: { name: string | null } | null })[]>(),
  ]);
  // The team: names for "who's doing it", and a team member's own name for the greeting.
  const { data: people } = await supabase.from("business_members").select("user_id, role, display_name").eq("business_id", business.id);
  const names: Record<string, string> = Object.fromEntries((people ?? []).map((p) => [p.user_id, p.role === "owner" ? business.owner_name || "You" : p.display_name || "Team member"]));
  const myName = isOwner ? business.owner_name : (people ?? []).find((p) => p.user_id === userId)?.display_name ?? null;
  // A team member's Today shows only the jobs passed to them.
  const todayJobs = (today.data ?? []).filter((b) => isOwner || b.assigned_to === userId);

  const photos = await loadJobPhotos(business.id, [...(pending.data ?? []), ...todayJobs].map((b) => b.id));

  const { data: stripeAcct } = isOwner ? await supabase.from("stripe_connect_accounts").select("charges_enabled").eq("business_id", business.id).maybeSingle<{ charges_enabled: boolean }>() : { data: null };
  const stripeReady = Boolean(stripeAcct?.charges_enabled);
  const connected = wa.data?.status === "connected";
  const jo = hasOwnerJo(business);
  const aName = business.agent_name || "Jo";
  const needsYou = (pending.data?.length ?? 0) + (handovers.data?.length ?? 0) + (quotes.data?.length ?? 0);

  return (
    <>
      <Hero
        eyebrow={`${now.toFormat("h:mma").toLowerCase()} · ${now.toFormat("cccc")}`}
        title={
          <>
            {greeting}, <span className="text-sun-500">{myName ?? "there"}.</span>
          </>
        }
      >
        <p>
          {needsYou
            ? `${needsYou} thing${needsYou === 1 ? "" : "s"} need${needsYou === 1 ? "s" : ""} you. Everything else, ${aName}'s on it.`
            : `Nothing needs you right now. You do the work, ${aName}'s on it.`}
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          {needsYou > 0 && (
            <a href="#needs-you" className="btn-primary">
              See what needs you <span aria-hidden="true">→</span>
            </a>
          )}
          <Link href="/app/diary" className="btn border border-white/20 bg-white/10 text-white backdrop-blur hover:-translate-y-0.5 hover:bg-white/20">
            Open diary
          </Link>
        </div>
      </Hero>
      {joined && (
        <div className="mb-6">
          <Notice tone="success">You&apos;re on the team at {business.name}. Jobs passed to you show here and in the Diary. Turn on alerts so you hear about new ones.</Notice>
        </div>
      )}

      {env.vapidPublicKey() && <PushSetup publicKey={env.vapidPublicKey()} compact checklist={hasPro(business)} />}

      {isOwner && (welcome || !connected) && (
        <section className="card mb-6">
          <h2 className="h2">Get {aName} answering your customers</h2>
          <ol className="mt-3 space-y-3 text-sm">
            <li className="flex items-start gap-3">
              <span className="chip bg-emerald-100 text-emerald-800">Done</span>
              <span>Business, services and hours set up</span>
            </li>
            <li className="flex items-start gap-3">
              <span className="chip bg-sun-500 text-ink">2</span>
              <span>
                <Link className="link" href="/app/try">Practise with {aName}</Link>: you play the customer to see how {aName} books. It&apos;s a private test chat and test bookings don&apos;t count.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className={`chip ${connected ? "bg-emerald-100 text-emerald-800" : "bg-sun-500 text-ink"}`}>{connected ? "Done" : "3"}</span>
              <span>
                {connected ? (
                  <>WhatsApp connected ({wa.data?.display_phone})</>
                ) : (
                  <>
                    <Link className="link" href="/app/settings/whatsapp">Connect your WhatsApp number</Link> so {aName} can reply to your real customers.
                  </>
                )}
              </span>
            </li>
          </ol>
        </section>
      )}

      {needsYou > 0 && (
        <section id="needs-you" className="mb-6 scroll-mt-6">
          <h2 className="h2 mb-3">Needs you</h2>
          <div className="space-y-3">
            {handovers.data?.map((h) => (
              <div key={h.id} className={`card flex flex-wrap items-start justify-between gap-3 ${h.urgent ? "border-red-300" : ""}`}>
                <div>
                  <p className="font-semibold">{h.urgent ? "Urgent: " : ""}{handoverTitle(h.reason)}</p>
                  <p className="text-sm text-muted">{h.summary}</p>
                  <p className="mt-1 text-xs text-muted">{fmtRelative(h.created_at)}</p>
                </div>
                <div className="flex gap-2">
                  {h.conversation_id && <Link className="btn-primary px-3 py-1.5" href={`/app/inbox/${h.conversation_id}`}>Open chat</Link>}
                  <ResolveButton id={h.id} />
                </div>
              </div>
            ))}
            {quotes.data?.map((q) => <QuoteToApprove key={q.id} quote={q} customer={q.customers?.name ?? null} />)}
            {pending.data?.map((b) => (
              <div key={b.id} className="card flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">
                    {b.services?.name ?? "Booking"} · {fmtDayTime(b.starts_at, tz)}
                    {b.source === "test" && <span className="chip ml-2 bg-gray-100 text-gray-600">Test</span>}
                  </p>
                  <p className="text-sm text-muted">
                    {b.customers?.name ?? "Customer"}{b.postcode ? ` · ${b.postcode}` : ""}
                  </p>
                  {b.job_details && <p className="mt-1 text-sm">{b.job_details}</p>}
                  <JobPhotos photos={photos[b.id]} customer={b.customers?.name} />
                </div>
                <ApproveButtons id={b.id} />
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <section>
          <h2 className="h2 mb-3">Today&apos;s jobs</h2>
          {todayJobs.length ? (
            <div className="space-y-2">
              {todayJobs.map((b) => (
                <div key={b.id} className="card flex flex-wrap items-center justify-between gap-3 py-4">
                  <div className="flex items-center gap-4">
                    <p className="w-[4.5rem] shrink-0 rounded-lg bg-brand-700 px-2 py-1 text-center font-display text-sm font-bold text-sun-500">{fmtTime(b.starts_at, tz)}</p>
                    <div>
                      <p className="font-semibold">{b.services?.name ?? "Booking"}</p>
                      <p className="text-sm text-muted">{b.customers?.name ?? "Customer"}{b.postcode ? ` · ${b.postcode}` : ""}</p>
                      <JobPhotos photos={photos[b.id]} customer={b.customers?.name} />
                      {isOwner && doerLabel({ assigned_to: b.assigned_to ?? null, sub_name: b.sub_name ?? null, handoff_status: b.handoff_status }, names) && (
                        <p className="mt-1 inline-flex chip bg-brand-50 text-brand-700">
                          {b.sub_name ? "Passed to " : "Doing it: "}
                          {doerLabel({ assigned_to: b.assigned_to ?? null, sub_name: b.sub_name ?? null, handoff_status: b.handoff_status }, names)}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {jo && b.status === "confirmed" && (
                      <AskJoButton
                        ask={`Prep me for my ${fmtTime(b.starts_at, tz)} job today: ${b.services?.name ?? "booking"}${b.postcode ? ` in ${b.postcode}` : ""}.`}
                        className="btn-secondary px-3 py-1.5 text-sm"
                      >
                        Prep with {aName}
                      </AskJoButton>
                    )}
                    {b.status === "confirmed" && <Directions place={b} />}
                    {b.status === "confirmed" ? <DoneButtons id={b.id} noShowOnly={isOwner && !(b.deposit_full && b.deposit_status === "paid")} /> : <StatusChip status={b.status} />}
                    {isOwner && b.status !== "no_show" && (b.deposit_full && b.deposit_status === "paid" ? (
                      <span className="chip bg-green-50 text-green-800">Paid in full</span>
                    ) : (
                      <GetPaid
                        job={b}
                        stripeReady={stripeReady}
                        assistant={aName}
                        autoSend={b.quoted_pence != null || isFixedPrice(b.services)}
                        suggested={suggestedAmount(b.quoted_pence ?? b.services?.price_from_pence, b.deposit_status === "paid" ? b.deposit_pence : 0)}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <Empty title="No jobs today">
              New bookings appear here and in your diary.
              {isOwner && <> Got a gap? See <Link className="link" href="/app/find-work">where to find work</Link>.</>}
            </Empty>
          )}
          {isOwner && <UpgradePrompt prompt={todayPrompt(business.plan, todayJobs)} />}
        </section>

        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="h2">Latest chats</h2>
            <Link href="/app/inbox" className="link text-sm">All chats</Link>
          </div>
          {recent.data?.length ? (
            <div className="card divide-y divide-line p-0">
              {recent.data.map((c) => (
                <Link key={c.id} href={`/app/inbox/${c.id}`} className="flex items-center justify-between px-5 py-3 transition duration-200 hover:bg-sun-50/60">
                  <span className="font-medium">{c.customers?.name ?? c.customers?.phone ?? "Customer"}</span>
                  <span className="flex items-center gap-2 text-xs text-muted">
                    <StatusChip status={c.status} /> {fmtRelative(c.last_message_at)}
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <Empty title="No chats yet">{connected ? `When customers message your WhatsApp, ${aName} replies and the chat shows here.` : "Connect WhatsApp to start."}</Empty>
          )}
        </section>
      </div>

      {isOwner && !connected && (
        <div className="mt-6">
          <Notice>{aName} can&apos;t reply to real customers until your WhatsApp number is connected.</Notice>
        </div>
      )}
    </>
  );
}
