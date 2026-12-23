import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { pageUrl, productDescription } from "@/lib/business-page";
import { env } from "@/lib/env";
import { access, isSuspended, type BillingFields } from "@/lib/plans";
import { stripe, stripeV2 } from "@/lib/stripe";
import type { Business } from "@/lib/types";

/**
 * Deposits through Stripe Connect. Every charge is a direct charge on the
 * trader's own Stripe account: the money goes straight to them, they pay
 * Stripe's fees, and KAI-TEQ takes nothing and never holds it.
 */

export type ConnectRow = { business_id: string; account_id: string; charges_enabled: boolean; details_submitted: boolean };

/** Deposits come with Pro and Growth (and the trial). */
export function hasDeposits(b: BillingFields, now = new Date()): boolean {
  if (isSuspended(b)) return false;
  const a = access(b, now);
  return a.state === "trial" || (a.state === "paid" && a.plan !== "starter");
}

export async function connectAccountFor(db: SupabaseClient, businessId: string): Promise<ConnectRow | null> {
  const { data } = await db.from("stripe_connect_accounts").select("business_id, account_id, charges_enabled, details_submitted").eq("business_id", businessId).maybeSingle<ConnectRow>();
  return data;
}

type ForStripe = Pick<Business, "id" | "name"> & Partial<Pick<Business, "owner_name" | "owner_mobile" | "trade" | "work_mode" | "home_postcode" | "legal_type" | "company_name" | "company_number" | "slug" | "page_enabled">>;

/** A UK mobile as +44…, or null if it doesn't look like one (Stripe rejects bad numbers). */
export function ukPhone(raw: string | null | undefined): string | null {
  const d = (raw ?? "").replace(/[^\d+]/g, "");
  const e164 = d.startsWith("+") ? d : d.startsWith("44") ? `+${d}` : d.startsWith("0") ? `+44${d.slice(1)}` : "";
  return /^\+44\d{10}$/.test(e164) ? e164 : null;
}

/** What we ask Stripe for when creating a trader's account (Accounts v2), with what BoshUp! already knows filled in. */
export function newAccountRequest(business: ForStripe, email: string, prefill = true) {
  const base = {
    ...(email ? { contact_email: email } : {}),
    display_name: business.name,
    identity: { country: "GB" } as Record<string, unknown>,
    // Their own full Stripe dashboard; Stripe takes its fees from them and covers losses.
    dashboard: "full",
    defaults: { responsibilities: { fees_collector: "stripe", losses_collector: "stripe" } } as Record<string, unknown>,
    configuration: { merchant: { capabilities: { card_payments: { requested: true } } } },
    metadata: { business_id: business.id },
  };
  if (!prefill) return base;
  // Pre-fill so the trader mostly adds ID and bank details. Their page stands in for a website.
  const phone = ukPhone(business.owner_mobile);
  const site = business.slug && business.page_enabled !== false ? pageUrl(env.appUrl(), business.slug) : null;
  base.defaults = {
    ...base.defaults,
    currency: "gbp",
    locales: ["en-GB"],
    profile: { doing_business_as: business.name, product_description: productDescription(business), ...(site ? { business_url: site } : {}) },
  };
  if (business.legal_type === "sole_trader") {
    base.identity = {
      country: "GB",
      entity_type: "individual",
      individual: { ...(business.owner_name ? { given_name: business.owner_name.split(" ")[0] } : {}), ...(email ? { email } : {}), ...(phone ? { phone } : {}) },
    };
  } else if (business.legal_type === "limited") {
    base.identity = {
      country: "GB",
      entity_type: "company",
      business_details: {
        registered_name: business.company_name || business.name,
        ...(business.company_number ? { id_numbers: [{ type: "gb_crn", value: business.company_number }] } : {}),
        ...(phone ? { phone } : {}),
      },
    };
  }
  return base;
}

/** The trader's Stripe account, created the first time (UK, their own full Stripe dashboard). */
async function ensureAccount(db: SupabaseClient, business: Business, email: string): Promise<string> {
  const existing = await connectAccountFor(db, business.id);
  if (existing) return existing.account_id;
  let account: { id: string };
  try {
    account = await stripeV2<{ id: string }>("POST", "core/accounts", newAccountRequest(business, email), `connect-account-v2-${business.id}`);
  } catch (err) {
    // If Stripe doesn't like something we pre-filled, start without it: the trader fills it in.
    console.warn("Pre-filled Stripe account refused, trying without", err);
    account = await stripeV2<{ id: string }>("POST", "core/accounts", newAccountRequest(business, email, false), `connect-account-v2-plain-${business.id}`);
  }
  await db.from("stripe_connect_accounts").insert({ business_id: business.id, account_id: account.id });
  return account.id;
}

