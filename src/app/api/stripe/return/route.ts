import { NextResponse, type NextRequest } from "next/server";
import { requireBusiness } from "@/lib/auth";
import { syncCheckoutSession } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * Stripe Checkout sends the owner back here. Apply the new plan straight away
 * (rather than wait for the webhook), so the app opens up again at once.
 */
export async function GET(request: NextRequest) {
  const { business } = await requireBusiness();
  const sessionId = request.nextUrl.searchParams.get("session_id") ?? "";
  const ok = await syncCheckoutSession(createAdminClient(), sessionId, business.id).catch((err) => {
    console.error("Checkout return sync failed", err);
    return false;
  });
  const to = request.nextUrl.clone();
  to.pathname = "/app/settings/billing";
  to.search = ok ? "?joined=1" : "";
  return NextResponse.redirect(to);
}
