"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/auth";
import { onboardingLink, refundDeposit } from "@/lib/deposits";
import { hasPayments } from "@/lib/job-payments";
import { env } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ActionResult } from "./actions";

/** Send the owner to Stripe to set up (or finish) their own account. */
export async function connectStripe(): Promise<void> {
  const { business, email } = await requireOwner();
  if (!env.stripeConfigured() || !hasPayments(business)) redirect("/app/settings/services?stripe=unavailable");
  let url: string;
  try {
    url = await onboardingLink(createAdminClient(), business, email);
  } catch (err) {
    console.error("Stripe Connect link failed", err);
    const why = err instanceof Error ? err.message.slice(0, 300) : "";
    redirect(`/app/settings/services?stripe=error${why ? `&why=${encodeURIComponent(why)}` : ""}`);
  }
  redirect(url);
}

export async function refundBookingDeposit(id: string): Promise<ActionResult> {
  const { business } = await requireOwner();
  try {
    const r = await refundDeposit(createAdminClient(), business.id, id);
    if (!r.ok) return { ok: false, error: r.error ?? "Couldn't refund." };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Couldn't refund." };
  }
  revalidatePath("/app/diary");
  return { ok: true, message: "Refunded. The customer gets it back in 5 to 10 days." };
}
