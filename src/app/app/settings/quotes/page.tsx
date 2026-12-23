import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Notice } from "@/components/ui";
import { requireOwner } from "@/lib/auth";
import { hasQuotes, type QuotePrice } from "@/lib/quotes/rules";
import { saveQuoteSettings } from "./actions";
import { PriceList } from "./price-list";

export const metadata: Metadata = { title: "Quotes" };

export default async function QuoteSettingsPage() {
  const { supabase, business } = await requireOwner();
  const { data: prices } = await supabase.from("quote_prices").select("*").eq("business_id", business.id).order("sort").returns<QuotePrice[]>();
  const an = business.agent_name || "Jo";

  return (
    <>
      {!hasQuotes(business) && (
        <div className="mb-6"><Notice>Quotes come with Pro and Growth. <Link className="link" href="/app/settings/billing">See plans</Link></Notice></div>
      )}
      <section className="card mb-6">
        <h2 className="h2">Quotes from photos</h2>
        <p className="mt-1 text-sm text-muted">
          Customers send photos and say what they need. {an} drafts the quote from your prices, and it goes to the customer once you approve it. <Link className="link" href="/app/try">Try it as a customer</Link>
        </p>
        <ActionForm action={saveQuoteSettings} className="mt-4">
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" name="quotes_enabled" className="mt-1" defaultChecked={business.quotes_enabled !== false} />
            <span>
              <span className="font-semibold">Let {an} prepare quotes</span>
              <br />
              <span className="text-muted">When this is off, {an} passes anyone asking for a quote to you.</span>
            </span>
          </label>
          <label className="label mt-5" htmlFor="quote_valid_days">Days a quote stays valid</label>
          <input id="quote_valid_days" name="quote_valid_days" type="number" min={1} max={180} className="input max-w-28" defaultValue={business.quote_valid_days ?? 30} />
          <label className="label mt-5" htmlFor="quote_note">Note on every quote (optional)</label>
          <textarea id="quote_note" name="quote_note" className="input min-h-20" maxLength={600} defaultValue={business.quote_note ?? ""} placeholder="e.g. Materials included. We tidy up and take rubbish away." />
          <p className="hint">You can change it on each quote before it goes.</p>
        </ActionForm>
      </section>

      <section className="card">
        <h2 className="h2">Extra prices for quotes</h2>
        <p className="mt-1 text-sm text-muted">
          {an} already uses the prices in <Link className="link" href="/app/settings/services">Services</Link>. Add anything else you charge for: labour by the hour, materials, call-outs. The more you list, the fewer gaps you fill in yourself.{business.vat_registered ? " Include VAT in every price." : ""}
        </p>
        <PriceList key={(prices ?? []).map((p) => p.id).join()} prices={prices ?? []} />
      </section>
    </>
  );
}
