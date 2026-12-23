import type { Metadata } from "next";
import Link from "next/link";
import { DateTime } from "luxon";
import { Empty, PageHeader } from "@/components/ui";
import { requireOwner } from "@/lib/auth";
import { fmtDay } from "@/lib/format";
import { moneySummary, poundsText, type MoneyBooking, type Total } from "@/lib/money";
import { UpgradePrompt } from "@/components/upgrade-prompt";
import { moneyPrompt } from "@/lib/upgrade-prompts";
import { access, hasAdvisors, hasOwnerJo, planName } from "@/lib/plans";
import { loadInsights } from "@/lib/advisors/run";
import { advisorStats, opening } from "@/lib/advisors/insights";
import { taxYearOf, taxYearRange } from "@/lib/advisors/export";
import { PennySettings } from "./penny-settings";
import { createAdminClient } from "@/lib/supabase/admin";
import { BriefingPicture } from "./briefing";
import { AdvisorCard } from "./advisors";
import { formatPence } from "@/lib/templates";
import { owedPence, poundsExact, receivedBetween, type PaidJob } from "@/lib/payment-rules";
import { GetPaid } from "../get-paid";
import { env } from "@/lib/env";
import { stripeFigures, type StripeFigures } from "@/lib/stripe-figures";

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
  const { supabase, business } = await requireOwner();
  const tz = business.timezone;
  const since = DateTime.now().minus({ days: 62 }).toUTC().toISO()!;
  const { data } = await supabase
    .from("bookings")
    .select("id, starts_at, status, source, quoted_pence, customers(name), services(name, price_from_pence, trade)")
    .eq("business_id", business.id)
    .gte("starts_at", since)
    .in("status", ["completed", "confirmed", "pending"])
    .order("starts_at", { ascending: false })
    .limit(1000)
    .returns<Row[]>();
  const rows = data ?? [];
  const s = moneySummary(rows, tz);

  // Money actually in, and what's still owed (from "Job done, get paid").
  type PayRow = PaidJob & { id: string; starts_at: string; payment_status: string; payment_method: string | null; customers: { name: string | null } | null; services: { name: string } | null };
  const paySelect = "id, starts_at, deposit_status, deposit_pence, deposit_paid_at, payment_status, amount_due_pence, paid_pence, paid_at, payment_method, customers(name), services(name)";
  const [{ data: paidRows }, { data: owedRows }, { data: stripeAcct }] = await Promise.all([
    supabase.from("bookings").select(paySelect).eq("business_id", business.id).neq("source", "test").or(`paid_at.gte."${since}",deposit_paid_at.gte."${since}"`).limit(2000).returns<PayRow[]>(),
    supabase.from("bookings").select(paySelect).eq("business_id", business.id).eq("payment_status", "requested").order("payment_requested_at").limit(100).returns<PayRow[]>(),
    supabase.from("stripe_connect_accounts").select("account_id, charges_enabled").eq("business_id", business.id).maybeSingle<{ account_id: string; charges_enabled: boolean }>(),
  ]);
  const monthStart = DateTime.now().setZone(tz).startOf("month");
  const inThisMonth = receivedBetween(paidRows ?? [], monthStart.toJSDate(), monthStart.plus({ months: 1 }).toJSDate());
  const inLastMonth = receivedBetween(paidRows ?? [], monthStart.minus({ months: 1 }).toJSDate(), monthStart.toJSDate());
  const owed = (owedRows ?? []).filter((b) => owedPence(b) > 0);
  const owedTotal = owed.reduce((sum, b) => sum + owedPence(b), 0);
  // Straight from the trader's own Stripe account (read only). Hidden if Stripe can't be reached.
  const fromStripe: StripeFigures | null =
    stripeAcct?.account_id && stripeAcct.charges_enabled && env.stripeConfigured()
      ? await stripeFigures(stripeAcct.account_id, monthStart.toJSDate()).catch((err) => {
          console.error("Stripe figures failed", err);
          return null;
        })
      : null;
  // The Books (Penny) and The Gaffer (Frank), on Growth: figures worked out in code from the business's own data.
  const advisors = hasAdvisors(business)
    ? await loadInsights(createAdminClient(), business).catch((err) => {
        console.error("Advisor insights failed", err);
        return null;
      })
    : null;
  const recent = rows.filter((b) => b.status === "completed" && b.source !== "test").slice(0, 8);
  const multiTrade = /&|,/.test(business.trade ?? "") || new Set(rows.map((r) => r.services?.trade).filter(Boolean)).size > 1;
  const anyUnpriced = [s.thisWeek, s.thisMonth, s.lastMonth, s.bookedAhead].some((t) => t.unpriced > 0);

  return (
    <>
      <PageHeader title="Money" subtitle="What you've been paid, what's owed, and what your jobs are worth." />

      <section>
        <h2 className="h2 mb-3">Money in</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="card">
            <p className="text-sm font-medium text-muted">Paid this month</p>
            <p className="mt-1 font-display text-3xl font-extrabold tracking-[-0.04em] text-ink">{poundsExact(inThisMonth.pence)}</p>
            <p className="mt-1 text-xs text-muted">{inThisMonth.payments} payment{inThisMonth.payments === 1 ? "" : "s"}, deposits included</p>
          </div>
          <div className="card">
            <p className="text-sm font-medium text-muted">Paid last month</p>
            <p className="mt-1 font-display text-3xl font-extrabold tracking-[-0.04em] text-ink">{poundsExact(inLastMonth.pence)}</p>
            <p className="mt-1 text-xs text-muted">{inLastMonth.payments} payment{inLastMonth.payments === 1 ? "" : "s"}</p>
          </div>
          <div className={`card ${owedTotal ? "border-amber-200 bg-amber-50/40" : ""}`}>
            <p className="text-sm font-medium text-muted">Still owed</p>
            <p className="mt-1 font-display text-3xl font-extrabold tracking-[-0.04em] text-ink">{poundsExact(owedTotal)}</p>
            <p className="mt-1 text-xs text-muted">{owed.length} job{owed.length === 1 ? "" : "s"} waiting to be paid</p>
          </div>
        </div>
        {owed.length > 0 && (
          <div className="card mt-4 divide-y divide-line p-0">
            {owed.map((b) => (
              <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                <span>
                  <span className="font-semibold">{b.customers?.name ?? "Customer"}</span>
                  <span className="block text-muted">{b.services?.name ?? "Job"} · {fmtDay(b.starts_at, tz)}</span>
                </span>
                <GetPaid compact job={{ ...b, status: "completed" }} assistant={business.agent_name || "Jo"} stripeReady={Boolean(stripeAcct?.charges_enabled)} suggested={b.amount_due_pence ?? null} />
              </div>
            ))}
          </div>
        )}
        <UpgradePrompt prompt={moneyPrompt(business.plan, owed.length)} />
        <p className="mt-2 text-xs text-muted">Card payments land in your own Stripe account. Tap <strong>Job done</strong> on Today or in the Diary and your assistant sends the customer a payment link.</p>
      </section>

      {fromStripe && (
        <section className="mt-8">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
            <h2 className="h2">Your Stripe account</h2>
            <a className="link text-sm" href="https://dashboard.stripe.com/" target="_blank" rel="noopener noreferrer">Open Stripe</a>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="card">
              <p className="text-sm font-medium text-muted">Ready to pay out</p>
              <p className="mt-1 font-display text-2xl font-extrabold tracking-[-0.03em]">{poundsExact(fromStripe.available)}</p>
              <p className="mt-1 text-xs text-muted">{poundsExact(fromStripe.pending)} still on its way from card payments</p>
            </div>
            <div className="card">
              <p className="text-sm font-medium text-muted">Next payout to your bank</p>
              {fromStripe.nextPayout ? (
                <>
                  <p className="mt-1 font-display text-2xl font-extrabold tracking-[-0.03em]">{poundsExact(fromStripe.nextPayout.amount)}</p>
                  <p className="mt-1 text-xs text-muted">Arrives {fmtDay(fromStripe.nextPayout.arrives, tz)}</p>
                </>
              ) : (
                <p className="mt-2 text-sm text-muted">None scheduled yet</p>
              )}
            </div>
            <div className="card">
              <p className="text-sm font-medium text-muted">Card payments this month</p>
              <p className="mt-1 font-display text-2xl font-extrabold tracking-[-0.03em]">{poundsExact(fromStripe.month.gross)}</p>
              <p className="mt-1 text-xs text-muted">{fromStripe.month.payments} payment{fromStripe.month.payments === 1 ? "" : "s"}{fromStripe.month.refunds ? `, ${poundsExact(fromStripe.month.refunds)} refunded` : ""}</p>
            </div>
            <div className="card">
              <p className="text-sm font-medium text-muted">Stripe fees this month</p>
              <p className="mt-1 font-display text-2xl font-extrabold tracking-[-0.03em]">{poundsExact(fromStripe.month.fees)}</p>
              <p className="mt-1 text-xs text-muted">Paid to Stripe. BoshUp! takes nothing.</p>
            </div>
          </div>
          {fromStripe.recent.length > 0 && (
            <div className="card mt-4 divide-y divide-line p-0">
              {fromStripe.recent.map((t) => (
                <div key={t.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                  <span className="min-w-0">
                    <span className="font-semibold">{t.kind === "payment" ? "Card payment" : t.kind === "refund" ? "Refund" : t.kind === "payout" ? "Payout to your bank" : "Stripe"}</span>
                    <span className="block truncate text-muted">{fmtDay(t.at, tz)}{t.description ? ` · ${t.description}` : ""}</span>
                  </span>
                  <span className={`whitespace-nowrap font-display font-bold ${t.amount < 0 ? "text-muted" : ""}`}>
                    {t.amount < 0 ? "−" : ""}
                    {poundsExact(Math.abs(t.amount))}
                    {t.fee > 0 && <span className="block text-right text-xs font-normal text-muted">fee {poundsExact(t.fee)}</span>}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <h2 className="h2 mb-3 mt-8">What your jobs are worth</h2>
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
                  <span className="font-display font-bold">{(b.quoted_pence ?? b.services?.price_from_pence) != null ? formatPence(b.quoted_pence ?? b.services?.price_from_pence) : "No price"}</span>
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

      {advisors ? (
        <section className="mt-8">
          <h2 className="h2 mb-1 flex flex-wrap items-center gap-2">
            Your advisors <span className="chip bg-brand-700 text-sun-500">Growth plan</span>
          </h2>
          <p className="mb-3 text-sm text-muted">
            The Books (Penny) watches your money and The Gaffer (Frank) helps you grow. They only suggest: nothing happens until you tap.
            {access(business).state === "trial" && <> You&apos;re trying them free; after your trial they come with Growth (£99 a month).</>}
          </p>
          <div className="grid gap-4 lg:grid-cols-2">
            {(["penny", "gaffer"] as const).map((a) => (
              <AdvisorCard
                key={a}
                advisor={a}
                note={advisors.notes[a] ?? null}
                opening={opening(a, advisors.figures, business.owner_name)}
                picture={<BriefingPicture advisor={a} figures={advisors.figures} />}
                suggestions={advisors.suggestions.filter((x) => x.advisor === a)}
                stats={advisorStats(a, advisors.figures)}
              >
                {a === "penny" && <PennySettings business={business} taxYears={[0, 1].map((back) => taxYearOf(new Date(), tz) - back).map((year) => ({ year, label: taxYearRange(year).label }))} />}
              </AdvisorCard>
            ))}
          </div>
          {/* Said once for both, so their own words read like a person's. Please keep it: owners must be able to tell they're AI. */}
          <p className="mt-3 text-xs text-muted">Penny and Frank are AI advisors. They only use your own BoshUp! figures. General information, not financial or tax advice.</p>
        </section>
      ) : (
        <section className="mt-8">
          <div className="card flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="flex flex-wrap items-center gap-2 font-display text-lg font-bold">
                Meet The Books and The Gaffer <span className="chip bg-brand-700 text-sun-500">Growth plan</span>
              </p>
              <p className="text-sm text-muted">
                Penny (money) and Frank (growth) are your AI advisors: cash flow, profit per job, tax-pot and VAT reminders, quiet days, customers due again and when to raise your prices, plus a Monday report. Only on Growth (£99 a month); you&apos;re on {planName(business.plan)}.
              </p>
            </div>
            <Link href="/app/settings/billing" className="btn-secondary px-3 py-1.5">See Growth</Link>
          </div>
        </section>
      )}
    </>
  );
}
