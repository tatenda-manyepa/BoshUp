"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { ADVISORS, type Advisor, type Suggestion } from "@/lib/advisors/insights";
import type { AdvisorNote } from "@/lib/advisors/run";
import { askAdvisor, decideSuggestion, refreshNote } from "./advisor-actions";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", hour: "numeric", minute: "2-digit" });

/** Penny's or the Gaffer's card: their note, then suggestions with the evidence and Approve / Not now. */
export function AdvisorCard({
  advisor,
  note,
  fallback,
  suggestions,
  stats,
  children,
}: {
  advisor: Advisor;
  note: AdvisorNote | null;
  fallback: string;
  suggestions: Suggestion[];
  stats: { label: string; value: string; note: string }[];
  children?: React.ReactNode;
}) {
  const a = ADVISORS[advisor];
  const [current, setCurrent] = useState(note);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div id={advisor} className="card flex scroll-mt-24 flex-col gap-4">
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
          {pending ? "Thinking…" : current ? "Refresh note" : "Write my note"}
        </button>
      </div>

      <dl className="grid grid-cols-3 gap-2">
        {stats.map((st) => (
          <div key={st.label} className="rounded-xl border border-line px-3 py-2">
            <dt className="truncate text-[11px] font-medium text-muted">{st.label}</dt>
            <dd className="font-display text-lg font-extrabold tracking-[-0.03em] text-ink">{st.value}</dd>
            <dd className="text-[11px] leading-snug text-muted">{st.note}</dd>
          </div>
        ))}
      </dl>

      <div className="rounded-2xl bg-canvas px-4 py-3 text-sm leading-relaxed text-ink">
        <p>{current?.body ?? fallback}</p>
        {error && <p className="mt-1 text-xs text-red-700">{error}</p>}
        <p className="mt-2 text-[11px] text-muted">
          {current?.by_ai ? `AI note from your own BoshUp! figures, checked against them · ${when(current.created_at)}. ` : "Worked out from your own BoshUp! figures. "}
          General information, not financial or tax advice.
        </p>
      </div>

      <AskBox advisor={advisor} />

      {suggestions.length > 0 ? (
        <ul className="space-y-3">
          {suggestions.map((s) => (
            <SuggestionRow key={s.key} s={s} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">Nothing to suggest right now. {a.name} keeps an eye on it for you.</p>
      )}
      {children}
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
          {!s.action && (
            <button type="button" className="btn-secondary px-3 py-1.5 text-sm" disabled={pending} onClick={() => decide(true)}>
              Done it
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

const EXAMPLES: Record<Advisor, string> = { penny: "How was last month?", gaffer: "Where's my next busy week?" };

function AskBox({ advisor }: { advisor: Advisor }) {
  const a = ADVISORS[advisor];
  const [q, setQ] = useState("");
  const [answer, setAnswer] = useState<{ q: string; body: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const send = () =>
    start(async () => {
      setError(null);
      const r = await askAdvisor(advisor, q);
      if (r.ok) {
        setAnswer({ q, body: r.note.body });
        setQ("");
      } else setError(r.error);
    });
  return (
    <div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim()) send();
        }}
      >
        <input className="input flex-1 py-2 text-sm" value={q} maxLength={300} onChange={(e) => setQ(e.target.value)} placeholder={`Ask ${a.name}, e.g. "${EXAMPLES[advisor]}"`} aria-label={`Ask ${a.name} a question`} />
        <button type="submit" className="btn-secondary px-3 py-1.5 text-sm" disabled={pending || !q.trim()}>
          {pending ? "…" : "Ask"}
        </button>
      </form>
      {error && <p className="mt-1 text-xs text-red-700">{error}</p>}
      {answer && (
        <div className="mt-2 rounded-2xl bg-canvas px-4 py-3 text-sm">
          <p className="text-xs font-medium text-muted">You asked: {answer.q}</p>
          <p className="mt-1 text-ink">{answer.body}</p>
        </div>
      )}
    </div>
  );
}