/** A Stripe page where the trader sets up (or finishes setting up) their account. */
export async function onboardingLink(db: SupabaseClient, business: Business, email: string): Promise<string> {
  const accountId = await ensureAccount(db, business, email);
  const base = `${env.appUrl()}/app/settings/services`;
  const refresh_url = `${base}?stripe=retry`;
  const return_url = `${base}?stripe=done`;
  try {
    const link = await stripeV2<{ url: string }>("POST", "core/account_links", {
      account: accountId,
      use_case: { type: "account_onboarding", account_onboarding: { refresh_url, return_url } },
    });
    return link.url;
  } catch (err) {
    // Accounts made the old way (v1, sandbox testing) still use the v1 link.
    console.warn("v2 account link failed, trying v1", err);
    const link = await stripe<{ url: string }>("POST", "account_links", { account: accountId, type: "account_onboarding", refresh_url, return_url });
    return link.url;
  }
}

/** Ask Stripe whether the account can take payments yet, and remember it. (v1 read works for v2 accounts too.) */
export async function refreshAccount(db: SupabaseClient, businessId: string): Promise<ConnectRow | null> {
  const row = await connectAccountFor(db, businessId);
  if (!row) return null;
  const acct = await stripe<{ id: string; charges_enabled?: boolean; details_submitted?: boolean }>("GET", `accounts/${row.account_id}`);
  const next = { charges_enabled: Boolean(acct.charges_enabled), details_submitted: Boolean(acct.details_submitted), updated_at: new Date().toISOString() };
  await db.from("stripe_connect_accounts").update(next).eq("business_id", businessId);
  return { ...row, ...next };
}

/** A link to the trader's own Stripe dashboard. */
export async function stripeDashboardUrl(): Promise<string> {
  return "https://dashboard.stripe.com/";
}

/**
 * A payment link for a booking's deposit, on the trader's own account.
 * Returns null when deposits aren't switched on for this business.
 */
export async function createDepositLink(
  db: SupabaseClient,
  business: Business,
  booking: { id: string; starts_at: string },
  service: { name: string; deposit_pence: number; pay_in_full?: boolean },
): Promise<string | null> {
  if (!env.stripeConfigured() || service.deposit_pence <= 0 || !hasDeposits(business)) return null;
  const acct = await connectAccountFor(db, business.id);
  if (!acct?.charges_enabled) return null;
  const when = new Date(booking.starts_at).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: business.timezone });
  const session = await stripe<{ id: string; url: string }>(
    "POST",
    "checkout/sessions",
    {
      mode: "payment",
      line_items: [{ quantity: 1, price_data: { currency: "gbp", unit_amount: service.deposit_pence, product_data: { name: `${service.pay_in_full ? "Payment" : "Deposit"}: ${service.name}, ${when}` } } }],
      payment_intent_data: { description: `${service.pay_in_full ? "Payment" : "Deposit"} for ${service.name} with ${business.name}`, metadata: { booking_id: booking.id, business_id: business.id } },
      metadata: { booking_id: booking.id, business_id: business.id, kind: "boshup_deposit" },
      success_url: `${env.appUrl()}/paid?b=${booking.id}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${env.appUrl()}/paid?b=${booking.id}&cancelled=1`,
      expires_at: Math.floor(Date.now() / 1000) + 23 * 3600,
    },
    `deposit-${booking.id}`,
    acct.account_id,
  );
  await db.from("bookings").update({ deposit_pence: service.deposit_pence, deposit_session_id: session.id, deposit_url: session.url, deposit_status: "requested" }).eq("id", booking.id);
  return session.url;
}

type SessionState = { id: string; payment_status?: string; payment_intent?: string | null; metadata?: Record<string, string> };

/**
 * The booking is off: close its unpaid deposit link so nobody pays for a job
 * that isn't happening. If they paid a moment ago, that's recorded instead.
 */
export async function closeDepositLink(db: SupabaseClient, bookingId: string): Promise<void> {
  const { data: b } = await db.from("bookings").select("id, business_id, deposit_session_id, deposit_status").eq("id", bookingId).maybeSingle<{ id: string; business_id: string; deposit_session_id: string | null; deposit_status: string }>();
  if (!b?.deposit_session_id || b.deposit_status !== "requested" || !env.stripeConfigured()) return;
  const acct = await connectAccountFor(db, b.business_id);
  if (!acct) return;
  try {
    await stripe("POST", `checkout/sessions/${b.deposit_session_id}/expire`, {}, undefined, acct.account_id);
    await db.from("bookings").update({ deposit_status: "none" }).eq("id", b.id).eq("deposit_status", "requested");
  } catch {
    // Stripe won't close a link that's been paid or has already run out.
    await settleDeposit(db, b.id).catch((err) => console.error("Deposit check failed", b.id, err));
  }
}

