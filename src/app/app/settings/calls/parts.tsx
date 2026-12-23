"use client";
import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";
import type { Voice } from "@/lib/voice/retell";
import { getNumber } from "./actions";

export function GetNumber() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const go = () =>
    start(async () => {
      try {
        const r = await getNumber();
        setError(r.ok ? null : r.error);
      } catch (err) {
        unstable_rethrow(err);
        setError("That didn't go through. Check your signal and try again.");
      }
    });
  return (
    <div className="mt-4">
      <button type="button" className="btn-primary" disabled={pending} onClick={go}>{pending ? "Getting your number…" : "Get my number"}</button>
      {error && <p className="mt-2 text-sm text-red-700" role="status">{error}</p>}
    </div>
  );
}

/** A code to dial, with a copy button: phones don't let web pages dial these. */
export function DialCode({ code, label }: { code: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // No clipboard access: the code is there to read.
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-line px-4 py-3">
      <span className="min-w-0 flex-1">
        {label && <span className="block text-xs text-muted">{label}</span>}
        <span className="font-mono text-base font-semibold [overflow-wrap:anywhere]">{code}</span>
      </span>
      <button type="button" className="btn-secondary px-3 py-1.5" onClick={copy} aria-label={`Copy ${code}`}>{copied ? "Copied" : "Copy"}</button>
    </div>
  );
}

export function VoicePicker({ voices, current }: { voices: Voice[]; current: string | null }) {
  const [id, setId] = useState(voices.some((v) => v.id === current) ? current! : (voices[0]?.id ?? ""));
  const chosen = voices.find((v) => v.id === id);
  return (
    <div>
      <label className="label mt-5" htmlFor="voice_id">Voice</label>
      <select id="voice_id" name="voice_id" className="input max-w-xs" value={id} onChange={(e) => setId(e.target.value)}>
        {voices.map((v) => <option key={v.id} value={v.id}>{v.name}{v.gender === "male" || v.gender === "female" ? ` (${v.gender})` : ""}</option>)}
      </select>
      {chosen?.preview && <audio key={chosen.id} className="mt-3 h-10 w-full max-w-xs" controls preload="none" src={chosen.preview} aria-label={`Listen to ${chosen.name}`} />}
    </div>
  );
}
