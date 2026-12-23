"use client";
import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";
import type { ActionResult } from "@/app/app/actions";
import type { QuotePrice } from "@/lib/quotes/rules";
import { saveQuotePrices } from "./actions";

type Row = { key: number; id: string | null; name: string; unit: string; price: string };
const UNITS = ["each", "hour", "day", "m²", "metre", "room", "visit"];

/** Prices used only for quotes: labour by the hour, materials by the metre, call-outs. */
export function PriceList({ prices }: { prices: QuotePrice[] }) {
  const [rows, setRows] = useState<Row[]>(prices.map((p, i) => ({ key: i, id: p.id, name: p.name, unit: p.unit, price: (p.price_pence / 100).toFixed(2).replace(/\.00$/, "") })));
  const [nextKey, setNextKey] = useState(prices.length);
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  const edit = (key: number, patch: Partial<Row>) => {
    setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));
    setResult(null);
  };
  const add = () => {
    setRows((all) => [...all, { key: nextKey, id: null, name: "", unit: "each", price: "" }]);
    setNextKey(nextKey + 1);
  };
  const save = () =>
    start(async () => {
      try {
        setResult(await saveQuotePrices(rows.map(({ id, name, unit, price }) => ({ id, name, unit, price }))));
      } catch (err) {
        unstable_rethrow(err);
        setResult({ ok: false, error: "That didn't go through. Check your signal and try again." });
      }
    });

  return (
    <div className="mt-4">
      <div className="space-y-3">
        {rows.map((r) => (
          <div key={r.key} className="grid grid-cols-[5.5rem_1fr_auto] items-center gap-2 rounded-2xl border border-line p-3 sm:grid-cols-[1fr_8rem_8rem_auto]">
            <input className="input col-span-3 sm:col-span-1" aria-label="What it's for" value={r.name} maxLength={80} placeholder="e.g. Labour" onChange={(e) => edit(r.key, { name: e.target.value })} />
            <input className="input" aria-label="Price in pounds" inputMode="decimal" value={r.price} placeholder="£" onChange={(e) => edit(r.key, { price: e.target.value })} />
            <select className="input" aria-label="Per" value={r.unit} onChange={(e) => edit(r.key, { unit: e.target.value })}>
              {[...new Set([...UNITS, r.unit])].map((u) => <option key={u} value={u}>{u === "each" ? "each" : `per ${u}`}</option>)}
            </select>
            <button type="button" className="rounded-full px-2 py-1 text-sm text-muted transition duration-200 hover:bg-red-50 hover:text-red-700" aria-label={`Remove ${r.name || "price"}`} onClick={() => { setRows((all) => all.filter((x) => x.key !== r.key)); setResult(null); }}>
              Remove
            </button>
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" className="btn-secondary" onClick={add}>Add a price</button>
        <button type="button" className="btn-primary" disabled={pending} onClick={save}>{pending ? "Saving…" : "Save prices"}</button>
        {result && <span className={`text-sm ${result.ok ? "text-emerald-700" : "text-red-700"}`} role="status">{result.ok ? result.message : result.error}</span>}
      </div>
    </div>
  );
}
