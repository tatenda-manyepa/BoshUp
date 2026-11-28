import Link from "next/link";
import { DateTime } from "luxon";
import { Logo } from "@/components/ui";
import { requireBusiness } from "@/lib/auth";
import { signOut } from "../(auth)/actions";
import { Nav } from "./nav";

function trialText(firstBookingAt: string | null): string {
  if (!firstBookingAt) return "Free trial: free until Onnie books your first job";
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
    <div className="mx-auto flex min-h-screen max-w-6xl gap-8 px-4 pb-24 pt-6 md:pb-10">
      <aside className="hidden w-52 shrink-0 md:block">
        <Link href="/app"><Logo /></Link>
        <p className="mb-6 mt-3 truncate text-sm font-medium text-muted">{business.name}</p>
        <Nav needsYou={needsYou} />
        <form action={signOut} className="mt-8">
          <button className="text-sm text-muted hover:text-ink">Log out</button>
        </form>
      </aside>
      <div className="min-w-0 flex-1">
        <div className="mb-4 flex items-center justify-between md:hidden">
          <Logo />
          <span className="truncate text-sm text-muted">{business.name}</span>
        </div>
        {business.plan === "trial" && (
          <div className="mb-5 rounded-xl bg-sun-400/25 px-4 py-2 text-sm text-amber-900">{trialText(business.first_booking_at)}</div>
        )}
        {children}
      </div>
      <div className="md:hidden">
        <Nav needsYou={needsYou} />
      </div>
    </div>
  );
}
