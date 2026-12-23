import Link from "next/link";
import { Logo } from "@/components/ui";
import { requireBusiness } from "@/lib/auth";
import { access, isSuspended, whatsappSwitchedOff } from "@/lib/plans";
import { JoPanel } from "./jo-panel";
import { SubmitButton } from "@/components/submit-button";
import { openBillingPortal } from "./billing-actions";
import { signOut } from "../(auth)/actions";
import { GearLink, Nav } from "./nav";
import { PlanPicker, PlanSmallPrint } from "./plan-picker";

export default async function AppLayout({ children }: LayoutProps<"/app">) {
  const { supabase, business, isOwner } = await requireBusiness();
  const [{ count: pending }, { count: handovers }, { count: quotes }] = await Promise.all([
    supabase.from("bookings").select("id", { count: "exact", head: true }).eq("business_id", business.id).eq("status", "pending"),
    supabase.from("handovers").select("id", { count: "exact", head: true }).eq("business_id", business.id).is("resolved_at", null),
    // Only the owner can see quotes, so this is 0 for the team.
    supabase.from("quotes").select("id", { count: "exact", head: true }).eq("business_id", business.id).eq("status", "draft"),
  ]);
  const needsYou = (pending ?? 0) + (handovers ?? 0) + (quotes ?? 0);
  const a = access(business);
  const suspended = isSuspended(business);
  // Hide the app's screens when there's no plan or KAI-TEQ has suspended the account.
  const locked = suspended || a.state === "ended";

  return (
    <div className="mx-auto flex min-h-screen max-w-6xl px-4 md:gap-8 pb-28 pt-6 md:pb-10">
      <aside className="sticky top-6 hidden h-[calc(100vh-3rem)] w-56 shrink-0 flex-col rounded-[22px] bg-brand-700 p-4 text-white shadow-[0_30px_60px_-25px_rgba(6,15,31,0.45)] md:flex">
        <Link href="/app" className="px-2 pt-1"><Logo tone="dark" /></Link>
        <p className="mb-6 mt-3 truncate px-2 text-sm font-medium text-white/60">{business.name}</p>
        {!locked && <Nav needsYou={needsYou} staff={!isOwner} />}
        <div className="mt-auto flex items-center justify-between px-2 pb-1">
          <form action={signOut}>
            <button className="text-sm text-white/60 transition duration-200 hover:text-sun-500">Log out</button>
          </form>
          {!locked && isOwner && <GearLink tone="dark" />}
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <div className="mb-4 flex items-center justify-between gap-3 md:hidden">
          <Link href="/app"><Logo /></Link>
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate text-sm text-muted">{business.name}</span>
            {!locked && isOwner && <GearLink tone="light" />}
          </span>
        </div>

        {!suspended && whatsappSwitchedOff(business) && (
          <div className="mb-5 flex animate-rise items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800" role="status">
            <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-red-500" aria-hidden="true" />
            <span>
              KAI-TEQ has switched off BoshUp! on your WhatsApp while we look into something, so it isn&apos;t answering or sending messages. Your diary and chats are safe. Email{" "}
              <a className="font-semibold underline underline-offset-2" href="mailto:hello@kai-teq.com">hello@kai-teq.com</a> and we&apos;ll help.
            </span>
          </div>
        )}
        {isOwner && !suspended && a.state === "trial" && (
          <Link
            href="/app/settings/billing"
            className="group mb-5 flex animate-rise items-center gap-2.5 rounded-2xl border border-sun-500/50 bg-sun-50 px-4 py-2 text-sm font-medium text-amber-900 transition duration-300 hover:border-sun-500"
          >
            <span className="h-2 w-2 shrink-0 animate-blink rounded-full bg-sun-600" aria-hidden="true" />
            Free trial: {a.daysLeft} day{a.daysLeft === 1 ? "" : "s"} left
            <span className="ml-auto font-semibold underline decoration-sun-500 decoration-2 underline-offset-4">
              Pick a plan <span aria-hidden="true" className="inline-block transition duration-300 group-hover:translate-x-0.5">→</span>
            </span>
          </Link>
        )}
        {isOwner && !suspended && a.state === "paid" && a.pastDue && (
          <Link href="/app/settings/billing" className="mb-5 flex animate-rise items-center gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-2 text-sm font-medium text-red-800">
            <span className="h-2 w-2 shrink-0 animate-blink rounded-full bg-red-500" aria-hidden="true" />
            Your last payment didn&apos;t go through. Update your card to keep {business.agent_name || "Jo"} answering.
          </Link>
        )}

        {suspended ? (
          <SuspendedWall canManageBilling={isOwner && Boolean(business.stripe_customer_id)} />
        ) : a.state === "ended" && !isOwner ? (
          <div className="card animate-rise">
            <h1 className="h2">{business.name}&apos;s BoshUp! plan has ended</h1>
            <p className="mt-2 text-sm text-muted">Your jobs are safe and come back as soon as {business.owner_name || "the owner"} picks a plan. Ask them to log in.</p>
          </div>
        ) : a.state === "ended" ? (
          <PlanWall reason={a.reason} ownerName={business.owner_name} assistant={business.agent_name || "Jo"} />
        ) : (
          children
        )}
      </div>
      {!locked && (
        <div className="md:hidden">
          <Nav needsYou={needsYou} staff={!isOwner} />
        </div>
      )}
      {!locked && isOwner && <JoPanel name={business.agent_name || "Jo"} avatar={business.agent_avatar} />}
    </div>
  );
}

