import type { Metadata } from "next";
import { DateTime } from "luxon";
import { Notice } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { requireBusiness } from "@/lib/auth";
import { access, isPaidPlan, planName } from "@/lib/plans";
import { openBillingPortal } from "../../billing-actions";
import { PlanPicker, PlanSmallPrint } from "../../plan-picker";

export const metadata: Metadata = { title: "Plan & billing" };

const ERRORS: Record<string, string> = {
  not_ready: "Payments aren't switched on yet. Please try again shortly.",
  stripe: "We couldn't reach Stripe just now. Please try again.",
  plan: "Pick one of the plans below.",
};

export default async function BillingPage({ searchParams }: PageProps<"/app/settings/billing">) {
  const { business } = await requireBusiness();
  const { joined, error } = await searchParams;
  // Back from Stripe Checkout (/api/stripe/return already applied the plan).
  const justJoined = joined === "1" && business.plan !== "trial";

  const a = access(business);
  const paid = isPaidPlan(business.plan) ? business.plan : null;
  const renews = business.current_period_end ? DateTime.fromISO(business.current_period_end).setZone(business.timezone).toFormat("d LLLL yyyy") : null;

  return (
    <div className="space-y-6">
      {justJoined && <Notice tone="success">You&apos;re on {planName(business.plan)}. Thanks for joining BoshUp!</Notice>}
      {typeof error === "string" && ERRORS[error] && <Notice tone="error">{ERRORS[error]}</Notice>}

      <section className="card flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="eyebrow mb-2">Your plan</p>
          <p className="font-display text-2xl font-extrabold tracking-[-0.03em]">{planName(business.plan)}</p>
          <p className="mt-1 text-sm text-muted">
            {a.state === "trial" && `${a.daysLeft} day${a.daysLeft === 1 ? "" : "s"} of your free trial left. Pick a plan any time; you won't lose anything.`}
            {a.state === "ended" && `${business.agent_name || "Jo"} has stopped answering customers. Pick a plan to switch it back on.`}
            {a.state === "paid" &&
              (a.pastDue
                ? `Your last payment didn't go through. Update your card so ${business.agent_name || "Jo"} keeps answering.`
                : business.cancel_at_period_end && renews
                  ? `Cancelled. ${business.agent_name || "Jo"} keeps working until ${renews}.`
                  : renews
                    ? `Renews on ${renews}.`
                    : "Active.")}
          </p>
        </div>
        {business.stripe_customer_id && (
          <form action={openBillingPortal}>
            <SubmitButton pendingText="Opening Stripe…" className="btn-secondary">Card, invoices and cancelling</SubmitButton>
          </form>
        )}
      </section>

      <section>
        <h2 className="h2 mb-3">{paid ? "Change plan" : "Pick your plan"}</h2>
        <PlanPicker current={paid} />
        <PlanSmallPrint />
      </section>
    </div>
  );
}
