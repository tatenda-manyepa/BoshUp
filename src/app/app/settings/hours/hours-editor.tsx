"use client";
import { useState, useTransition } from "react";
import { saveHours } from "../actions";

type Row = { weekday: number; start: string; end: string };
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function HoursEditor({ initial }: { initial: Row[] }) {
  const [rows, setRows] = useState<Row[]>(initial.map((r) => ({ ...r, start: r.start.slice(0, 5), end: r.end.slice(0, 5) })));
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const update = (i: number, patch: Partial<Row>) => setRows((l) => l.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <div className="card">
      <div className="space-y-4">
        {DAYS.map((name, d) => {
          const weekday = d + 1;
          const dayRows = rows.map((r, i) => ({ r, i })).filter(({ r }) => r.weekday === weekday);
          return (
            <div key={name} className="flex flex-wrap items-start gap-3 border-b border-line pb-4 last:border-0 last:pb-0">
              <p className="w-28 pt-2 text-sm font-semibold">{name}</p>
              <div className="flex-1 space-y-2">
                {dayRows.length === 0 && <p className="pt-2 text-sm text-muted">Closed</p>}
                {dayRows.map(({ r, i }) => (
                  <div key={i} className="flex items-center gap-2">
                    <input type="time" className="input w-32" value={r.start} onChange={(e) => update(i, { start: e.target.value })} aria-label={`${name} start`} />
                    <span className="text-muted">to</span>
                    <input type="time" className="input w-32" value={r.end} onChange={(e) => update(i, { end: e.target.value })} aria-label={`${name} finish`} />
                    <button className="text-sm text-red-700" onClick={() => setRows((l) => l.filter((_, j) => j !== i))} aria-label="Remove">Remove</button>
                  </div>
                ))}
              </div>
              <button className="btn-secondary px-3 py-1.5 text-xs" onClick={() => setRows((l) => [...l, { weekday, start: "09:00", end: "17:00" }])}>
                + {dayRows.length ? "Add shift" : "Open"}
              </button>
            </div>
          );
        })}
      </div>
      <div className="mt-5 flex items-center gap-3">
        <button
          className="btn-primary"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await saveHours(rows);
              setStatus(r.ok ? { ok: true, text: r.message ?? "Saved." } : { ok: false, text: r.error });
            })
          }
        >
          {pending ? "Saving…" : "Save hours"}
        </button>
        {status && <span className={`text-sm ${status.ok ? "text-emerald-700" : "text-red-700"}`}>{status.text}</span>}
      </div>
    </div>
  );
}
