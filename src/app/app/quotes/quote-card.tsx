import Link from "next/link";
import { fmtRelative } from "@/lib/format";
import { lineTotal, notReady, pounds, qtyText, type Quote } from "@/lib/quotes/rules";
import { ApproveQuote, DismissQuote } from "./quote-buttons";

const CHIPS: Record<string, [string, string]> = {
  drafting: ["Being drafted", "bg-brand-50 text-brand-700"],
  draft: ["Needs you", "bg-sun-50 text-amber-900 ring-1 ring-sun-500/50"],
  sent: ["With the customer", "bg-wa/15 text-emerald-800"],
  unsent: ["Not sent yet", "bg-amber-50 text-amber-900 ring-1 ring-amber-200"],
  expired: ["Ran out", "bg-gray-100 text-gray-600"],
  accepted: ["Accepted", "bg-emerald-100 text-emerald-800"],
  declined: ["Turned down", "bg-gray-100 text-gray-600"],
  dismissed: ["Not quoted", "bg-gray-100 text-gray-600"],
  replaced: ["Replaced", "bg-gray-100 text-gray-600"],
};

export function QuoteChip({ state }: { state: string }) {
  const [label, style] = CHIPS[state] ?? [state, "bg-gray-100 text-gray-600"];
  return <span className={`chip shrink-0 ${style}`}>{label}</span>;
}

export function QuotePhotos({ paths, size = "h-16 w-16" }: { paths: string[]; size?: string }) {
  if (!paths.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {paths.map((p) => (
        <a key={p} href={`/api/media?path=${encodeURIComponent(p)}`} target="_blank" rel="noopener" className={`block overflow-hidden rounded-xl border border-line ${size}`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- private, signed storage link */}
          <img src={`/api/media?path=${encodeURIComponent(p)}`} alt="Photo from the customer" loading="lazy" className="h-full w-full object-cover transition duration-500 hover:scale-105" />
        </a>
      ))}
    </div>
  );
}

/** A drafted quote under "Needs you": everything the customer would see, and what to check first. */
export function QuoteToApprove({ quote: q, customer }: { quote: Quote; customer: string | null }) {
  const problem = notReady(q.lines);
  return (
    <div className="card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">
            Quote to check: {q.title || "New job"}
            {q.is_test && <span className="chip ml-2 bg-gray-100 text-gray-600">Test</span>}
          </p>
          <p className="text-sm text-muted">
            {customer || "Customer"}{q.postcode ? ` · ${q.postcode}` : ""} · {fmtRelative(q.drafted_at ?? q.created_at)}
          </p>
        </div>
        <QuotePhotos paths={q.photos.slice(0, 3)} size="h-14 w-14" />
      </div>
      {q.lines.length > 0 && (
        <ul className="mt-3 divide-y divide-line border-y border-line text-sm">
          {q.lines.map((l, i) => {
            const total = lineTotal(l);
            return (
              <li key={i} className="flex items-baseline justify-between gap-3 py-2">
                <span className="min-w-0">
                  {l.name} <span className="text-muted">{qtyText(l)}</span>
                  {l.estimated && l.unit_pence != null && <span className="chip ml-2 bg-sun-50 text-amber-900">Check quantity</span>}
                </span>
                <span className={`shrink-0 font-semibold tabular-nums ${total == null ? "text-amber-900" : ""}`}>{total == null ? "Needs a price" : pounds(total)}</span>
              </li>
            );
          })}
        </ul>
      )}
      {q.checks.length > 0 && (
        <div className="mt-3 text-sm">
          <p className="font-semibold">Check before sending</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted">{q.checks.map((c, i) => <li key={i}>{c}</li>)}</ul>
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {problem ? (
          <Link className="btn-primary px-4 py-2" href={`/app/quotes/${q.id}`}>{q.lines.length ? "Add the missing price" : "Price this job"}</Link>
        ) : (
          <>
            <ApproveQuote id={q.id} version={q.version} total={pounds(q.total_pence ?? 0)} />
            <Link className="btn-secondary px-4 py-2" href={`/app/quotes/${q.id}`}>Edit</Link>
          </>
        )}
        {q.conversation_id && !q.is_test && <Link className="link text-sm" href={`/app/inbox/${q.conversation_id}`}>Chat</Link>}
        <DismissQuote id={q.id} />
      </div>
    </div>
  );
}
