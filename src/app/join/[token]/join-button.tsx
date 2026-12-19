"use client";
import { useState, useTransition } from "react";
import { acceptInvite } from "./actions";

export function JoinButton({ token, business }: { token: string; business: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="mt-6">
      <button className="btn-primary" disabled={pending} onClick={() => start(async () => setError((await acceptInvite(token)).error))}>
        {pending ? "Joining…" : `Join ${business}`}
      </button>
      {error && <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}
