"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireBusiness } from "@/lib/auth";
import { env } from "@/lib/env";
import { fmtTime } from "@/lib/format";
import { pushToUsers } from "@/lib/push";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasTeam, MAX_TEAM, newToken, waDigits } from "@/lib/team";
import { emailInvite } from "@/lib/team-email";
import type { ActionResult } from "./actions";

const CLASH = "23P01"; // exclusion constraint: someone already has a job then

async function requireTeamOwner() {
  const ctx = await requireBusiness();
  if (!ctx.isOwner) throw new Error("Only the owner can do that.");
  return ctx;
}

const Invite = z.object({
  display_name: z.string().trim().min(1, "Add their first name.").max(40),
  email: z.string().trim().toLowerCase().email("Enter their email address."),
});

export type InviteResult = { ok: true; link: string; emailed: boolean } | { ok: false; error: string };

export async function inviteMember(_prev: InviteResult | null, form: FormData): Promise<InviteResult> {
  const { business, userId, email: myEmail } = await requireTeamOwner();
  if (!hasTeam(business)) return { ok: false, error: "A team comes with the Growth plan." };
  const parsed = Invite.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { display_name, email } = parsed.data;
  if (email === myEmail.toLowerCase()) return { ok: false, error: "That's your own email. Invite your team member's email instead." };

  const db = createAdminClient();
  const [{ count: members }, { count: invites }] = await Promise.all([
    db.from("business_members").select("user_id", { count: "exact", head: true }).eq("business_id", business.id).eq("role", "staff"),
    db.from("team_invites").select("id", { count: "exact", head: true }).eq("business_id", business.id).is("accepted_at", null).is("revoked_at", null),
  ]);
  if ((members ?? 0) + (invites ?? 0) >= MAX_TEAM) return { ok: false, error: `You can have up to ${MAX_TEAM} people on your team.` };

  // A fresh invite replaces an older one for the same email.
  await db.from("team_invites").update({ revoked_at: new Date().toISOString() }).eq("business_id", business.id).eq("email", email).is("accepted_at", null).is("revoked_at", null);
  const token = newToken();
  const { error } = await db.from("team_invites").insert({ business_id: business.id, email, display_name, token, invited_by: userId });
  if (error) return { ok: false, error: error.message };

  const link = `${env.appUrl()}/join/${token}`;
  const emailed = await emailInvite(email, business.name, business.owner_name || business.name, link);
  revalidatePath("/app/settings/team");
  return { ok: true, link, emailed };
}

export async function revokeInvite(id: string): Promise<ActionResult> {
  const { business } = await requireTeamOwner();
  await createAdminClient().from("team_invites").update({ revoked_at: new Date().toISOString() }).eq("id", id).eq("business_id", business.id);
  revalidatePath("/app/settings/team");
  return { ok: true };
}

export async function removeMember(memberId: string): Promise<ActionResult> {
  const { business } = await requireTeamOwner();
  if (memberId === business.owner_id) return { ok: false, error: "You can't remove the owner." };
  const db = createAdminClient();
  await db.from("business_members").delete().eq("business_id", business.id).eq("user_id", memberId).eq("role", "staff");
  await db.from("push_subscriptions").delete().eq("business_id", business.id).eq("user_id", memberId);
  // Their coming jobs come back to you where your diary is free.
  const { data: jobs } = await db
    .from("bookings")
    .select("id")
    .eq("business_id", business.id)
    .eq("assigned_to", memberId)
    .in("status", ["pending", "confirmed"])
    .gte("starts_at", new Date().toISOString());
  let clashes = 0;
  for (const j of jobs ?? []) {
    const { error } = await db.from("bookings").update({ assigned_to: null }).eq("id", j.id);
    if (error) clashes++;
  }
  revalidatePath("/app", "layout");
  return clashes
    ? { ok: true, message: `Removed. ${clashes} of their jobs clash with yours, so they're still marked as theirs in the diary. Pass them to someone else.` }
    : { ok: true, message: "Removed. Their coming jobs are back in your diary." };
}

