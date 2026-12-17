"use server";
import { redirect } from "next/navigation";
import { requireBusiness } from "@/lib/auth";
import { env } from "@/lib/env";
import { isPaidPlan, isSuspended } from "@/lib/plans";
import { billingPortalUrl, startCheckout } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";

/** Pick a plan: off to Stripe Checkout, or to Stripe's billing page if they already pay. */
export async function choosePlan(form: FormData) {
  const { business, email } = await requireBusiness();
  if (isSuspended(business)) redirect("/app");
  const plan = form.get("plan");
  if (!isPaidPlan(plan)) redirect("/app/settings/billing?error=plan");
  if (!env.stripeConfigured()) redirect("/app/settings/billing?error=not_ready");
  let url: string;
  try {
    url =
      business.stripe_subscription_id && business.plan !== "cancelled" && business.stripe_customer_id
        ? await billingPortalUrl(business.stripe_customer_id)
        : await startCheckout(createAdminClient(), business, email, plan);
  } catch (err) {
    console.error("Checkout failed", err);
    redirect("/app/settings/billing?error=stripe");
  }
  redirect(url);
}

/** Change card, switch plan, download invoices or cancel, on Stripe's own page. */
export async function openBillingPortal() {
  const { business } = await requireBusiness();
  if (!business.stripe_customer_id || !env.stripeConfigured()) redirect("/app/settings/billing");
  let url: string;
  try {
    url = await billingPortalUrl(business.stripe_customer_id);
  } catch (err) {
    console.error("Billing portal failed", err);
    redirect("/app/settings/billing?error=stripe");
  }
  redirect(url);
}
