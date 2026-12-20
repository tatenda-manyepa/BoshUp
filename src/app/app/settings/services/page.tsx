import type { Metadata } from "next";
import Link from "next/link";
import { Notice } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { requireBusiness } from "@/lib/auth";
import { connectAccountFor, hasDeposits, refreshAccount, type ConnectRow } from "@/lib/deposits";
import { hasPayments } from "@/lib/job-payments";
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

  // Payments: the trader's own Stripe account. Check with Stripe when they come back from it.
  let connect: ConnectRow | null = null;
  const paymentsOn = env.stripeConfigured() && hasPayments(business);
  const upfrontAllowed = hasDeposits(business);
  if (paymentsOn) {
    const db = createAdminClient();
    connect = await (stripeParam === "done" || stripeParam === "retry" ? refreshAccount(db, business.id) : connectAccountFor(db, business.id)).catch(() => null);
  }
  const wantsUpfront = services.some((s) => s.deposit_pence > 0);

  return (
    <>
      <section className="card mb-6">
        <h2 className="h2">Getting paid</h2>
        {!paymentsOn ? (
          <p className="mt-1 text-sm text-muted">Card payments aren&apos;t available yet.</p>
        ) : connect?.charges_enabled ? (
          <>
            <p className="mt-1 text-sm">
              <span className="chip mr-2 bg-green-50 text-green-800">Stripe connected</span>
              After each job, tap <strong>Job done</strong> on Today or in the Diary and {an} sends the customer a payment link (straight away for fixed prices; you confirm the amount for &quot;from&quot; prices).
              {upfrontAllowed ? (wantsUpfront ? ` ${an} also sends a link with each booking that takes a deposit or the full price.` : " You can also take a deposit or the full price when customers book: edit a service below.") : ""}
              {" "}Money goes straight to your own Stripe account. BoshUp! never holds it.
            </p>
            <a className="link mt-2 inline-block text-sm" href="https://dashboard.stripe.com/" target="_blank" rel="noopener noreferrer">Open your Stripe dashboard</a>
          </>
        ) : (
          <>
            <p className="mt-1 text-sm text-muted">
              Connect your own Stripe account and {an} can send customers a link to pay by card, Apple Pay or Google Pay: after the job{upfrontAllowed ? ", and a deposit or the full price when they book" : ""}. Payments go straight to you, and you pay Stripe&apos;s usual card fees. BoshUp! takes nothing and never holds your money.
            </p>
            {stripeParam === "error" && <div className="mt-3"><Notice tone="error">Stripe didn&apos;t open. Try again in a moment.{stripeWhy ? ` Stripe said: ${stripeWhy}` : ""}</Notice></div>}
            {connect && !connect.charges_enabled && (
              <div className="mt-3">
                <Notice tone="warning">{connect.details_submitted ? "Stripe is checking your details. Card payments switch on once it's done." : "Your Stripe set-up isn't finished yet."}</Notice>
              </div>
            )}
            <form action={connectStripe} className="mt-3">
              <SubmitButton pendingText="Opening Stripe…">{connect ? "Finish Stripe set-up" : "Connect Stripe"}</SubmitButton>
            </form>
          </>
        )}
        {paymentsOn && upfrontAllowed && wantsUpfront && !connect?.charges_enabled && (
          <p className="hint mt-3">Until Stripe is connected, {an} tells customers you&apos;ll send payment details yourself.</p>
        )}
        {paymentsOn && !upfrontAllowed && (
          <p className="hint mt-3">Taking a deposit or the full price when customers book comes with Pro and Growth. <Link className="link" href="/app/settings/billing">See plans</Link></p>
        )}
      </section>

      <p className="mb-4 text-sm text-muted">{an} only offers and prices what&apos;s listed here.</p>
      <ServiceEditor
        services={services}
        worksBothWays={business.work_mode === "both"}
        assistant={an}
        upfrontAllowed={upfrontAllowed}
        trades={(business.trade ?? "").split(/\s*(?:&|,)\s*/).map((t) => t.trim()).filter(Boolean)}
      />
    </>
  );
}