/** Mark a deposit paid if Stripe says so. Safe to call more than once. Returns true when it's paid. */
export async function settleDeposit(db: SupabaseClient, bookingId: string, sessionId?: string | null): Promise<boolean> {
  const { data: b } = await db.from("bookings").select("id, business_id, deposit_session_id, deposit_status").eq("id", bookingId).maybeSingle<{ id: string; business_id: string; deposit_session_id: string | null; deposit_status: string }>();
  if (!b?.deposit_session_id) return false;
  if (b.deposit_status === "paid") return true;
  // Refunded stays refunded: Stripe still calls the original checkout "paid".
  if (b.deposit_status === "refunded") return false;
  if (sessionId && sessionId !== b.deposit_session_id) return false;
  const acct = await connectAccountFor(db, b.business_id);
  if (!acct) return false;
  const s = await stripe<SessionState>("GET", `checkout/sessions/${b.deposit_session_id}`, {}, undefined, acct.account_id);
  if (s.payment_status !== "paid") return false;
  await markPaid(db, b.id, typeof s.payment_intent === "string" ? s.payment_intent : null);
  return true;
}

async function markPaid(db: SupabaseClient, bookingId: string, paymentIntent: string | null) {
  const { data } = await db
    .from("bookings")
    .update({ deposit_status: "paid", deposit_paid_at: new Date().toISOString(), deposit_payment_intent: paymentIntent })
    .eq("id", bookingId)
    .in("deposit_status", ["none", "requested"])
    .select("id, business_id, status, deposit_pence, deposit_full, services(name), customers(name)")
    .maybeSingle<{ id: string; business_id: string; status: string; deposit_pence: number | null; deposit_full: boolean | null; services: { name: string } | null; customers: { name: string | null } | null }>();
  if (!data) return; // already marked
  const { data: business } = await db.from("businesses").select("*").eq("id", data.business_id).maybeSingle<Business>();
  if (!business) return;
  const { alertOwner } = await import("@/lib/owner-alert");
  await alertOwner(db, business, {
    title: data.status === "cancelled" ? "Paid for a cancelled booking" : data.deposit_full ? "Paid in full" : "Deposit paid",
    body: `${data.customers?.name ?? "A customer"} paid £${((data.deposit_pence ?? 0) / 100).toFixed(2)} for ${data.services?.name ?? "their booking"}. ${data.status === "cancelled" ? "The booking was cancelled, so refund it: Diary, Show cancelled." : "It's in your Stripe account."}`,
    url: "/app/diary",
    tag: `deposit-${data.id}`,
  }).catch((err) => console.error("Deposit alert failed", err));
}

/** From the Connect webhook: a deposit checkout finished. */
export async function depositSessionCompleted(db: SupabaseClient, s: SessionState) {
  const bookingId = s.metadata?.booking_id;
  if (!bookingId || s.metadata?.kind !== "boshup_deposit" || s.payment_status !== "paid") return;
  const { data: b } = await db.from("bookings").select("deposit_session_id").eq("id", bookingId).maybeSingle<{ deposit_session_id: string | null }>();
  if (b?.deposit_session_id !== s.id) return;
  await markPaid(db, bookingId, typeof s.payment_intent === "string" ? s.payment_intent : null);
}

/** Give the deposit back, from the trader's own account. */
export async function refundDeposit(db: SupabaseClient, businessId: string, bookingId: string): Promise<{ ok: boolean; error?: string }> {
  const { data: b } = await db.from("bookings").select("id, deposit_status, deposit_payment_intent").eq("id", bookingId).eq("business_id", businessId).maybeSingle<{ id: string; deposit_status: string; deposit_payment_intent: string | null }>();
  if (!b || b.deposit_status !== "paid" || !b.deposit_payment_intent) return { ok: false, error: "There's no paid deposit on this booking." };
  const acct = await connectAccountFor(db, businessId);
  if (!acct) return { ok: false, error: "Stripe isn't connected." };
  await stripe("POST", "refunds", { payment_intent: b.deposit_payment_intent }, `refund-${b.id}`, acct.account_id);
  await db.from("bookings").update({ deposit_status: "refunded" }).eq("id", b.id);
  return { ok: true };
}
