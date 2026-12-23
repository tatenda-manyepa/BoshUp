import type { Metadata } from "next";
import Link from "next/link";
import { Empty, Notice, PageHeader } from "@/components/ui";
import { requireOwner } from "@/lib/auth";
import { fmtRelative } from "@/lib/format";
import { hasQuotes, pounds, quoteName, type Quote } from "@/lib/quotes/rules";
import { InboxTabs } from "../inbox/tabs";
import { QuoteChip } from "./quote-card";
import { quoteState } from "./state";

export const metadata: Metadata = { title: "Quotes" };

type Row = Quote & { customers: { name: string | null; phone: string | null } | null };

export default async function QuotesPage() {
  const { supabase, business } = await requireOwner();
  const { data } = await supabase
    .from("quotes")
    .select("*, customers(name, phone)")
    .eq("business_id", business.id)
    .order("created_at", { ascending: false })
    .limit(100)
    .returns<Row[]>();
  const quotes = data ?? [];
  const an = business.agent_name || "Jo";
  const waiting = (q: Row) => q.status === "draft" || quoteState(q) === "unsent";
  const sorted = [...quotes.filter(waiting), ...quotes.filter((q) => !waiting(q))];

  return (
    <>
      <PageHeader
        eyebrow="Inbox"
        title="Quotes"
        subtitle={`Customers send photos, ${an} drafts the quote from your prices, and you approve it before it goes.`}
        action={<Link className="btn-secondary" href="/app/settings/quotes">Prices and settings</Link>}
      />
      <InboxTabs active="quotes" />
      {!hasQuotes(business) && (
        <div className="mb-4"><Notice>Quotes come with Pro and Growth. <Link className="link" href="/app/settings/billing">See plans</Link></Notice></div>
      )}
      {sorted.length ? (
        <div className="card divide-y divide-line p-0">
          {sorted.map((q) => (
            <Link key={q.id} href={`/app/quotes/${q.id}`} className="flex items-center justify-between gap-3 px-5 py-3.5 transition duration-200 hover:bg-sun-50/60">
              <span className="min-w-0">
                <span className="block truncate font-semibold">{q.title || "New job"}</span>
                <span className="block truncate text-sm text-muted">
                  {quoteName(q)} · {q.customers?.name ?? q.customers?.phone ?? "Customer"} · {fmtRelative(q.sent_at ?? q.created_at)}
                </span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
                <span className="font-semibold tabular-nums">{q.total_pence != null ? pounds(q.total_pence) : ""}</span>
                <span className="flex gap-1">
                  {q.is_test && <span className="chip bg-gray-100 text-gray-600">Test</span>}
                  <QuoteChip state={quoteState(q)} />
                </span>
              </span>
            </Link>
          ))}
        </div>
      ) : (
        <Empty title="No quotes yet">
          When a customer asks for a price on WhatsApp, the draft appears here for you to check. <Link className="link" href="/app/try">Try it as a customer</Link>
        </Empty>
      )}
    </>
  );
}
