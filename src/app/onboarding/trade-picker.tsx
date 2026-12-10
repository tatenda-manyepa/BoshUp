"use client";
import { useId, useMemo, useRef, useState } from "react";
import { searchTrades, tradeKey, type Trade } from "@/lib/trades";

/**
 * Type-to-search list of trades. Arrow keys and Enter work, and if what
 * they type isn't listed they can use it as it is: we save it for review.
 */
export function TradePicker({ extra, onPick }: { extra: Trade[]; onPick: (name: string, trade: Trade | null) => void }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const matches = useMemo(() => searchTrades(query, extra, 8), [query, extra]);
  const typed = query.trim().replace(/\s+/g, " ");
  const exact = matches.some((t) => tradeKey(t.name) === tradeKey(typed));
  const showCustom = typed.length >= 2 && !exact;
  const options = [...matches.map((t) => ({ label: t.name, trade: t as Trade | null })), ...(showCustom ? [{ label: typed, trade: null }] : [])];

  function choose(i: number) {
    const o = options[i];
    if (!o) return;
    onPick(o.trade ? o.trade.name : o.label, o.trade);
  }

  return (
    <div className="relative">
      <label className="label" htmlFor="trade">What do you do?</label>
      <div className="relative">
        <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.5-3.5" />
        </svg>
        <input
          ref={inputRef}
          id="trade"
          className="input py-3.5 pl-12 text-base"
          placeholder="Start typing, e.g. plumber, lash tech, dog walker"
          autoComplete="off"
          autoFocus
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && options[hi] ? `${listId}-${hi}` : undefined}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setHi(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setOpen(true);
              setHi((h) => Math.min(h + 1, options.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setHi((h) => Math.max(h - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              choose(hi);
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
        />
      </div>
      {open && options.length > 0 && (
        <ul id={listId} role="listbox" className="absolute inset-x-0 z-20 mt-2 max-h-80 animate-pop overflow-y-auto rounded-2xl border border-line bg-white p-1.5 shadow-[0_24px_60px_-24px_rgba(13,33,61,0.4)]">
          {options.map((o, i) => (
            <li
              key={`${o.label}-${i}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === hi}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setHi(i)}
              onClick={() => choose(i)}
              className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-sm transition duration-150 ${i === hi ? "bg-sun-50 text-ink" : "text-ink"}`}
            >
              {o.trade ? (
                <>
                  <span className="font-medium">{o.label}</span>
                  <span className="text-xs text-muted">{o.trade.group}</span>
                </>
              ) : (
                <span>
                  Use <span className="font-semibold">&ldquo;{o.label}&rdquo;</span>
                  <span className="block text-xs text-muted">Not on our list yet. We&apos;ll set you up and add it.</span>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="hint">Over 200 trades and services. If yours isn&apos;t there, type it and pick &ldquo;Use&rdquo;.</p>
    </div>
  );
}
