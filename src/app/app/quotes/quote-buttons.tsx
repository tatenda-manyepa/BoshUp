"use client";
import { unstable_rethrow, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { approveQuote, dismissQuote, markQuoteSent, reopenQuote, type QuoteResult } from "./actions";

export function useQuoteAction() {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<QuoteResult | null>(null);
  const run = (fn: () => Promise<QuoteResult>, then?: (r: QuoteResult) => void) =>
    start(async () => {
      try {
        const r = await fn();
        setResult(r);
        then?.(r);
      } catch (err) {
        unstable_rethrow(err);
        setResult({ ok: false, error: "That didn't go through. Check your signal and try again." });
      }
    });
  return { pending, result, run };
}

/** One tap: the quote goes to the customer exactly as shown. */
export function ApproveQuote({ id, version, total }: { id: string; version: number; total: string }) {
  const router = useRouter();
  const { pending, result, run } = useQuoteAction();
  return (
    <span className="flex flex-col gap-1">
      <button
        className="btn-primary px-4 py-2"
        disabled={pending}
        onClick={() => run(() => approveQuote(id, version), (r) => r.ok && r.how === "manual" && router.push(`/app/quotes/${id}`))}
      >
        {pending ? "Sending…" : `Approve and send ${total}`}
      </button>
      {result && !result.ok && <span className="max-w-xs text-xs text-red-700" role="alert">{result.error}</span>}
    </span>
  );
}

export function DismissQuote({ id }: { id: string }) {
  const { pending, result, run } = useQuoteAction();
  return (
    <span className="flex flex-col">
      <button
        className="text-sm font-medium text-muted transition duration-200 hover:text-red-700"
        disabled={pending}
        onClick={() => {
          if (confirm("Not quoting for this one?\n\nThe customer isn't told, so let them know in the chat.")) run(() => dismissQuote(id));
        }}
      >
        Not quoting
      </button>
      {result && !result.ok && <span className="text-xs text-red-700" role="alert">{result.error}</span>}
    </span>
  );
}

export function ReopenQuote({ id, sent }: { id: string; sent: boolean }) {
  const { pending, result, run } = useQuoteAction();
  return (
    <span className="flex flex-col gap-1">
      <button
        className="btn-secondary px-3 py-1.5"
        disabled={pending}
        onClick={() => {
          if (!sent || confirm("Change this quote?\n\nThe customer can't accept it until you've sent it again.")) run(() => reopenQuote(id));
        }}
      >
        {pending ? "Opening…" : "Change and resend"}
      </button>
      {result && !result.ok && <span className="max-w-xs text-xs text-red-700" role="alert">{result.error}</span>}
    </span>
  );
}

/** WhatsApp couldn't send it for them: the message is ready in the owner's own WhatsApp. */
export function SendYourself({ id, share, text }: { id: string; share: string; text: string }) {
  const { pending, result, run } = useQuoteAction();
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <a className="btn-primary px-4 py-2" href={share} target="_blank" rel="noopener noreferrer">Open WhatsApp</a>
      <button
        className="btn-secondary px-3 py-1.5"
        onClick={async () => {
          await navigator.clipboard?.writeText(text).then(() => setCopied(true), () => undefined);
        }}
      >
        {copied ? "Copied" : "Copy message"}
      </button>
      <button className="btn-secondary px-3 py-1.5" disabled={pending} onClick={() => run(() => markQuoteSent(id))}>I&apos;ve sent it</button>
      {result && !result.ok && <span className="text-xs text-red-700" role="alert">{result.error}</span>}
    </div>
  );
}
