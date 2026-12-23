"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { notReady, parsePrice, pounds, quoteTotal, type Quote, type QuoteLine } from "@/lib/quotes/rules";
import { approveQuote, saveQuote, type QuoteEdits } from "../actions";
import { DismissQuote, useQuoteAction } from "../quote-buttons";

type Line = { key: number; name: string; unit: string; qty: string; price: string; hint: string | null; estimated: boolean };
type Entry = { name: string; unit: string; pence: number | null; hint: string | null };

const priceBox = (pence: number | null) => (pence == null ? "" : (pence / 100).toFixed(2).replace(/\.00$/, ""));
const HOURS = [0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8];

/** Change anything before it goes. Shows the total as the server will work it out. */
export function QuoteEditor({ quote, services, entries, validDays, assistant }: { quote: Quote; services: { id: string; name: string; minutes: number }[]; entries: Entry[]; validDays: number; assistant: string }) {
  const router = useRouter();
  const { pending, result, run } = useQuoteAction();
  const [version, setVersion] = useState(quote.version);
  const [dirty, setDirty] = useState(false);
  const [title, setTitle] = useState(quote.title ?? "");
  const [note, setNote] = useState(quote.note ?? "");
  const [serviceId, setServiceId] = useState(quote.service_id ?? "");
  const [minutes, setMinutes] = useState(quote.duration_minutes ? String(quote.duration_minutes) : "");
  const [nextKey, setNextKey] = useState(quote.lines.length);
  const [lines, setLines] = useState<Line[]>(quote.lines.map((l, i) => ({ key: i, name: l.name, unit: l.unit, qty: String(l.qty), price: priceBox(l.unit_pence), hint: l.hint ?? null, estimated: Boolean(l.estimated) })));

  const touch = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setDirty(true);
  };
  const edit = (key: number, patch: Partial<Line>) => {
    setLines((all) => all.map((l) => (l.key === key ? { ...l, ...patch } : l)));
    setDirty(true);
  };
  const add = (e?: Entry) => {
    setLines((all) => [...all, { key: nextKey, name: e?.name ?? "", unit: e?.unit ?? "each", qty: "1", price: priceBox(e?.pence ?? null), hint: e?.hint ?? null, estimated: false }]);
    setNextKey(nextKey + 1);
    setDirty(true);
  };

  const parsed: QuoteLine[] = lines.map((l) => ({ name: l.name || "the new line", unit: l.unit, qty: Number(l.qty) || 0, unit_pence: parsePrice(l.price) }));
  const total = quoteTotal(parsed);
  const problem = parsed.some((l) => l.qty <= 0) ? "Check the quantities." : notReady(parsed);
  const edits = (): QuoteEdits => ({ title, note, serviceId: serviceId || null, minutes: serviceId && minutes ? Number(minutes) : null, lines: lines.map((l) => ({ name: l.name, unit: l.unit, qty: l.qty, price: l.price, hint: l.hint })) });

  const save = () =>
    run(
      () => saveQuote(quote.id, version, edits()),
      (r) => {
        if (r.ok) {
          setVersion(r.version!);
          setDirty(false);
          router.refresh();
        }
      },
    );
  const send = () =>
    run(async () => {
      let v = version;
      if (dirty) {
        const saved = await saveQuote(quote.id, v, edits());
        if (!saved.ok) return saved;
        v = saved.version!;
        setVersion(v);
        setDirty(false);
      }
      const r = await approveQuote(quote.id, v);
      if (r.ok) router.refresh();
      return r;
    });

  const options = [...new Set([...HOURS.map((h) => h * 60), ...services.map((s) => s.minutes), ...(quote.duration_minutes ? [quote.duration_minutes] : [])])].sort((a, b) => a - b);
  const inHours = (m: number) => (m < 60 ? `${m} minutes` : `${Math.round((m / 60) * 100) / 100} hour${m === 60 ? "" : "s"}`);

  return (
    <section className="card">
      {quote.checks.length > 0 && (
        <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="font-semibold">Check before sending</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">{quote.checks.map((c, i) => <li key={i}>{c}</li>)}</ul>
        </div>
      )}
      <label className="label" htmlFor="q-title">Job</label>
      <input id="q-title" className="input" value={title} maxLength={80} onChange={(e) => touch(setTitle)(e.target.value)} placeholder="e.g. Replace bathroom tap" />

      <h2 className="label mt-5">What&apos;s included</h2>
      <div className="space-y-3">
        {lines.map((l) => {
          const pence = parsePrice(l.price);
          const qty = Number(l.qty) || 0;
          return (
            <div key={l.key} className="rounded-2xl border border-line p-3">
              <div className="flex items-center gap-2">
                <input className="input" aria-label="Description" value={l.name} maxLength={120} onChange={(e) => edit(l.key, { name: e.target.value })} placeholder="Description" />
                <button type="button" className="shrink-0 rounded-full px-2 py-1 text-sm text-muted transition duration-200 hover:bg-red-50 hover:text-red-700" aria-label={`Remove ${l.name || "line"}`} onClick={() => { setLines((all) => all.filter((x) => x.key !== l.key)); setDirty(true); }}>
                  Remove
                </button>
              </div>
              <div className="mt-2 grid grid-cols-[4.5rem_1fr_1fr] items-end gap-2 sm:grid-cols-[5rem_7rem_8rem_1fr]">
                <label className="text-xs text-muted">Quantity<input className={`input mt-1 ${l.estimated ? "border-sun-600 bg-sun-50" : ""}`} inputMode="decimal" value={l.qty} onChange={(e) => edit(l.key, { qty: e.target.value, estimated: false })} /></label>
                <label className="text-xs text-muted">Unit<input className="input mt-1" value={l.unit} maxLength={20} onChange={(e) => edit(l.key, { unit: e.target.value })} /></label>
                <label className="text-xs text-muted">Price each (£)<input className={`input mt-1 ${pence == null ? "border-sun-600 bg-sun-50" : ""}`} inputMode="decimal" value={l.price} onChange={(e) => edit(l.key, { price: e.target.value })} placeholder="0.00" /></label>
                <p className="col-span-3 text-right font-semibold tabular-nums sm:col-span-1 sm:pb-2.5">{pence == null ? <span className="text-amber-900">Needs a price</span> : pounds(Math.round(qty * pence))}</p>
              </div>
              {(l.hint || l.estimated) && <p className="mt-2 text-xs text-muted">{l.estimated ? "Quantity is a guess. " : ""}{l.hint}</p>}
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn-secondary px-3 py-1.5" onClick={() => add()}>Add a line</button>
        {entries.length > 0 && (
          <select className="input w-auto max-w-full py-1.5" aria-label="Add from your prices" value="" onChange={(e) => add(entries[Number(e.target.value)])}>
            <option value="" disabled>Add from your prices…</option>
            {entries.map((e, i) => <option key={i} value={i}>{e.name}{e.pence != null ? `, ${pounds(e.pence)}${e.unit !== "each" ? ` per ${e.unit}` : ""}` : ""}</option>)}
          </select>
        )}
      </div>

      <label className="label mt-5" htmlFor="q-note">Note for the customer (optional)</label>
      <textarea id="q-note" className="input min-h-20" value={note} maxLength={600} onChange={(e) => touch(setNote)(e.target.value)} placeholder="e.g. Materials included. We'll take the old one away." />

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <label className="label">
          Book it in the diary as
          <select className="input mt-1.5 font-normal" value={serviceId} onChange={(e) => touch(setServiceId)(e.target.value)}>
            <option value="">I&apos;ll agree the date myself</option>
            {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        {serviceId && (
          <label className="label">
            Time to set aside
            <select className="input mt-1.5 font-normal" value={minutes} onChange={(e) => touch(setMinutes)(e.target.value)}>
              <option value="">I&apos;ll agree the date myself</option>
              {options.map((m) => <option key={m} value={m}>{inHours(m)}</option>)}
            </select>
          </label>
        )}
      </div>
      <p className="hint">{serviceId && minutes ? `Once they accept, ${assistant} offers them free times in your diary.` : "Once they accept, you'll be told so you can agree a date."}</p>

      <div className="mt-6 border-t border-line pt-4">
        <p className="flex items-baseline justify-between font-display text-xl font-bold">
          <span>Total</span>
          <span className="tabular-nums">{total == null ? "–" : pounds(total)}</span>
        </p>
        <p className="hint">The customer has {validDays} day{validDays === 1 ? "" : "s"} to accept. Nothing is sent until you approve it.</p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button className="btn-primary" disabled={pending || Boolean(problem)} onClick={send}>{pending ? "One moment…" : total == null ? "Approve and send" : `Approve and send ${pounds(total)}`}</button>
          <button className="btn-secondary" disabled={pending || !dirty} onClick={save}>Save for later</button>
          <DismissQuote id={quote.id} />
        </div>
        {problem && <p className="mt-2 text-sm text-amber-900">{problem}</p>}
        {result && <p className={`mt-2 text-sm ${result.ok ? "text-emerald-700" : "text-red-700"}`} role="status">{result.ok ? result.message : result.error}</p>}
      </div>
    </section>
  );
}
