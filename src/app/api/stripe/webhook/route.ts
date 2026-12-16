import { env } from "@/lib/env";
import { applySubscription, fetchSubscription, verifyStripeSignature } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type Event = { id: string; type: string; data: { object: Record<string, unknown> & { id: string } } };

/**
 * Stripe tells us when a plan starts, changes, fails to renew or is cancelled.
 * Add this URL in Stripe > Developers > Webhooks (see SETUP.md).
 */
export async function POST(request: Request) {
  const raw = await request.text();
  if (!verifyStripeSignature(raw, request.headers.get("stripe-signature"), env.stripeWebhookSecret())) {
    return new Response("Invalid signature", { status: 400 });
  }
  const event = JSON.parse(raw) as Event;
  const db = createAdminClient();

  const { data: seen } = await db.from("stripe_events").select("id").eq("id", event.id).maybeSingle();
  if (seen) return Response.json({ received: true, duplicate: true });

  try {
    const obj = event.data.object;
    switch (event.type) {
      case "checkout.session.completed":
        if (typeof obj.subscription === "string") await applySubscription(db, await fetchSubscription(obj.subscription));
        break;
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
      case "customer.subscription.paused":
      case "customer.subscription.resumed":
        // Fetch the latest state: events can arrive out of order.
        await applySubscription(db, await fetchSubscription(obj.id));
        break;
      case "invoice.payment_failed":
      case "invoice.paid": {
        const sub = (obj.subscription as string | undefined) ?? ((obj.parent as { subscription_details?: { subscription?: string } } | undefined)?.subscription_details?.subscription);
        if (sub) await applySubscription(db, await fetchSubscription(sub));
        break;
      }
    }
  } catch (err) {
    console.error("Stripe webhook failed", event.type, err);
    return new Response("Failed", { status: 500 }); // Stripe retries
  }

  await db.from("stripe_events").insert({ id: event.id, type: event.type });
  return Response.json({ received: true });
}
