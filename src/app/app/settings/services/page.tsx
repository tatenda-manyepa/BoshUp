import type { Metadata } from "next";
import Link from "next/link";
import { Notice } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { requireBusiness } from "@/lib/auth";
import { connectAccountFor, hasDeposits, refreshAccount, type ConnectRow } from "@/lib/deposits";
import { env } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Service } from "@/lib/types";
import { connectStripe } from "../../deposit-actions";
import { ServiceEditor } from "./service-editor";

export const metadata: Metadata = { title: "Services" };

export default async function ServicesPage({ searchParams }: PageProps<"/app/settings/services">) {
  const { supabase, business } = await requireBusiness();
  const { stripe: stripeParam, why } = await searchParams;
  const stripeWhy = typeof why === "string" ? why.slice(0, 300) : "";
  const { data } = await supabase.from("services").select("*").eq("business_id", business.id).eq("active", true).order("sort").order("created_at");
  const services = (data ?? []) as Service[];
  const an = business.agent_name || "Jo";

  // Deposits: the trader's own Stripe account. Check with Stripe when they come back from it.
  let connect: ConnectRow | null = null;
  const depositsOn = env.stripeConfigured() && hasDeposits(business);
  if (depositsOn) {
    const db = createAdminClient();
    connect = await (stripeParam === "done" || stripeParam === "retry" ? refreshAccount(db, business.id) : connectAccountFor(db, business.id)).catch(() => null);
  }
  const wantsDeposits = services.some((s) => s.deposit_pence > 0);

  return (
    <>
      <section className="card mb-6">
        <h2 className="h2">Deposits</h2>
        {!env.stripeConfigured() ? (
          <p className="mt-1 text-sm text-muted">Deposits aren&apos;t available yet.</p>
        ) : !hasDeposits(business) ? (
          <p className="mt-1 text-sm text-muted">
            Taking deposits through {an} comes with Pro and Growth. <Link className="link" href="/app/settings/billing">See plans</Link>
          </p>
        ) : connect?.charges_enabled ? (
          <>
            <p className="mt-1 text-sm">
              <span className="chip mr-2 bg-green-50 text-green-800">Stripe connected</span>
              {wantsDeposits ? `${an} sends a deposit link with each booking that has a deposit. ` : "Add a deposit to any service below and "}
              {wantsDeposits ? "" : `${an} will send a payment link with those bookings. `}
              Money goes straight to your own Stripe account. BoshUp! never holds it.
            </p>
            <a className="link mt-2 inline-block text-sm" href="https://dashboard.stripe.com/" target="_blank" rel="noopener noreferrer">Open your Stripe dashboard</a>
          </>
        ) : (
          <>
            <p className="mt-1 text-sm text-muted">
              Connect your own Stripe account and {an} will send customers a link to pay the deposit when they book. Payments go straight to you, and you pay Stripe&apos;s usual card fees. BoshUp! takes nothing and never holds your money.
            </p>
            {stripeParam === "error" && <div className="mt-3"><Notice tone="error">Stripe didn&apos;t open. Try again in a moment.{stripeWhy ? ` Stripe said: ${stripeWhy}` : ""}</Notice></div>}
            {connect && !connect.charges_enabled && (
              <div className="mt-3">
                <Notice tone="warning">{connect.details_submitted ? "Stripe is checking your details. Deposits switch on once it's done." : "Your Stripe set-up isn't finished yet."}</Notice>
              </div>
            )}
            <form action={connectStripe} className="mt-3">
              <SubmitButton pendingText="Opening Stripe…">{connect ? "Finish Stripe set-up" : "Connect Stripe"}</SubmitButton>
            </form>
          </>
        )}
        {depositsOn && wantsDeposits && !connect?.charges_enabled && (
          <p className="hint mt-3">Until Stripe is connected, {an} tells customers you&apos;ll send payment details yourself.</p>
        )}
      </section>

      <p className="mb-4 text-sm text-muted">{an} only offers and prices what&apos;s listed here.</p>
      <ServiceEditor
        services={services}
        worksBothWays={business.work_mode === "both"}
        assistant={an}
        trades={(business.trade ?? "").split(/\s*(?:&|,)\s*/).map((t) => t.trim()).filter(Boolean)}
      />
    </>
  );
}
