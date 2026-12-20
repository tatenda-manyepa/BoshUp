import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { checkoutForToken } from "@/lib/job-payments";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * The payment link customers get on WhatsApp. It never expires: each visit
 * goes to Stripe's checkout on the trader's own account (or the thank-you
 * page once it's paid).
 */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const base = env.appUrl();
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return NextResponse.redirect(`${base}/paid?k=job&missing=1`, 303);
  try {
    const next = await checkoutForToken(createAdminClient(), token);
    if (!next) return NextResponse.redirect(`${base}/paid?k=job&missing=1`, 303);
    if ("paid" in next) return NextResponse.redirect(`${base}/paid?b=${next.paid}&k=job`, 303);
    return NextResponse.redirect(next.url, 303);
  } catch (err) {
    console.error("Pay link failed", err);
    return NextResponse.redirect(`${base}/paid?k=job&missing=1`, 303);
  }
}
