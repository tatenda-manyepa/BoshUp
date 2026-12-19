"use server";
import { revalidatePath } from "next/cache";
import { tellCustomer } from "@/lib/handoff-messages";
import { alertOwner } from "@/lib/owner-alert";
import { env } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { inviteState } from "@/lib/team";
import type { Business } from "@/lib/types";

/** The tradesperson a job was passed to says yes or no (no account needed: the link is the key). */
export async function respondToJob(token: string, accept: boolean): Promise<{ ok: boolean; error?: string; joinUrl?: string | null }> {
  if (!/^[A-Za-z0-9_-]{30,}$/.test(token)) return { ok: false, error: "That link isn't right." };
  const db = createAdminClient();
  const { data: b } = await db
    .from("bookings")
    .select("id, business_id, sub_name, handoff_status, status, starts_at, services(name), team_invites(token, created_at, accepted_at, revoked_at)")
    .eq("handoff_token", token)
    .maybeSingle<{ id: string; business_id: string; sub_name: string | null; handoff_status: string | null; status: string; starts_at: string; services: { name: string } | null; team_invites: { token: string; created_at: string; accepted_at: string | null; revoked_at: string | null } | null }>();
  if (!b || !b.sub_name) return { ok: false, error: "This job has been taken back or passed to someone else." };
  if (!["pending", "confirmed"].includes(b.status)) return { ok: false, error: "This job has been cancelled." };
  await db.from("bookings").update({ handoff_status: accept ? "accepted" : "declined", handoff_at: new Date().toISOString() }).eq("id", b.id);
  const { data: business } = await db.from("businesses").select("*").eq("id", b.business_id).maybeSingle<Business>();
  if (business) {
    // They said yes: let the customer know who's coming (unless the owner chose not to).
    const told = accept ? await tellCustomer(db, business, b.id, b.sub_name).catch(() => "manual" as const) : "off";
    await alertOwner(db, business, {
      title: accept ? `${b.sub_name} took the job` : `${b.sub_name} can't take the job`,
      body: `${b.services?.name ?? "Job"} on ${new Date(b.starts_at).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: business.timezone })}.${accept ? (told === "manual" ? " Open the diary to let the customer know who's coming." : told === "sent" ? " We've told the customer." : "") : " Open the diary to pass it to someone else."}`,
      url: "/app/diary",
      tag: `job-${b.id}`,
      urgent: !accept,
    }).catch((err) => console.error("Handoff alert failed", err));
  }
  revalidatePath(`/job/${token}`);
  // Invited to the team as well: go straight on to joining.
  const invite = b.team_invites;
  const joinUrl = accept && invite && inviteState(invite) === "ok" ? `${env.appUrl()}/join/${invite.token}?from=job` : null;
  return { ok: true, joinUrl };
}
