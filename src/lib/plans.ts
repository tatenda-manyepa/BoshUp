/**
 * BoshUp! plans and who can use BoshUp! right now. Kept free of server code so
 * it can be unit tested and used in client components.
 *
 * Flat monthly prices, no extra charges on any plan. Every trade on every plan.
 */
import type { Plan } from "./types";

export type PaidPlan = "starter" | "pro" | "growth";

export const TRIAL_DAYS = 7;

export const PLANS: { id: PaidPlan; name: string; pence: number; tagline: string; blurb: string; features: string[]; popular?: boolean }[] = [
  // Same words as the pricing on the product site (index.html): keep the two in step.
  {
    id: "starter",
    name: "Starter",
    pence: 2900,
    tagline: "I'm losing jobs.",
    blurb: "Books jobs on WhatsApp, sends quotes from photos and takes deposits. One extra job could cover the month.",
    features: ["WhatsApp booking assistant", "Missed-call text-back", "BoshUp! app and diary", "JobQuote: photo-to-quote", "JobPay: deposits and payment links", "Pass jobs on to other tradespeople", "Booking page: a link to share, not a website", "One-page trade website with booking", "Business email and hosting", "Set up in about 15 minutes"],
  },
  {
    id: "pro",
    name: "Pro",
    pence: 5900,
    tagline: "I'm too busy to keep up.",
    blurb: "Answers calls, chases payments, asks for reviews and gives you an assistant in the app.",
    popular: true,
    features: [
      "Everything in Starter",
      "AI answers your calls: 200 minutes a month",
      "JobReviews: feedback and Google review requests",
      "Automatic payment reminders",
      "Pre-job checklist on your phone",
      "Your own assistant in the app",
      "JobBrief: your Monday summary",
      "Multi-page website",
    ],
  },
  {
    id: "growth",
    name: "Growth",
    pence: 9900,
    tagline: "I want to grow.",
    blurb: "Adds Penny and Frank, a team and social posts.",
    features: [
      "Everything in Pro",
      "AI answers your calls: 500 minutes a month",
      "JobShow: up to 8 social posts a month",
      "The Gaffer: your AI growth guy",
      "The Books: your AI money whizz",
      "Your team: their own logins and diaries",
      "Weekly priorities in your Monday Brief",
      "Accounting and bank connections",
    ],
  },
];

export function planName(plan: Plan | string | null | undefined): string {
  if (plan === "trial") return "Free trial";
  if (plan === "cancelled") return "No plan";
  return PLANS.find((p) => p.id === plan)?.name ?? "Free trial";
}

export function isPaidPlan(value: unknown): value is PaidPlan {
  return value === "starter" || value === "pro" || value === "growth";
}

/** Stripe price lookup keys: prices are found (or created once) by these. */
export const priceLookupKey = (plan: PaidPlan) => `boshup_${plan}_monthly`;

export function planFromLookupKey(key: string | null | undefined): PaidPlan | null {
  const m = /^boshup_(starter|pro|growth)_monthly$/.exec(key ?? "");
  return m ? (m[1] as PaidPlan) : null;
}

export type Access =
  | { state: "trial"; daysLeft: number; endsAt: Date }
  | { state: "paid"; plan: PaidPlan; pastDue: boolean }
  | { state: "ended"; reason: "trial_over" | "cancelled" };

export type BillingFields = {
  plan: Plan;
  created_at: string;
  subscription_status?: string | null;
  /** Set only by KAI-TEQ (migration 0006). */
  whatsapp_off_at?: string | null;
  suspended_at?: string | null;
};

/** KAI-TEQ has suspended the whole account (terms of service). */
export function isSuspended(b: Pick<BillingFields, "suspended_at">): boolean {
  return Boolean(b.suspended_at);
}

/** KAI-TEQ has switched off BoshUp! on this business's WhatsApp (or suspended it). */
export function whatsappSwitchedOff(b: Pick<BillingFields, "whatsapp_off_at" | "suspended_at">): boolean {
  return Boolean(b.whatsapp_off_at || b.suspended_at);
}

/**
 * Can this business use BoshUp!? The 7-day trial counts from sign-up. Once it
 * ends without a plan, BoshUp! stops replying to customers and the app shows
 * only the plan picker (decided 10 Dec 2026: no grace period).
 * Stripe keeps retrying a failed card for a while ("past_due"); BoshUp! keeps
 * working then, and the app asks the owner to update their card.
 */
export function access(b: BillingFields, now = new Date()): Access {
  if (isPaidPlan(b.plan)) return { state: "paid", plan: b.plan, pastDue: b.subscription_status === "past_due" };
  if (b.plan === "cancelled") return { state: "ended", reason: "cancelled" };
  const endsAt = new Date(Date.parse(b.created_at) + TRIAL_DAYS * 86_400_000);
  const msLeft = endsAt.getTime() - now.getTime();
  if (msLeft <= 0) return { state: "ended", reason: "trial_over" };
  return { state: "trial", daysLeft: Math.ceil(msLeft / 86_400_000), endsAt };
}

/**
 * BoshUp! answers customers and sends reminders only while this is true:
 * the business has a trial or plan, and KAI-TEQ hasn't switched it off.
 */
export function canAnswerCustomers(b: BillingFields, now = new Date()): boolean {
  if (whatsappSwitchedOff(b)) return false;
  return access(b, now).state !== "ended";
}

/** Comes with every plan and the free trial (JobQuote, payment links, deposits, passing jobs on). */
export function hasAnyPlan(b: BillingFields, now = new Date()): boolean {
  return !isSuspended(b) && access(b, now).state !== "ended";
}

/**
 * Comes with Pro and Growth, and with the free trial so everyone can try it:
 * the pre-job checklist, feedback and Google reviews, aftercare, and automatic
 * payment reminders.
 */
export function hasPro(b: BillingFields, now = new Date()): boolean {
  if (isSuspended(b)) return false;
  const a = access(b, now);
  return a.state === "trial" || (a.state === "paid" && a.plan !== "starter");
}

/** Jo inside the app (the owner's assistant) is part of Pro. Starter keeps Jo on WhatsApp only. */
export function hasOwnerJo(b: BillingFields, now = new Date()): boolean {
  return hasPro(b, now);
}

/** The Books and The Gaffer, the advisors, come with Growth (and the free trial, so everyone can see them). */
export function hasAdvisors(b: BillingFields, now = new Date()): boolean {
  if (isSuspended(b)) return false;
  const a = access(b, now);
  return a.state === "trial" || (a.state === "paid" && a.plan === "growth");
}

/** The plan a Stripe subscription status leaves the business on. */
export function planForSubscription(status: string, plan: PaidPlan | null): Plan {
  if (!plan) return "cancelled";
  return ["active", "trialing", "past_due"].includes(status) ? plan : "cancelled";
}

export const fmtPounds = (pence: number) => `£${(pence / 100).toFixed(pence % 100 ? 2 : 0)}`;
