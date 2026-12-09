import Link from "next/link";
import { DateTime } from "luxon";
import { Logo } from "@/components/ui";
import { requireBusiness } from "@/lib/auth";
import { signOut } from "../(auth)/actions";
import { Nav } from "./nav";

function trialText(firstBookingAt: string | null): string {
  if (!firstBookingAt) return "Free trial: free until BoshUp! books your first job";
  const ends = DateTime.fromISO(firstBookingAt).plus({ days: 30 });
  const days = Math.max(0, Math.ceil(ends.diffNow("days").days));
  return `Free trial: ${days} day${days === 1 ? "" : "s"} left`;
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
        {business.plan === "trial" && (
          <div className="mb-5 flex animate-rise items-center gap-2.5 rounded-2xl border border-sun-500/50 bg-sun-50 px-4 py-2 text-sm font-medium text-amber-900">
            <span className="h-2 w-2 shrink-0 animate-blink rounded-full bg-sun-600" aria-hidden="true" />
            {trialText(business.first_booking_at)}
          </div>
        )}
        {children}
      </div>
      <div className="md:hidden">
        <Nav needsYou={needsYou} />
      </div>
    </div>
  );
}
