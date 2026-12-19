import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/ui";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { smsConfigured } from "@/lib/sms";
import { inviteState } from "@/lib/team";
import { JoinButton } from "./join-button";
import { JoinForm } from "./join-form";

export const metadata: Metadata = { title: "Join the team", robots: { index: false, follow: false } };

/** Where a team invite link lands. */
export default async function JoinPage({ params, searchParams }: PageProps<"/join/[token]">) {
  const { token } = await params;
  const fromJob = (await searchParams).from === "job";
  const valid = /^[A-Za-z0-9_-]{30,}$/.test(token);
  const { data: invite } = valid
    ? await createAdminClient()
        .from("team_invites")
        .select("email, phone, display_name, created_at, accepted_at, revoked_at, businesses(name, owner_name)")
        .eq("token", token)
        .maybeSingle<{ email: string | null; phone: string | null; display_name: string | null; created_at: string; accepted_at: string | null; revoked_at: string | null; businesses: { name: string; owner_name: string | null } | null }>()
    : { data: null };
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const signedInAs = ((claims?.claims?.email as string | undefined) || (claims?.claims?.phone ? `+${String(claims.claims.phone).replace(/^\+/, "")}` : "")) || null;
  const state = invite ? inviteState(invite) : null;
  const next = encodeURIComponent(`/join/${token}`);

  return (
    <main className="mx-auto max-w-xl px-4 py-8 md:py-12">
      <Logo />
      <div className="card mt-8 animate-rise p-6 md:p-7">
        {!invite || !invite.businesses || state !== "ok" ? (
          <>
            <h1 className="h1 text-2xl">This invite can&apos;t be used</h1>
            <p className="mt-2 text-sm text-muted">
              {state === "expired" ? "It has run out." : state === "used" ? "It has already been used." : "It may have been cancelled, or the link isn't complete."} Ask whoever invited you for a new one.
            </p>
          </>
        ) : (
          <>
            {fromJob && <p className="mb-4 rounded-xl bg-green-50 px-3 py-2 text-sm text-green-800">Thanks for taking the job! One more step: join the team so it goes in your own diary.</p>}
            <p className="eyebrow">You&apos;re invited</p>
            <h1 className="h1 mt-1 text-2xl">
              {invite.display_name ? `${invite.display_name}, join` : "Join"} {invite.businesses.name} on BoshUp!
            </h1>
            <p className="mt-2 text-sm text-muted">
              {invite.businesses.owner_name || "The owner"} has added you to their team. You&apos;ll see the jobs passed to you, get alerts on your phone and can chat with customers.
            </p>
            <p className="mt-3 inline-flex chip bg-green-50 text-green-800">Free for you. No trial, no plan, no card.</p>
            {signedInAs ? (
              <>
                <p className="mt-6 text-sm text-muted">You&apos;re logged in as {signedInAs}.</p>
                <JoinButton token={token} business={invite.businesses.name} />
              </>
            ) : (
              <>
                <JoinForm token={token} email={invite.email ?? ""} phone={invite.phone ?? ""} name={invite.display_name ?? ""} business={invite.businesses.name} smsOn={smsConfigured()} />
                <p className="mt-5 text-sm text-muted">
                  Already have a BoshUp! login?{" "}
                  <Link className="font-semibold text-ink underline underline-offset-2" href={`/?auth=login&next=${next}`}>Log in to join</Link>
                </p>
              </>
            )}
            <p className="mt-4 text-xs text-muted">The link works for 14 days.</p>
          </>
        )}
      </div>
    </main>
  );
}
