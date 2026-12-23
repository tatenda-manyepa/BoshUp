"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { respondToQuote } from "./actions";

export function Respond({ token, version, total }: { token: string; version: number; total: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const go = (accept: boolean) =>
    start(async () => {
      try {
        const r = await respondToQuote(token, version, accept);
        setError(r.ok ? null : r.error ?? "Something went wrong.");
      } catch {
        setError("That didn't go through. Check your signal and try again.");
      }
      router.refresh();
    });
  return (
    <div className="mt-6">
      <div className="flex flex-wrap gap-3">
        <button className="btn-primary flex-1" disabled={pending} onClick={() => go(true)}>{pending ? "One moment…" : `Accept quote for ${total}`}</button>
        <button
          className="btn-secondary"
          disabled={pending}
          onClick={() => {
            if (confirm("Turn this quote down?")) go(false);
          }}
        >
          No thanks
        </button>
      </div>
      {error && <p className="mt-3 text-sm text-red-700" role="alert">{error}</p>}
    </div>
  );
}
