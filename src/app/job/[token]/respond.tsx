"use client";
import { useState, useTransition } from "react";
import { respondToJob } from "./actions";

export function Respond({ token, status }: { token: string; status: string | null }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const go = (accept: boolean) =>
    start(async () => {
      const r = await respondToJob(token, accept);
      setError(r.ok ? null : r.error ?? "Something went wrong.");
    });
  return (
    <div className="mt-6">
      {status === "accepted" && <p className="mb-3 rounded-xl bg-green-50 px-3 py-2 text-sm text-green-800">You&apos;ve said yes. Thanks! The owner has been told.</p>}
      {status === "declined" && <p className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">You&apos;ve said you can&apos;t take it. The owner has been told.</p>}
      <div className="flex flex-wrap gap-3">
        <button className="btn-primary" disabled={pending} onClick={() => go(true)}>{status === "accepted" ? "Yes, I'll do it ✓" : "Yes, I'll do it"}</button>
        <button className="btn-secondary" disabled={pending} onClick={() => go(false)}>I can&apos;t take it</button>
      </div>
      {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
    </div>
  );
}
