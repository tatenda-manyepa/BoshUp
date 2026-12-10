import Link from "next/link";
import { DateTime } from "luxon";
import { Logo } from "@/components/ui";
import { requireBusiness } from "@/lib/auth";
import { signOut } from "../(auth)/actions";
import { Nav } from "./nav";

const TRIAL_DAYS = 7;

/** The free trial runs for 7 days from sign-up. */
function trialText(createdAt: string): { text: string; ended: boolean } {
  const ends = DateTime.fromISO(createdAt).plus({ days: TRIAL_DAYS });
  const days = Math.ceil(ends.diffNow("days").days);
  if (days <= 0) return { text: "Your 7-day free trial has ended. Choose a plan to keep BoshUp! answering.", ended: true };
  return { text: `Free trial: ${days} day${days === 1 ? "" : "s"} left`, ended: false };
}

export default async function AppLayout({ children }: LayoutProps<"/app">) {
  const { supabase, business } = await requireBusiness();
  const [{ count: pending }, { count: handovers }] = await Promise.all([
    supabase.from("bookings").select("id", { count: "exact", head: true }).eq("business_id", business.id).eq("status", "pending"),
    supabase.from("handovers").select("id", { count: "exact", head: true }).eq("business_id", business.id).is("resolved_at", null),
  ]);
  const needsYou = (pending ?? 0) + (handovers ?? 0);

  return (
    <div className="mx-auto flex min-h-screen max-w-6xl gap-8 px-4 pb-28 pt-6 md:pb-10">
      <aside className="sticky top-6 hidden h-[calc(100vh-3rem)] w-56 shrink-0 flex-col rounded-[22px] bg-brand-700 p-4 text-white shadow-[0_30px_60px_-25px_rgba(6,15,31,0.45)] md:flex">
        <Link href="/app" className="px-2 pt-1"><Logo tone="dark" /></Link>
        <p className="mb-6 mt-3 truncate px-2 text-sm font-medium text-white/60">{business.name}</p>
        <Nav needsYou={needsYou} />
        <form action={signOut} className="mt-auto px-2 pb-1">
          <button className="text-sm text-white/60 transition duration-200 hover:text-sun-500">Log out</button>
        </form>
      </aside>
      <div className="min-w-0 flex-1">
        <div className="mb-4 flex items-center justify-between md:hidden">
          <Link href="/app"><Logo /></Link>
          <span className="truncate text-sm text-muted">{business.name}</span>
        </div>
        {business.plan === "trial" && (() => {
          const trial = trialText(business.created_at);
          return (
            <div className={`mb-5 flex animate-rise items-center gap-2.5 rounded-2xl border px-4 py-2 text-sm font-medium ${trial.ended ? "border-red-200 bg-red-50 text-red-800" : "border-sun-500/50 bg-sun-50 text-amber-900"}`}>
              <span className={`h-2 w-2 shrink-0 animate-blink rounded-full ${trial.ended ? "bg-red-500" : "bg-sun-600"}`} aria-hidden="true" />
              {trial.text}
            </div>
          );
        })()}
        {children}
      </div>
      <div className="md:hidden">
        <Nav needsYou={needsYou} />
      </div>
    </div>
  );
}
