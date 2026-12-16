import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Logo } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { findTrade, type Trade } from "@/lib/trades";
import { Wizard } from "./wizard";

export const metadata: Metadata = { title: "Set up BoshUp!" };

export default async function OnboardingPage() {
  const { supabase, userId } = await requireUser();
  const { data: membership } = await supabase.from("business_members").select("business_id").eq("user_id", userId).limit(1).maybeSingle();
  if (membership) redirect("/app");

  // Trades people added that we've approved appear in the list for everyone.
  const { data: approved } = await createAdminClient().from("trade_suggestions").select("name").eq("approved", true).order("times_used", { ascending: false }).limit(300);
  const extraTrades: Trade[] = (approved ?? [])
    .filter((r) => !findTrade(r.name))
    .map((r) => ({ name: r.name, template: "trade_general", group: "Added by tradespeople" }));

  return (
    <main className="min-h-screen px-4 py-8">
      <div className="mx-auto mb-8 flex max-w-2xl items-center justify-between">
        <Logo />
        <span className="chip bg-sun-50 py-1 text-amber-900 ring-1 ring-sun-500/50">About 5 minutes</span>
      </div>
      <Wizard defaultName="" extraTrades={extraTrades} mobileCode={env.mobileCodeAtSignup()} companyLookup={Boolean(env.companiesHouseKey())} />
    </main>
  );
}
