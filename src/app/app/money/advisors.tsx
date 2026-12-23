"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { ADVISORS, MAX_NOTE, type Advisor, type Suggestion } from "@/lib/advisors/insights";
import type { AdvisorNote } from "@/lib/advisors/run";
import { LiveFace } from "@/components/live-face";
import { askAdvisor, decideSuggestion, refreshNote } from "./advisor-actions";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", hour: "numeric", minute: "2-digit" });

/** Penny's or the Gaffer's card: what they'd say first, one picture, then suggestions with the evidence and Approve / Not now. */
export function AdvisorCard({
  advisor,
  note,
  opening,
  picture,
  suggestions,
  stats,
  children,
}: {
  advisor: Advisor;
  note: AdvisorNote | null;
  /** The first thing they say, always worked out from today's figures. */
  opening: string;
  picture: React.ReactNode;
  suggestions: Suggestion[];
  stats: { label: string; value: string; note: string }[];
  children?: React.ReactNode;
}) {
  const a = ADVISORS[advisor];
  const [current, setCurrent] = useState(note);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // Their own words, when there are some short enough to say out loud (notes from before this layout were essays).
  const said = current?.by_ai && current.body.length <= MAX_NOTE ? current : null;
  return (
    <div id={advisor} className="card flex scroll-mt-24 flex-col gap-4">
      <div className="flex items-start gap-4">
        <LiveFace photo={a.photo} video={a.video} className="h-20 w-20 sm:h-24 sm:w-24" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <p className="text-sm">
              <span className="font-display text-base font-bold text-ink">{a.name}</span> <span className="text-muted">{a.title}</span>
            </p>
            <button
              type="button"
              className="text-xs text-muted underline-offset-2 transition duration-200 hover:text-ink hover:underline disabled:opacity-50"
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
              {pending ? "Having a look…" : "↻ What do you think?"}
            </button>
          </div>
          <div className="mt-1.5 animate-pop rounded-2xl rounded-tl-md bg-brand-700 px-4 py-3 text-white">
            <p className="font-display text-lg font-bold leading-snug tracking-[-0.01em]">{opening}</p>
            {said && (
              <p key={said.created_at} className="mt-1.5 animate-rise text-sm leading-relaxed text-white/85">
                {said.body} <span className="whitespace-nowrap text-xs text-white/55">{when(said.created_at)}</span>
              </p>
            )}
          </div>
          {error && <p className="mt-1 text-xs text-red-700">{error}</p>}
        </div>
      </div>

      {picture}

      <dl className="grid grid-cols-3 gap-2">
        {stats.map((st) => (
          <div key={st.label} className="rounded-xl border border-line px-3 py-2">
            <dt className="truncate text-[11px] font-medium text-muted">{st.label}</dt>
            <dd className="font-display text-lg font-extrabold tracking-[-0.03em] text-ink">{st.value}</dd>
            <dd className="text-[11px] leading-snug text-muted">{st.note}</dd>
          </div>
        ))}
      </dl>

      {suggestions.length > 0 ? (
        <div>
          <p className="text-sm font-semibold text-ink">What I&apos;d do next</p>
          <ul className="mt-2 space-y-3">
            {suggestions.map((s) => (
              <SuggestionRow key={s.key} s={s} />
          ))}
          </ul>
        </div>
      ) : (
        <p className="text-sm text-muted">Nothing to suggest right now. {a.name} keeps an eye on it for you.</p>
      )}
      <AskBox advisor={advisor} />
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
          <p className="mt-1 animate-rise text-ink">{answer.body}</p>
        </div>
      )}
    </div>
  );
}
