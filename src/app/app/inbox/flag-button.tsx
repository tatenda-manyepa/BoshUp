"use client";
import { useState, useTransition } from "react";
import { flagAnswer } from "./flag-actions";

/** Under each of the assistant's replies: tell KAI-TEQ it got something wrong. */
export function FlagButton({ messageId, flagged }: { messageId: string; flagged: boolean }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [done, setDone] = useState(flagged);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (done) return <span className="text-[11px] text-white/70">Flagged as wrong, thank you</span>;
  if (!open)
    return (
      <button className="text-[11px] text-white/70 underline-offset-2 hover:text-white hover:underline" onClick={() => setOpen(true)}>
        Wrong answer?
      </button>
    );
  return (
    <div className="mt-2 rounded-xl bg-white p-2 text-ink">
      <textarea className="input text-xs" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What was wrong? e.g. the price is £90, not £80" autoFocus />
      <div className="mt-1 flex items-center justify-end gap-2">
        {error && <span className="mr-auto text-[11px] text-red-700">{error}</span>}
        <button className="text-xs text-muted hover:underline" onClick={() => setOpen(false)}>Cancel</button>
        <button
          className="btn-primary px-3 py-1 text-xs"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await flagAnswer(messageId, note);
              if (r.ok) setDone(true);
              else setError(r.error ?? "Couldn't save that.");
            })
          }
        >
          {pending ? "Sending…" : "Flag it"}
        </button>
      </div>
    </div>
  );
}
