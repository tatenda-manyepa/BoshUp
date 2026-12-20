"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { setBookingStatus } from "./actions";
import { markJobPaid, sendPaymentLink, type GetPaidResult } from "./payment-actions";

export type GetPaidJob = {
  id: string;
  status?: string | null;
  payment_status?: string | null;
  amount_due_pence?: number | null;
  paid_pence?: number | null;
  payment_method?: string | null;
};

const pounds = (p: number | null | undefined) => (p == null ? "" : (p / 100).toFixed(2).replace(/\.00$/, ""));
const METHOD: Record<string, string> = { card: "by card", cash: "in cash", bank: "by bank transfer", other: "" };

/**
 * The owner taps "Job done" and the assistant sends the customer the payment
 * link. With a fixed price and Stripe connected it goes straight away; with a
 * "from" price the owner confirms the amount first. Cash and bank transfers
 * are just recorded.
 */
export function GetPaid({
  job,
  suggested,
  stripeReady,
  assistant = "Jo",
  autoSend = false,
  compact = false,
}: {
  job: GetPaidJob;
  suggested: number | null;
  stripeReady: boolean;
  assistant?: string;
  /** A fixed price: send the link on the first tap. */
  autoSend?: boolean;
  compact?: boolean;
}) {
  const waiting = job.payment_status === "requested";
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(pounds(waiting ? job.amount_due_pence : suggested));
  const [pending, start] = useTransition();
  const [result, setResult] = useState<GetPaidResult | null>(null);
  const [copied, setCopied] = useState(false);

  const run = (fn: () => Promise<GetPaidResult>) =>
    start(async () => {
      setCopied(false);
      const r = await fn();
      setResult(r);
      if (r.ok && !r.share) setOpen(false);
    });

  if (job.payment_status === "paid") {
    return (
      <span className="chip bg-green-50 text-green-800">
        Paid £{pounds(job.paid_pence)} {METHOD[job.payment_method ?? ""] ?? ""}
      </span>
    );
  }

  const done = job.status === "completed";
  const firstTap = () => {
    setResult(null);
    if (!waiting && autoSend && stripeReady && suggested) run(() => sendPaymentLink(job.id, pounds(suggested)));
    else setOpen(true);
  };

  return (
    <div className={`flex flex-col items-end gap-2 ${compact ? "" : "w-full sm:w-auto"}`}>
      {!open && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {waiting && <span className="chip bg-amber-50 text-amber-900">Waiting for £{pounds(job.amount_due_pence)}</span>}
          <button className={waiting ? "btn-secondary px-3 py-1.5 text-xs" : "btn-primary px-3 py-1.5 text-sm"} disabled={pending} onClick={firstTap}>
            {pending ? "Sending…" : waiting ? "Mark paid or resend" : done ? "Get paid" : "Job done"}
          </button>
        </div>
      )}
      {open && (
        <div className="w-full rounded-xl border border-line bg-white p-3 text-left shadow-sm sm:w-80">
          <label className="text-sm font-medium">
            Amount to pay (£)
            <input className="input mt-1" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="e.g. 120" autoFocus />
          </label>
          <div className="mt-3 grid gap-2">
            <button className="btn-primary py-2 text-sm" disabled={pending || !stripeReady} onClick={() => run(() => sendPaymentLink(job.id, amount))}>
              {pending ? "Sending…" : waiting ? `${assistant} sends the link again` : `${assistant} sends the payment link`}
            </button>
            {!stripeReady && (
              <p className="text-xs text-muted">
                For card payment links, <Link className="link" href="/app/settings/services">connect Stripe</Link> first.
              </p>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button className="btn-secondary py-2 text-xs" disabled={pending} onClick={() => run(() => markJobPaid(job.id, amount, "cash"))}>Paid cash</button>
              <button className="btn-secondary py-2 text-xs" disabled={pending} onClick={() => run(() => markJobPaid(job.id, amount, "bank"))}>Paid by bank transfer</button>
            </div>
            {!done && !waiting && (
              <button className="text-xs font-medium text-muted hover:text-ink hover:underline" disabled={pending} onClick={() => run(async () => ({ ...(await setBookingStatus(job.id, "completed")), message: "Marked as done." }) as GetPaidResult)}>
                Just mark it done, no payment now
              </button>
            )}
            <button className="text-xs text-muted hover:underline" onClick={() => setOpen(false)}>Close</button>
          </div>
        </div>
      )}
      {result && (
        <div className="max-w-xs text-right text-xs">
          <p className={result.ok ? "text-green-800" : "text-red-700"}>{result.ok ? result.message : result.error}</p>
          {result.ok && result.share && (
            <a className="btn-secondary mt-1 inline-block px-3 py-1.5 text-xs" href={result.share} target="_blank" rel="noopener noreferrer">Open WhatsApp with the message</a>
          )}
          {result.ok && result.link && (
            <span className="mt-1 flex justify-end gap-3">
              <button
                className="link"
                onClick={async () => {
                  await navigator.clipboard?.writeText(result.link!).catch(() => undefined);
                  setCopied(true);
                }}
              >
                {copied ? "Link copied" : "Copy link"}
              </button>
              {!result.share && <button className="link" onClick={() => { setResult(null); setOpen(true); }}>Change amount or mark paid</button>}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
