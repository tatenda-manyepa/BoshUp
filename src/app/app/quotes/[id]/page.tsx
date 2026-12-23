import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AutoRefresh } from "@/components/auto-refresh";
import { Notice } from "@/components/ui";
import { requireOwner } from "@/lib/auth";
import { fmtDayTime, fmtRelative } from "@/lib/format";
import { lineTotal, pounds, priceEntries, qtyText, quoteName, validDay, type Quote, type QuotePrice } from "@/lib/quotes/rules";
import { quoteLink, quoteShare } from "@/lib/quotes/send";
import type { Customer, Service } from "@/lib/types";
import { QuoteChip, QuotePhotos } from "../quote-card";
import { ReopenQuote, SendYourself } from "../quote-buttons";
import { quoteState } from "../state";
import { QuoteEditor } from "./editor";

export const metadata: Metadata = { title: "Quote" };

export default async function QuotePage({ params }: PageProps<"/app/quotes/[id]">) {
  const { id } = await params;
  const { supabase, business } = await requireOwner();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { data: q } = await supabase.from("quotes").select("*").eq("id", id).eq("business_id", business.id).maybeSingle<Quote>();
  if (!q) notFound();
  const [{ data: customer }, { data: services }, { data: prices }, { data: booking }] = await Promise.all([
    q.customer_id ? supabase.from("customers").select("*").eq("id", q.customer_id).maybeSingle<Customer>() : Promise.resolve({ data: null }),
    supabase.from("services").select("*").eq("business_id", business.id).eq("active", true).order("sort").returns<Service[]>(),
    supabase.from("quote_prices").select("*").eq("business_id", business.id).order("sort").returns<QuotePrice[]>(),
    supabase.from("bookings").select("starts_at, status").eq("quote_id", q.id).in("status", ["pending", "confirmed", "completed"]).limit(1).maybeSingle<{ starts_at: string; status: string }>(),
  ]);
  const an = business.agent_name || "Jo";
  const state = quoteState(q);
  const share = q.status === "sent" && q.valid_until ? quoteShare(q, business, customer) : null;

  return (
    <>
      {q.status === "drafting" && <AutoRefresh seconds={5} />}
      <Link href="/app/quotes" className="text-sm text-muted">← Quotes</Link>
      <div className="mb-5 mt-1 flex animate-rise flex-wrap items-center gap-3">
        <h1 className="h1">{q.title || "New job"}</h1>
        <QuoteChip state={state} />
        {q.is_test && <span className="chip bg-gray-100 text-gray-600">Test</span>}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="min-w-0 space-y-4">
          {q.status === "drafting" && <Notice>{an} is drafting this from your prices. It&apos;ll be ready to check in a moment.</Notice>}
          {state === "unsent" && share && (
            <div className="rounded-[22px] border border-sun-500 bg-sun-50 p-5">
              <p className="font-semibold">Approved, but {an} couldn&apos;t send it on WhatsApp</p>
              <p className="mb-4 mt-1 text-sm text-muted">Send it from your own WhatsApp. The message and link are ready.</p>
              <SendYourself id={q.id} share={share.url} text={share.text} />
            </div>
          )}
          {q.status === "draft" ? (
            <QuoteEditor
              key={q.version}
              quote={q}
              assistant={an}
              services={(services ?? []).map((s) => ({ id: s.id, name: s.name, minutes: s.duration_minutes }))}
              entries={priceEntries(services ?? [], prices ?? []).map((e) => ({ name: e.name, unit: e.unit, pence: e.pence, hint: e.hint }))}
              validDays={business.quote_valid_days ?? 30}
            />
          ) : (
            q.lines.length > 0 && (
              <section className="card">
                <ul className="divide-y divide-line text-sm">
                  {q.lines.map((l, i) => (
                    <li key={i} className="flex items-baseline justify-between gap-3 py-2.5 first:pt-0">
                      <span>{l.name} <span className="text-muted">{qtyText(l)}</span></span>
                      <span className="shrink-0 font-semibold tabular-nums">{l.unit_pence == null ? "" : pounds(lineTotal(l)!)}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 flex justify-between border-t border-line pt-3 font-display text-lg font-bold"><span>Total</span><span className="tabular-nums">{pounds(q.total_pence ?? 0)}</span></p>
                {q.note && <p className="mt-3 whitespace-pre-wrap text-sm text-muted">{q.note}</p>}
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  {["sent", "declined", "dismissed"].includes(q.status) && <ReopenQuote id={q.id} sent={q.status === "sent"} />}
                  {["sent", "accepted"].includes(q.status) && <a className="link text-sm" href={quoteLink(q)} target="_blank" rel="noopener">See what the customer sees</a>}
                </div>
              </section>
            )
          )}
        </div>

        <aside className="space-y-4">
          <div className="card text-sm">
            <h2 className="font-semibold">What they asked for</h2>
            <p className="mt-2 whitespace-pre-wrap">{q.request || "Nothing written down."}</p>
            {q.photos.length > 0 && <div className="mt-3"><QuotePhotos paths={q.photos} size="h-20 w-20" /></div>}
          </div>
          <div className="card text-sm">
            <h2 className="font-semibold">Customer</h2>
            <p className="mt-2">{customer?.name ?? "No name yet"}</p>
            {customer?.phone && <p className="text-muted">{customer.phone}</p>}
            {q.postcode && <p className="text-muted">{q.postcode}</p>}
            {q.conversation_id && !q.is_test && <Link className="link mt-2 inline-block" href={`/app/inbox/${q.conversation_id}`}>Open the chat</Link>}
          </div>
          <div className="card text-sm text-muted">
            <p>{quoteName(q)}, asked for {fmtRelative(q.created_at)}</p>
            {q.sent_at && state !== "unsent" && <p>Sent {fmtDayTime(q.sent_at, business.timezone)}</p>}
            {q.valid_until && <p>Valid until {validDay(q.valid_until, business.timezone)}</p>}
            {q.responded_at && <p>{q.status === "accepted" ? "Accepted" : "Turned down"} {fmtDayTime(q.responded_at, business.timezone)}</p>}
            {booking && <p>Booked for {fmtDayTime(booking.starts_at, business.timezone)}</p>}
          </div>
        </aside>
      </div>
    </>
  );
}
