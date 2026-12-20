import { depositSessionCompleted } from "@/lib/deposits";
import { env } from "@/lib/env";
import { jobPaymentSessionCompleted } from "@/lib/job-payments";
import { verifyStripeSignature } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type Event = { id: string; type: string; account?: string; data: { object: Record<string, unknown> & { id: string } } };

/**
 * Events from traders' own Stripe accounts (Stripe > Developers > Webhooks >
 * "Events on connected accounts"). Marks deposits paid even if the customer
 * closes the page before it loads, and the same for payments after the job. Optional: the /paid page also checks.
 */
export async function POST(request: Request) {
  const secret = env.stripeConnectWebhookSecret();
  if (!secret) return new Response("Not set up", { status: 404 });
  const raw = await request.text();
  if (!verifyStripeSignature(raw, request.headers.get("stripe-signature"), secret)) return new Response("Invalid signature", { status: 400 });
  const event = JSON.parse(raw) as Event;
  const db = createAdminClient();

  const { data: seen } = await db.from("stripe_events").select("id").eq("id", event.id).maybeSingle();
  if (seen) return Response.json({ received: true, duplicate: true });
  try {
    if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
      await depositSessionCompleted(db, event.data.object as never);
      await jobPaymentSessionCompleted(db, event.data.object as never);
    } else if (event.type === "account.updated" && event.account) {
      const o = event.data.object as { charges_enabled?: boolean; details_submitted?: boolean };
      await db
        .from("stripe_connect_accounts")
        .update({ charges_enabled: Boolean(o.charges_enabled), details_submitted: Boolean(o.details_submitted), updated_at: new Date().toISOString() })
        .eq("account_id", event.account);
    }
  } catch (err) {
    console.error("Connect webhook failed", event.type, err);
    return new Response("Failed", { status: 500 });
  }
  await db.from("stripe_events").insert({ id: event.id, type: event.type });
  return Response.json({ received: true });
}
