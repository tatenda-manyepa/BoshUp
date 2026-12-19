import type { Metadata } from "next";
import { Logo } from "@/components/ui";
import { settleDeposit } from "@/lib/deposits";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Deposit", robots: { index: false, follow: false } };

/** Where a customer lands after paying (or not paying) a deposit. */
export default async function PaidPage({ searchParams }: PageProps<"/paid">) {
  const { b, session_id, cancelled } = await searchParams;
  const bookingId = typeof b === "string" && /^[0-9a-f-]{36}$/i.test(b) ? b : null;
  const db = createAdminClient();
  let paid = false;
  let business: string | null = null;
  if (bookingId) {
    if (!cancelled) paid = await settleDeposit(db, bookingId, typeof session_id === "string" ? session_id : null).catch(() => false);
    const { data } = await db.from("bookings").select("deposit_status, businesses(name)").eq("id", bookingId).maybeSingle<{ deposit_status: string; businesses: { name: string } | null }>();
    business = data?.businesses?.name ?? null;
    paid = paid || data?.deposit_status === "paid";
  }
  return (
    <main className="mx-auto max-w-xl px-4 py-8 md:py-12">
      <Logo />
      <div className="card mt-8 animate-rise p-6 text-center md:p-8">
        {paid ? (
          <>
            <p className="text-4xl" aria-hidden="true">✓</p>
            <h1 className="h1 mt-2 text-2xl">Deposit paid, thank you</h1>
            <p className="mt-2 text-sm text-muted">{business ? `${business} has` : "The business has"} been told. You can close this page and carry on in WhatsApp.</p>
          </>
        ) : cancelled ? (
          <>
            <h1 className="h1 text-2xl">No payment taken</h1>
            <p className="mt-2 text-sm text-muted">You can use the same link from the WhatsApp chat to pay later, or reply there if you have a question.</p>
          </>
        ) : (
          <>
            <h1 className="h1 text-2xl">Checking your payment…</h1>
            <p className="mt-2 text-sm text-muted">If you&apos;ve paid, it can take a moment to show. You&apos;ll get a receipt by email from Stripe.</p>
          </>
        )}
      </div>
      <p className="mt-6 text-center text-xs text-muted">Payments go straight to {business ?? "the business"} through Stripe. BoshUp! never holds your money.</p>
    </main>
  );
}
