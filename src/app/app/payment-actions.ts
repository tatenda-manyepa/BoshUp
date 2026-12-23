"use server";
import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/auth";
import { connectAccountFor } from "@/lib/deposits";
import { env } from "@/lib/env";
import { AlreadyPaidError, hasPayments, paymentShareLink, recordJobPaid, requestJobPayment } from "@/lib/job-payments";
import { parsePounds, poundsExact } from "@/lib/payment-rules";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ActionResult } from "./actions";

export type GetPaidResult = ActionResult & { share?: string | null; link?: string };

async function ownJob(id: string) {
  const ctx = await requireOwner();
  // RLS limits this to the owner's business.
  const { data } = await ctx.supabase.from("bookings").select("id, status, customers(name, phone), services(name)").eq("id", id).maybeSingle<{ id: string; status: string; customers: { name: string | null; phone: string | null } | null; services: { name: string } | null }>();
  return { ...ctx, job: data };
}

/** Job done: send the customer a payment link for this amount. */
export async function sendPaymentLink(id: string, amount: string): Promise<GetPaidResult> {
  const { business, job } = await ownJob(id);
  if (!job) return { ok: false, error: "Booking not found." };
  if (job.status === "cancelled") return { ok: false, error: "This booking was cancelled." };
  const pence = parsePounds(amount);
  if (!pence) return { ok: false, error: "Enter the amount to pay, e.g. 120 or 120.50 (at least 30p)." };
  if (!env.stripeConfigured() || !hasPayments(business)) return { ok: false, error: "Card payments aren't available." };
  const db = createAdminClient();
  const acct = await connectAccountFor(db, business.id);
  if (!acct?.charges_enabled) return { ok: false, error: "Connect Stripe first, in Settings › Services." };
  try {
    const r = await requestJobPayment(db, business, id, pence);
    revalidatePath("/app", "layout");
    const who = job.customers?.name?.split(" ")[0] || "the customer";
    if (r.sent === "sent") return { ok: true, message: `${business.agent_name || "Jo"} sent ${who} a payment link for ${poundsExact(pence)}.`, link: r.link };
    const share = paymentShareLink(job.customers?.phone ?? null, { customerName: job.customers?.name ?? null, businessName: business.name, service: job.services?.name ?? "job", amountPence: pence, link: r.link });
    return { ok: true, message: "WhatsApp couldn't send it from your business number, so send it yourself:", share, link: r.link };
  } catch (err) {
    if (err instanceof AlreadyPaidError) {
      revalidatePath("/app", "layout");
      return { ok: false, error: "They've already paid for this by card, so there's nothing to send." };
    }
    console.error("Payment request failed", id, err);
    return { ok: false, error: "Couldn't set up the payment. Try again in a moment." };
  }
}

/** Job done and paid another way: cash, bank transfer or other. */
export async function markJobPaid(id: string, amount: string, method: "cash" | "bank" | "other"): Promise<GetPaidResult> {
  const { business, job } = await ownJob(id);
  if (!job) return { ok: false, error: "Booking not found." };
  const pence = parsePounds(amount);
  if (!pence) return { ok: false, error: "Enter the amount paid, e.g. 120 or 120.50." };
  if (!["cash", "bank", "other"].includes(method)) return { ok: false, error: "Pick how they paid." };
  try {
    await recordJobPaid(createAdminClient(), business.id, id, pence, method);
  } catch (err) {
    if (err instanceof AlreadyPaidError) {
      revalidatePath("/app", "layout");
      return { ok: false, error: "They've already paid for this by card. Don't take the money twice." };
    }
    console.error("Recording a payment failed", id, err);
    return { ok: false, error: "Couldn't save that. Try again in a moment." };
  }
  revalidatePath("/app", "layout");
  return { ok: true, message: `Marked as paid, ${poundsExact(pence)}.` };
}
