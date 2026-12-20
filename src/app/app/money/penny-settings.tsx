"use client";
import { useActionState } from "react";
import type { Business } from "@/lib/types";
import { saveAdvisorSettings } from "./advisor-actions";

/** Under Penny: VAT registered, the tax-pot share, and the accountant export. */
export function PennySettings({ business, taxYears }: { business: Pick<Business, "vat_registered" | "tax_pot_pct">; taxYears: { year: number; label: string }[] }) {
  const [state, action, pending] = useActionState(saveAdvisorSettings, null);
  return (
    <details id="penny-settings" className="scroll-mt-24 rounded-2xl border border-line px-4 py-3 text-sm">
      <summary className="cursor-pointer font-semibold text-ink">Tax pot, VAT and accountant export</summary>
      <form action={action} className="mt-3 grid gap-3 sm:grid-cols-2">
        <label>
          Tax pot (% of money in)
          <input name="tax_pot_pct" type="number" min={1} max={60} step={1} defaultValue={business.tax_pot_pct ?? ""} className="input mt-1" placeholder="Ask your accountant" />
        </label>
        <label className="flex items-center gap-2 self-end pb-2">
          <input type="checkbox" name="vat_registered" defaultChecked={Boolean(business.vat_registered)} className="h-4 w-4 accent-sun-500" />
          I&apos;m VAT registered
        </label>
        <div className="flex items-center gap-3 sm:col-span-2">
          <button type="submit" className="btn-secondary px-3 py-1.5" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
          {state && <span className={state.ok ? "text-emerald-800" : "text-red-700"}>{state.ok ? state.message : state.error}</span>}
        </div>
      </form>
      <div className="mt-4 border-t border-line pt-3">
        <p className="font-medium text-ink">For your accountant</p>
        <p className="text-xs text-muted">Every finished job in a tax year (6 April to 5 April): charged, received, how it was paid, deposits and usual costs. Opens in Excel or Google Sheets.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {taxYears.map((t) => (
            <a key={t.year} href={`/app/money/export?year=${t.year}`} className="btn-secondary px-3 py-1.5" download>
              Download {t.label}
            </a>
          ))}
        </div>
      </div>
    </details>
  );
}
