"use client";
import { useState, useTransition } from "react";
import { respondToJob } from "./actions";

export function Respond({ token, status, joinUrl }: { token: string; status: string | null; joinUrl?: string | null }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const go = (accept: boolean) =>
    start(async () => {
      const r = await respondToJob(token, accept);
      setError(r.ok ? null : r.error ?? "Something went wrong.");
      // Invited to the team too: straight on to joining.
      if (r.ok && r.joinUrl) window.location.href = r.joinUrl;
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
      {status === "accepted" && joinUrl && (
        <div className="mt-5 rounded-[18px] border border-sun-500 bg-sun-50 p-4 text-sm">
          <p className="font-semibold">You&apos;re invited to join the team</p>
          <p className="mt-1 text-muted">It&apos;s free. You&apos;ll get jobs in the app, with alerts on your phone, and this job goes in your own diary.</p>
          <a className="btn-primary mt-3 inline-flex" href={joinUrl}>Join the team</a>
        </div>
      )}
    </div>
  );
}
