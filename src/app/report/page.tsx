import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/ui";
import { createAdminClient } from "@/lib/supabase/admin";
import { LegalFooter } from "@/components/legal-footer";
import { ReportForm } from "./report-form";

export const metadata: Metadata = { title: "Report a business" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Public: anyone who dealt with a business using BoshUp! can report it to KAI-TEQ. */
export default async function ReportPage({ searchParams }: PageProps<"/report">) {
  const { b } = await searchParams;
  let business: { id: string; name: string } | null = null;
  if (typeof b === "string" && UUID.test(b)) {
    try {
      const { data } = await createAdminClient().from("businesses").select("id, name").eq("id", b).maybeSingle();
      business = data;
    } catch {
      business = null;
    }
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-8 md:py-12">
      <Link href="/"><Logo /></Link>
      <div className="mt-8 animate-rise">
        <p className="eyebrow mb-2">Trust and safety</p>
        <h1 className="h1">Report a business</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          BoshUp! is a booking assistant that independent businesses use on their own WhatsApp. If one of them has scammed you, taken money without doing the work, or treated you badly, tell us. We can switch off their BoshUp! and suspend their account.
        </p>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Each business is responsible for its own work and payments, so for a refund, contact the business or your bank. If anyone is in danger, call 999.
        </p>
      </div>
      <div className="card mt-6 animate-rise p-6 md:p-7">
        <ReportForm businessId={business?.id} businessName={business?.name} />
      </div>
      <LegalFooter />
    </main>
  );
}