async function loadBooking(id: string, businessId: string) {
  const db = createAdminClient();
  const { data } = await db
    .from("bookings")
    .select("id, starts_at, ends_at, postcode, status, assigned_to, sub_name, services(name)")
    .eq("id", id)
    .eq("business_id", businessId)
    .maybeSingle<{ id: string; starts_at: string; ends_at: string; postcode: string | null; status: string; assigned_to: string | null; sub_name: string | null; services: { name: string } | null }>();
  return { db, booking: data };
}

/** Give a job to a team member (or back to yourself with null). */
export async function assignBooking(id: string, memberId: string | null): Promise<ActionResult> {
  const { business, userId } = await requireTeamOwner();
  if (memberId && !hasTeam(business)) return { ok: false, error: "Passing jobs on comes with the Growth plan." };
  const { db, booking } = await loadBooking(id, business.id);
  if (!booking) return { ok: false, error: "That booking has gone." };
  const toMe = !memberId || memberId === userId || memberId === business.owner_id;
  let name = "you";
  if (!toMe) {
    const { data: m } = await db.from("business_members").select("display_name").eq("business_id", business.id).eq("user_id", memberId).maybeSingle<{ display_name: string | null }>();
    if (!m) return { ok: false, error: "They're not on your team any more." };
    name = m.display_name || "them";
  }
  const { error } = await db
    .from("bookings")
    .update({ assigned_to: toMe ? null : memberId, sub_name: null, sub_phone: null, handoff_note: null, handoff_token: null, handoff_status: null, handoff_at: toMe ? null : new Date().toISOString() })
    .eq("id", id);
  if (error) {
    if (error.code === CLASH) return { ok: false, error: toMe ? "You already have a job at that time." : `${name} already has a job at that time.` };
    return { ok: false, error: error.message };
  }
  if (!toMe && memberId) {
    await pushToUsers(db, business.id, [memberId], {
      title: `New job from ${business.name}`,
      body: `${booking.services?.name ?? "A job"}, ${new Date(booking.starts_at).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: business.timezone })} at ${fmtTime(booking.starts_at, business.timezone)}${booking.postcode ? ` in ${booking.postcode}` : ""}.`,
      url: "/app/diary",
      tag: `job-${id}`,
    }).catch((err) => console.error("Job push failed", err));
  }
  revalidatePath("/app", "layout");
  return { ok: true, message: toMe ? "It's back in your diary." : `Passed to ${name}. They've been sent an alert.` };
}

const Outside = z.object({
  sub_name: z.string().trim().min(1, "Add their name.").max(60),
  sub_phone: z.string().trim().max(20).optional().default(""),
  handoff_note: z.string().trim().max(500).optional().default(""),
});

export type PassResult = { ok: true; link: string; whatsapp: string | null } | { ok: false; error: string };

/** Pass a job to a tradesperson outside BoshUp!: they get a link to see it and say yes or no. */
export async function passToOutside(id: string, input: { sub_name: string; sub_phone?: string; handoff_note?: string }): Promise<PassResult> {
  const { business } = await requireTeamOwner();
  if (!hasTeam(business)) return { ok: false, error: "Passing jobs on comes with the Growth plan." };
  const parsed = Outside.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { db, booking } = await loadBooking(id, business.id);
  if (!booking) return { ok: false, error: "That booking has gone." };
  const token = newToken();
  const { error } = await db
    .from("bookings")
    .update({ assigned_to: null, sub_name: parsed.data.sub_name, sub_phone: parsed.data.sub_phone || null, handoff_note: parsed.data.handoff_note || null, handoff_token: token, handoff_status: "sent", handoff_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return { ok: false, error: error.message };
  const link = `${env.appUrl()}/job/${token}`;
  const digits = waDigits(parsed.data.sub_phone);
  const text = `Hi ${parsed.data.sub_name}, it's ${business.owner_name || business.name}. Can you take this job for me? ${booking.services?.name ?? "Job"}, ${new Date(booking.starts_at).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: business.timezone })} at ${fmtTime(booking.starts_at, business.timezone)}. Details and a yes/no button here: ${link}`;
  revalidatePath("/app", "layout");
  return { ok: true, link, whatsapp: digits ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : `https://wa.me/?text=${encodeURIComponent(text)}` };
}
