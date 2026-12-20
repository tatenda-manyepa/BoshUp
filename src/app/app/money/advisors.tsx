"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { ADVISORS, type Advisor, type Suggestion } from "@/lib/advisors/insights";
import type { AdvisorNote } from "@/lib/advisors/run";
import { decideSuggestion, refreshNote } from "./advisor-actions";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", hour: "numeric", minute: "2-digit" });

/** Penny's or the Gaffer's card: their note, then suggestions with the evidence and Approve / Not now. */
export function AdvisorCard({ advisor, note, fallback, suggestions }: { advisor: Advisor; note: AdvisorNote | null; fallback: string; suggestions: Suggestion[] }) {
  const a = ADVISORS[advisor];
  const [current, setCurrent] = useState(note);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="card flex flex-col gap-4">
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={a.photo} alt="" className="h-12 w-12 shrink-0 rounded-full object-cover ring-2 ring-sun-500/70" />
        <div className="min-w-0">
          <p className="font-display text-lg font-bold leading-tight text-ink">{a.title}</p>
          <p className="text-xs text-muted">{a.role}</p>
        </div>
        <button
          type="button"
          className="ml-auto text-xs text-muted underline-offset-2 hover:text-ink hover:underline disabled:opacity-50"
          disabled={pending}
          onClick={() =>
            start(async () => {
              setError(null);
              const r = await refreshNote(advisor);
              if (r.ok) setCurrent(r.note);
              else setError(r.error);
            })
          }
        >
          {pending ? "Thinking…" : current ? "Refresh" : `Ask ${a.name}`}
        </button>
      </div>

      <div className="rounded-2xl bg-canvas px-4 py-3 text-sm leading-relaxed text-ink">
        <p>{current?.body ?? fallback}</p>
        {error && <p className="mt-1 text-xs text-red-700">{error}</p>}
        <p className="mt-2 text-[11px] text-muted">
          {current?.by_ai ? `AI note from your own BoshUp! figures, checked against them · ${when(current.created_at)}. ` : "Worked out from your own BoshUp! figures. "}
          General information, not financial or tax advice.
        </p>
      </div>

      {suggestions.length > 0 ? (
        <ul className="space-y-3">
          {suggestions.map((s) => (
            <SuggestionRow key={s.key} s={s} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">Nothing to suggest right now. {a.name} keeps an eye on it for you.</p>
      )}
    </div>
  );
}

function SuggestionRow({ s }: { s: Suggestion }) {
  const [pending, start] = useTransition();
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const decide = (approve: boolean) =>
    start(async () => {
      setError(null);
      const r = await decideSuggestion(s.key, approve);
      if (r.ok) setDone(r.message);
      else setError(r.error);
    });
  return (
    <li className="rounded-2xl border border-line px-4 py-3">
      <p className="font-semibold text-ink">{s.title}</p>
      <p className="mt-1 text-sm text-muted">{s.why}</p>
      {done ? (
        <p className="mt-2 text-sm font-medium text-emerald-800">{done}</p>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {s.action?.kind === "chase_owed" && (
            <button type="button" className="btn-primary px-3 py-1.5 text-sm" disabled={pending} onClick={() => decide(true)}>
              {pending ? "Sending…" : `Approve: ${s.action.label.toLowerCase()}`}
            </button>
          )}
          {s.action?.kind === "open" && (
            <Link href={s.action.href} className="btn-secondary px-3 py-1.5 text-sm">
              {s.action.label}
            </Link>
          )}
          <button type="button" className="px-2 py-1.5 text-sm text-muted hover:text-ink hover:underline disabled:opacity-50" disabled={pending} onClick={() => decide(false)}>
            Not now
          </button>
          {error && <span className="text-xs text-red-700">{error}</span>}
        </div>
      )}
    </li>
  );
}
