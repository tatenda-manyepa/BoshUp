import type { Metadata } from "next";
import Link from "next/link";
import { DateTime } from "luxon";
import { Empty, PageHeader } from "@/components/ui";
import { requireBusiness } from "@/lib/auth";
import { fmtDay } from "@/lib/format";
import { moneySummary, poundsText, type MoneyBooking, type Total } from "@/lib/money";
import { hasOwnerJo, planName } from "@/lib/plans";
import { formatPence } from "@/lib/templates";

export const metadata: Metadata = { title: "Money" };

type Row = MoneyBooking & { id: string; customers: { name: string | null } | null };

function Stat({ label, total, note, i }: { label: string; total: Total; note: string; i: number }) {
  return (
    <div className="card animate-rise" style={{ animationDelay: `${i * 60}ms` }}>
      <p className="text-sm font-medium text-muted">{label}</p>
      <p className="mt-1 font-display text-3xl font-extrabold tracking-[-0.04em] text-ink">{poundsText(total)}</p>
      <p className="mt-1 text-xs text-muted">
        {total.jobs} job{total.jobs === 1 ? "" : "s"} {note}
      </p>
    </div>
  );
}

export default async function MoneyPage() {
  const { supabase, business } = await requireBusiness();
  const tz = business.timezone;
  const since = DateTime.now().minus({ days: 62 }).toUTC().toISO()!;
  const { data } = await supabase
    .from("bookings")
    .select("id, starts_at, status, source, customers(name), services(name, price_from_pence, trade)")
    .eq("business_id", business.id)
    .gte("starts_at", since)
    .in("status", ["completed", "confirmed", "pending"])
    .order("starts_at", { ascending: false })
    .limit(1000)
    .returns<Row[]>();
  const rows = data ?? [];
  const s = moneySummary(rows, tz);
  const recent = rows.filter((b) => b.status === "completed" && b.source !== "test").slice(0, 8);
  const multiTrade = /&|,/.test(business.trade ?? "") || new Set(rows.map((r) => r.services?.trade).filter(Boolean)).size > 1;
  const anyUnpriced = [s.thisWeek, s.thisMonth, s.lastMonth, s.bookedAhead].some((t) => t.unpriced > 0);

  return (
    <>
      <PageHeader title="Money" subtitle="What your jobs are worth, from the prices in your services." />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat i={0} label="This week" total={s.thisWeek} note="done" />
        <Stat i={1} label="This month" total={s.thisMonth} note="done" />
        <Stat i={2} label="Last month" total={s.lastMonth} note="done" />
        <Stat i={3} label="Booked ahead" total={s.bookedAhead} note="in the diary" />
      </div>
      {anyUnpriced && (
        <p className="mt-3 text-xs text-muted">
          A + means some jobs have no price set. <Link className="link" href="/app/settings/services">Add prices to your services</Link> for fuller totals.
        </p>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section>
          <h2 className="h2 mb-3">Recent jobs done</h2>
          {recent.length ? (
            <div className="card divide-y divide-line p-0">
              {recent.map((b) => (
                <div key={b.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                  <span>
                    <span className="font-semibold">{b.services?.name ?? "Job"}</span>
                    <span className="block text-muted">{b.customers?.name ?? "Customer"} · {fmtDay(b.starts_at, tz)}</span>
                  </span>
                  <span className="font-display font-bold">{b.services?.price_from_pence != null ? formatPence(b.services.price_from_pence) : "No price"}</span>
                </div>
              ))}
            </div>
          ) : (
            <Empty title="No finished jobs yet">Mark jobs as done on Today and they add up here.</Empty>
          )}
        </section>

        <section className="space-y-6">
          {multiTrade && (
            <div>
              <h2 className="h2 mb-3">Last 60 days by trade</h2>
              {hasOwnerJo(business) ? (
                s.byTrade.length ? (
                  <div className="card space-y-3">
                    {s.byTrade.map((t, i) => {
                      const max = s.byTrade[0].pence || 1;
                      return (
                        <div key={t.name} className="text-sm">
                          <div className="flex justify-between">
                            <span className="font-medium">
                              {t.name}
                              {i === 0 && s.byTrade.length > 1 && <span className="chip ml-2 bg-sun-50 text-amber-900">Earns most</span>}
                            </span>
                            <span className="text-muted">{poundsText(t)} · {t.jobs} job{t.jobs === 1 ? "" : "s"} · {t.jobs ? poundsText({ pence: Math.round(t.pence / Math.max(1, t.jobs - t.unpriced)), jobs: 1, unpriced: 0 }) : "£0"} a job</span>
                          </div>
                          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-canvas">
                            <div className="h-full rounded-full bg-brand-700 transition-[width] duration-700" style={{ width: `${Math.max(4, (t.pence / max) * 100)}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <Empty title="Nothing finished yet">Mark jobs as done and each trade&apos;s takings show here.</Empty>
                )
              ) : (
                <div className="card text-sm text-muted">
                  See which of your trades earns most with Pro. <Link className="link" href="/app/settings/billing">See plans</Link>
                </div>
              )}
            </div>
          )}
          {s.topServices.length > 0 && (
            <div>
              <h2 className="h2 mb-3">This month by service</h2>
              <div className="card space-y-3">
                {s.topServices.slice(0, 5).map((t) => {
                  const max = s.topServices[0].pence || 1;
                  return (
                    <div key={t.name} className="text-sm">
                      <div className="flex justify-between">
                        <span className="font-medium">{t.name}</span>
                        <span className="text-muted">{poundsText(t)} · {t.jobs} job{t.jobs === 1 ? "" : "s"}</span>
                      </div>
                      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-canvas">
                        <div className="h-full rounded-full bg-sun-500 transition-[width] duration-700" style={{ width: `${Math.max(4, (t.pence / max) * 100)}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          <div className="card flex items-center justify-between gap-3">
            <div>
              <p className="text-sm text-muted">Your BoshUp! plan</p>
              <p className="font-display text-lg font-bold">{planName(business.plan)}</p>
            </div>
            <Link href="/app/settings/billing" className="btn-secondary px-3 py-1.5">Plan & billing</Link>
          </div>
        </section>
      </div>
    </>
  );
}