/** Shown instead of every page once the trial is over (or the plan was cancelled). */
function PlanWall({ reason, ownerName, assistant = "Jo" }: { reason: "trial_over" | "cancelled"; ownerName: string | null; assistant?: string }) {
  return (
    <div className="animate-rise">
      <section className="relative mb-6 overflow-hidden rounded-[22px] bg-brand-700 px-6 py-7 text-white shadow-[0_30px_60px_-25px_rgba(6,15,31,0.45)] md:px-8 md:py-9">
        <div className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-sun-500/10 blur-3xl" aria-hidden="true" />
        <p className="eyebrow mb-3 text-sun-500">{reason === "trial_over" ? "Your free week is up" : "Your plan has ended"}</p>
        <h1 className="font-display text-3xl font-extrabold leading-[1.02] tracking-[-0.04em] md:text-[2.6rem]">
          Pick a plan to carry on{ownerName ? `, ${ownerName}` : ""}.
        </h1>
        <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-white/75">
          {assistant} has paused and isn&apos;t answering your customers. Your diary, chats and settings are all kept. Pick a plan and it starts answering again straight away.
        </p>
      </section>
      <PlanPicker />
      <PlanSmallPrint />
    </div>
  );
}

/** Shown instead of every page while KAI-TEQ has suspended the account (terms of service, section 9). */
function SuspendedWall({ canManageBilling }: { canManageBilling: boolean }) {
  return (
    <div className="animate-rise">
      <section className="relative mb-6 overflow-hidden rounded-[22px] bg-brand-700 px-6 py-7 text-white shadow-[0_30px_60px_-25px_rgba(6,15,31,0.45)] md:px-8 md:py-9">
        <div className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-sun-500/10 blur-3xl" aria-hidden="true" />
        <p className="eyebrow mb-3 text-sun-500">Account suspended</p>
        <h1 className="font-display text-3xl font-extrabold leading-[1.02] tracking-[-0.04em] md:text-[2.6rem]">Your BoshUp! account is on hold.</h1>
        <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-white/75">
          We&apos;ve suspended this account under our{" "}
          <Link href="/terms" className="font-semibold text-white underline decoration-sun-500 decoration-2 underline-offset-4">terms of service</Link>
          , so BoshUp! isn&apos;t answering or sending messages on your WhatsApp. If you think this is a mistake, or you&apos;d like to tell us your side, email{" "}
          <a href="mailto:hello@kai-teq.com" className="font-semibold text-white underline decoration-sun-500 decoration-2 underline-offset-4">hello@kai-teq.com</a>.
        </p>
      </section>
      {canManageBilling && (
        <form action={openBillingPortal} className="card flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm text-muted">You can still see your invoices or cancel your plan on Stripe.</p>
          <SubmitButton pendingText="Opening Stripe…" className="btn-secondary">Card, invoices and cancelling</SubmitButton>
        </form>
      )}
    </div>
  );
}
