import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import { planForSubscription, planFromLookupKey, PLANS, priceLookupKey, type PaidPlan } from "@/lib/plans";

/**
 * Stripe billing over its REST API (no SDK, so no new dependency).
 * Prices are found by lookup key and created on first use, so the only Stripe
 * set-up is the secret key and the webhook.
 */

type StripeObject = Record<string, unknown> & { id: string };

export class StripeError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
  }
}

/** Stripe's form encoding: nested objects and arrays become a[b][0]=… */
function encode(params: Record<string, unknown>, prefix = "", out = new URLSearchParams()) {
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    const name = prefix ? `${prefix}[${key}]` : key;
    if (Array.isArray(value)) {
      value.forEach((v, i) => {
        if (v !== null && typeof v === "object") encode(v as Record<string, unknown>, `${name}[${i}]`, out);
        else out.append(`${name}[${i}]`, String(v));
      });
    } else if (typeof value === "object") encode(value as Record<string, unknown>, name, out);
    else out.append(name, String(value));
  }
  return out;
}

export async function stripe<T = StripeObject>(method: "GET" | "POST", path: string, params: Record<string, unknown> = {}, idempotencyKey?: string, account?: string): Promise<T> {
  const body = encode(params);
  const url = `https://api.stripe.com/v1/${path}${method === "GET" && body.size ? `?${body}` : ""}`;
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${env.stripeSecretKey()}`,
      ...(method === "POST" ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      // Stripe Connect: act on the trader's own account (direct charges).
      ...(account ? { "Stripe-Account": account } : {}),
    },
    body: method === "POST" ? body : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await res.json().catch(() => ({}))) as { error?: { message?: string } } & T;
  if (!res.ok || json.error) throw new StripeError(json.error?.message ?? `Stripe error ${res.status}`);
  return json;
}

/** The API version for Stripe's v2 endpoints (Accounts v2). v2 calls must name one. */
export const STRIPE_V2_VERSION = "2026-12-16.endive";

/**
 * Stripe's v2 API (JSON in and out), used for connected accounts.
 * GET params go in the query string, arrays as include[0]=…
 */
export async function stripeV2<T = StripeObject>(method: "GET" | "POST", path: string, params: Record<string, unknown> = {}, idempotencyKey?: string): Promise<T> {
  const query = method === "GET" ? encode(params) : null;
  const url = `https://api.stripe.com/v2/${path}${query && query.size ? `?${query}` : ""}`;
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${env.stripeSecretKey()}`,
      "Stripe-Version": STRIPE_V2_VERSION,
      ...(method === "POST" ? { "Content-Type": "application/json" } : {}),
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body: method === "POST" ? JSON.stringify(params) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: string } } & T;
  if (!res.ok || json.error) throw new StripeError(json.error?.message ?? `Stripe error ${res.status}`, json.error?.code);
  return json;
}

/** The monthly price for a plan, creating the product and price the first time. */
export async function priceIdFor(plan: PaidPlan): Promise<string> {
  const key = priceLookupKey(plan);
  const found = await stripe<{ data: StripeObject[] }>("GET", "prices", { lookup_keys: [key], active: true, limit: 1 });
  if (found.data[0]) return found.data[0].id;
  const info = PLANS.find((p) => p.id === plan)!;
  const price = await stripe(
    "POST",
    "prices",
    {
      currency: "gbp",
      unit_amount: info.pence,
      recurring: { interval: "month" },
      lookup_key: key,
      product_data: { name: `BoshUp! ${info.name}` },
    },
    `create-price-${key}-${info.pence}`,
  );
  return price.id;
}

type BusinessForBilling = { id: string; name: string; stripe_customer_id?: string | null };

async function customerFor(db: SupabaseClient, business: BusinessForBilling, email: string): Promise<string> {
  if (business.stripe_customer_id) return business.stripe_customer_id;
  const customer = await stripe(
    "POST",
    "customers",
    { email: email || undefined, name: business.name, metadata: { business_id: business.id } },
    `customer-${business.id}`,
  );
  await db.from("businesses").update({ stripe_customer_id: customer.id }).eq("id", business.id);
  return customer.id;
}

/** A Stripe Checkout page for the chosen plan. Returns its URL. */
export async function startCheckout(db: SupabaseClient, business: BusinessForBilling, email: string, plan: PaidPlan): Promise<string> {
  const [customer, price] = await Promise.all([customerFor(db, business, email), priceIdFor(plan)]);
  const appUrl = env.appUrl();
  const session = await stripe<StripeObject & { url: string }>("POST", "checkout/sessions", {
    mode: "subscription",
    customer,
    client_reference_id: business.id,
    line_items: [{ price, quantity: 1 }],
    allow_promotion_codes: true,
    subscription_data: { metadata: { business_id: business.id } },
    metadata: { business_id: business.id, plan },
    success_url: `${appUrl}/api/stripe/return?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${appUrl}/app/settings/billing`,
  });
  return session.url;
}

/** Stripe's own page to change card, switch plan, see invoices or cancel. */
export async function billingPortalUrl(customerId: string): Promise<string> {
  const session = await stripe<StripeObject & { url: string }>("POST", "billing_portal/sessions", {
    customer: customerId,
    return_url: `${env.appUrl()}/app/settings/billing`,
  });
  return session.url;
}

type Subscription = StripeObject & {
  status: string;
  customer: string;
  cancel_at_period_end?: boolean;
  current_period_end?: number;
  metadata?: Record<string, string>;
  items?: { data?: { current_period_end?: number; price?: { lookup_key?: string | null } }[] };
};

/** Copy a subscription's state onto its business. Safe to call any number of times. */
export async function applySubscription(db: SupabaseClient, sub: Subscription) {
  // A checkout that was started but not paid for (e.g. the bank's check was abandoned) changes nothing.
  if (sub.status === "incomplete" || sub.status === "incomplete_expired") return;
  const businessId = sub.metadata?.business_id;
  if (!["active", "trialing", "past_due"].includes(sub.status)) {
    // News about an old plan must not end the one they're paying for now.
    const current = db.from("businesses").select("stripe_subscription_id, subscription_status");
    const { data: b } = await (businessId ? current.eq("id", businessId) : current.eq("stripe_customer_id", sub.customer)).maybeSingle<{ stripe_subscription_id: string | null; subscription_status: string | null }>();
    if (b?.stripe_subscription_id && b.stripe_subscription_id !== sub.id && ["active", "trialing", "past_due"].includes(b.subscription_status ?? "")) return;
  }
  const item = sub.items?.data?.[0];
  const plan = planFromLookupKey(item?.price?.lookup_key);
  const periodEnd = item?.current_period_end ?? sub.current_period_end;
  const update = {
    plan: planForSubscription(sub.status, plan),
    stripe_customer_id: sub.customer,
    stripe_subscription_id: sub.id,
    subscription_status: sub.status,
    cancel_at_period_end: Boolean(sub.cancel_at_period_end),
    current_period_end: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
  };
  const query = db.from("businesses").update(update);
  const { error } = businessId ? await query.eq("id", businessId) : await query.eq("stripe_customer_id", sub.customer);
  if (error) throw new Error(`Saving subscription failed: ${error.message}`);
}

export async function fetchSubscription(id: string): Promise<Subscription> {
  return stripe<Subscription>("GET", `subscriptions/${id}`);
}

/**
 * After Checkout, Stripe sends the owner back with the session id. Apply the
 * subscription straight away so they don't wait for the webhook.
 */
export async function syncCheckoutSession(db: SupabaseClient, sessionId: string, businessId: string): Promise<boolean> {
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return false;
  const session = await stripe<StripeObject & { client_reference_id?: string; subscription?: string | null; status?: string }>(
    "GET",
    `checkout/sessions/${sessionId}`,
  );
  if (session.client_reference_id !== businessId || !session.subscription || session.status !== "complete") return false;
  await applySubscription(db, await fetchSubscription(session.subscription));
  return true;
}

/** Check a webhook's Stripe-Signature header (HMAC-SHA256 of "timestamp.body"). */
export function verifyStripeSignature(body: string, header: string | null, secret: string, toleranceSeconds = 300, now = Date.now()): boolean {
  if (!header) return false;
  const parts = header.split(",").map((p) => p.split("=") as [string, string]);
  const t = parts.find(([k]) => k === "t")?.[1];
  const signatures = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!t || !signatures.length) return false;
  if (Math.abs(now / 1000 - Number(t)) > toleranceSeconds) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${body}`).digest();
  return signatures.some((sig) => {
    const given = Buffer.from(sig, "hex");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}
