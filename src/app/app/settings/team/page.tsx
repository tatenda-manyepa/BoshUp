import type { Metadata } from "next";
import Link from "next/link";
import { Notice } from "@/components/ui";
import { requireOwner } from "@/lib/auth";
import { env } from "@/lib/env";
import { smsConfigured } from "@/lib/sms";
import { hasTeam, inviteState, MAX_TEAM } from "@/lib/team";
import { InviteForm, RemoveMember, RevokeInvite } from "./team-client";

export const metadata: Metadata = { title: "Team" };

export default async function TeamPage() {
  const { supabase, business } = await requireOwner();
  const allowed = hasTeam(business);
  const [{ data: members }, { data: invites }] = await Promise.all([
    supabase.from("business_members").select("user_id, role, display_name, phone, created_at").eq("business_id", business.id).order("created_at"),
    supabase.from("team_invites").select("id, email, phone, display_name, token, created_at, accepted_at, revoked_at").eq("business_id", business.id).is("accepted_at", null).is("revoked_at", null).order("created_at", { ascending: false }),
  ]);
  const staff = (members ?? []).filter((m) => m.role === "staff");
  const open = (invites ?? []).filter((i) => inviteState(i) === "ok");
  const an = business.agent_name || "Jo";

  return (
    <div className="space-y-6">
      <section className="card">
        <h2 className="h2">Your team</h2>
        <p className="mt-1 text-sm text-muted">
          Add the people who work with you. Pass them jobs from the Diary and they get an alert on their phone. {an} keeps booking into your own diary, and any job you pass on frees that time for {an} to fill again.
        </p>
        <ul className="mt-4 divide-y divide-line">
          <li className="flex items-center justify-between py-3 text-sm">
            <span><span className="font-semibold">{business.owner_name || "You"}</span> <span className="chip ml-2 bg-sun-50 text-ink">Owner</span></span>
          </li>
          {staff.map((m) => (
            <li key={m.user_id} className="flex items-center justify-between py-3 text-sm">
              <span>
                <span className="font-semibold">{m.display_name || "Team member"}</span>
                {m.phone && <span className="text-muted"> · {m.phone}</span>}
              </span>
              <RemoveMember id={m.user_id} name={m.display_name || "this person"} />
            </li>
          ))}
          {open.map((i) => (
            <li key={i.id} className="flex items-center justify-between py-3 text-sm">
              <span>
                <span className="font-semibold">{i.display_name || i.email || i.phone}</span> <span className="text-muted">· invited, not joined yet ({[i.phone, i.email].filter(Boolean).join(", ")})</span>
              </span>
              <span className="flex items-center gap-4">
                <a
                  className="text-xs font-semibold text-ink underline underline-offset-2"
                  href={`https://wa.me/${(i.phone ?? "").replace(/\D/g, "")}?text=${encodeURIComponent(`Hi ${i.display_name ?? ""}, it's ${business.owner_name || business.name}. Here's your link to join my team on BoshUp! It's free for you: ${env.appUrl()}/join/${i.token}`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Send again on WhatsApp
                </a>
                <RevokeInvite id={i.id} />
              </span>
            </li>
          ))}
        </ul>
      </section>

      {allowed ? (
        staff.length + open.length < MAX_TEAM ? (
          <section className="card">
            <h2 className="h2">Invite someone</h2>
            <p className="mt-1 text-sm text-muted">They get a link to make their own free login (no trial or plan for them), and prove it&apos;s them with a code sent by email or text. Team members see the Diary, Inbox and Today, but not Money or Settings.</p>
            <InviteForm smsOn={smsConfigured()} />
          </section>
        ) : (
          <Notice tone="info">You have the most people a team can have ({MAX_TEAM}).</Notice>
        )
      ) : (
        <Notice tone="info">
          Your own team, with their own logins and diaries, comes with Growth. You can already pass jobs to other tradespeople on any plan: tap Pass on next to a job in the Diary. <Link className="link" href="/app/settings/billing">See plans</Link>
        </Notice>
      )}
    </div>
  );
}
