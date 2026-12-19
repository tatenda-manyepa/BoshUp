import type { Metadata } from "next";
import { Logo } from "@/components/ui";
import { fmtTime } from "@/lib/format";
import { env } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { inviteState } from "@/lib/team";
import { Respond } from "./respond";

export const metadata: Metadata = { title: "A job for you", robots: { index: false, follow: false } };

type Row = {
  starts_at: string;
  ends_at: string;
  status: string;
  postcode: string | null;
  address: string | null;
  job_details: string | null;
  sub_name: string | null;
  handoff_note: string | null;
  handoff_status: string | null;
  customers: { name: string | null; phone: string | null } | null;
  services: { name: string } | null;
  businesses: { name: string; owner_name: string | null; owner_mobile: string | null; timezone: string } | null;
  team_invites: { token: string; created_at: string; accepted_at: string | null; revoked_at: string | null } | null;
};

/** The page a tradesperson outside BoshUp! opens to see a job passed to them. */
export default async function JobPage({ params }: PageProps<"/job/[token]">) {
  const { token } = await params;
  const valid = /^[A-Za-z0-9_-]{30,}$/.test(token);
  const { data: b } = valid
    ? await createAdminClient()
        .from("bookings")
        .select("starts_at, ends_at, status, postcode, address, job_details, sub_name, handoff_note, handoff_status, customers(name, phone), services(name), businesses(name, owner_name, owner_mobile, timezone), team_invites(token, created_at, accepted_at, revoked_at)")
        .eq("handoff_token", token)
        .maybeSingle<Row>()
    : { data: null };

  return (
    <main className="mx-auto max-w-xl px-4 py-8 md:py-12">
      <Logo />
      <div className="card mt-8 animate-rise p-6 md:p-7">
        {!b || !b.businesses ? (
          <>
            <h1 className="h1 text-2xl">This job isn&apos;t available</h1>
            <p className="mt-2 text-sm text-muted">It may have been taken back, passed to someone else or cancelled. Get in touch with whoever sent you the link.</p>
          </>
        ) : (
          <>
            <p className="eyebrow">A job from {b.businesses.name}</p>
            <h1 className="h1 mt-1 text-2xl">Hi {b.sub_name}, can you take this?</h1>
            <dl className="mt-5 grid gap-3 text-sm">
              <div><dt className="text-muted">Job</dt><dd className="font-semibold">{b.services?.name ?? "Booking"}</dd></div>
              <div>
                <dt className="text-muted">When</dt>
                <dd className="font-semibold">
                  {new Date(b.starts_at).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: b.businesses.timezone })},{" "}
                  {fmtTime(b.starts_at, b.businesses.timezone)}–{fmtTime(b.ends_at, b.businesses.timezone)}
                </dd>
              </div>
              {(b.address || b.postcode) && <div><dt className="text-muted">Where</dt><dd className="font-semibold">{[b.address, b.postcode].filter(Boolean).join(", ")}</dd></div>}
              {b.job_details && <div><dt className="text-muted">Details</dt><dd>{b.job_details}</dd></div>}
              {b.handoff_note && <div><dt className="text-muted">Note from {b.businesses.owner_name || b.businesses.name}</dt><dd>{b.handoff_note}</dd></div>}
              {b.handoff_status === "accepted" && b.customers && (
                <div><dt className="text-muted">Customer</dt><dd className="font-semibold">{b.customers.name ?? "Customer"}{b.customers.phone ? ` · ${b.customers.phone}` : ""}</dd></div>
              )}
            </dl>
            {b.status === "cancelled" ? (
              <p className="mt-6 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">This job has been cancelled.</p>
            ) : (
              <Respond token={token} status={b.handoff_status} joinUrl={b.team_invites && inviteState(b.team_invites) === "ok" ? `${env.appUrl()}/join/${b.team_invites.token}?from=job` : null} />
            )}
            <p className="mt-6 text-xs text-muted">
              {b.handoff_status === "accepted" ? "The customer's details are shown because you said yes. Please only use them for this job." : "The customer's contact details show once you say yes."}
              {b.businesses.owner_mobile ? ` Questions? Call ${b.businesses.owner_name || "the owner"} on ${b.businesses.owner_mobile}.` : ""}
            </p>
          </>
        )}
      </div>
    </main>
  );
}
