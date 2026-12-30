"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireBusiness } from "@/lib/auth";
import { env } from "@/lib/env";
import { fmtTime } from "@/lib/format";
import { tellCustomer } from "@/lib/handoff-messages";
import { pushToUsers } from "@/lib/push";
import { sendSms } from "@/lib/sms";
import { createAdminClient } from "@/lib/supabase/admin";
import { canPassJobsOn, hasTeam, MAX_TEAM, newToken, waDigits } from "@/lib/team";
import { emailInvite, emailJobOffer, emailTeamJob } from "@/lib/team-email";
import { sendJobOfferWhatsApp } from "@/lib/whatsapp/handoff-template";
import type { ActionResult } from "./actions";

const CLASH = "23P01"; // exclusion constraint: someone already has a job then

async function requireTeamOwner() {
  const ctx = await requireBusiness();
  if (!ctx.isOwner) throw new Error("Only the owner can do that.");
  return ctx;
}

const Invite = z
  .object({
    display_name: z.string().trim().min(1, "Add their first name.").max(40),
    email: z.string().trim().toLowerCase().max(200).optional().default(""),
    phone: z.string().trim().max(20).optional().default(""),
    send_via: z.enum(["whatsapp", "text", "email"]).optional().default("whatsapp"),
  })
  .refine((v) => v.email || v.phone, { message: "Add their mobile or their email, so we can send the invite." })
  .refine((v) => !v.email || z.string().email().safeParse(v.email).success, { message: "That email address doesn't look right." })
  .refine((v) => !v.phone || waDigits(v.phone), { message: "That mobile number doesn't look right. Try 07… or +44…" });

export type InviteResult = { ok: true; link: string; emailed: boolean; texted: boolean; whatsapp: string; via: "whatsapp" | "text" | "email" } | { ok: false; error: string };

export async function inviteMember(_prev: InviteResult | null, form: FormData): Promise<InviteResult> {
  const { business, userId, email: myEmail } = await requireTeamOwner();
  if (!hasTeam(business)) return { ok: false, error: "A team comes with the Growth plan." };
  const parsed = Invite.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { display_name, email, send_via } = parsed.data;
  const digits = waDigits(parsed.data.phone);
  const phone = digits ? `+${digits}` : null;
  if (email && email === myEmail.toLowerCase()) return { ok: false, error: "That's your own email. Invite your team member's email instead." };

  const db = createAdminClient();
  const [{ count: members }, { count: invites }] = await Promise.all([
    db.from("business_members").select("user_id", { count: "exact", head: true }).eq("business_id", business.id).eq("role", "staff"),
    db.from("team_invites").select("id", { count: "exact", head: true }).eq("business_id", business.id).is("accepted_at", null).is("revoked_at", null),
  ]);
  if ((members ?? 0) + (invites ?? 0) >= MAX_TEAM) return { ok: false, error: `You can have up to ${MAX_TEAM} people on your team.` };

  // A fresh invite replaces an older one for the same email or mobile.
  const now = new Date().toISOString();
  if (email) await db.from("team_invites").update({ revoked_at: now }).eq("business_id", business.id).eq("email", email).is("accepted_at", null).is("revoked_at", null);
  if (phone) await db.from("team_invites").update({ revoked_at: now }).eq("business_id", business.id).eq("phone", phone).is("accepted_at", null).is("revoked_at", null);
  const token = newToken();
  const { error } = await db.from("team_invites").insert({ business_id: business.id, email: email || null, phone, display_name, token, invited_by: userId });
  if (error) return { ok: false, error: error.message };

  const link = `${env.appUrl()}/join/${token}`;
  const inviter = business.owner_name || business.name;
  const [emailed, texted] = await Promise.all([
    email && send_via === "email" ? emailInvite(email, business.name, inviter, link, myEmail) : Promise.resolve(false),
    phone && send_via === "text" ? sendSms(phone, `Hi ${display_name}, ${inviter} has invited you to join ${business.name} on BoshUp! It's free for you. Join here: ${link}`) : Promise.resolve(false),
  ]);
  const text = `Hi ${display_name}, it's ${inviter}. I've added you to my team on BoshUp! so I can pass you jobs. It's free for you. Join here: ${link}`;
  revalidatePath("/app/settings/team");
  return { ok: true, link, emailed, texted, via: send_via, whatsapp: `https://wa.me/${digits ?? ""}?text=${encodeURIComponent(text)}` };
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
export async function assignBooking(id: string, memberId: string | null, tell = true): Promise<ActionResult> {
  const { business, userId } = await requireTeamOwner();
  if (memberId && memberId !== business.owner_id && !hasTeam(business)) return { ok: false, error: "Your own team comes with the Growth plan. You can still pass this job on: pick \"Another tradesperson\"." };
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
    .update({
      assigned_to: toMe ? null : memberId,
      sub_name: null,
      sub_phone: null,
      sub_email: null,
      handoff_note: null,
      handoff_token: null,
      handoff_status: null,
      handoff_via: null,
      sub_reminded_at: null,
      customer_told: toMe ? null : tell ? "pending" : "off",
      handoff_at: toMe ? null : new Date().toISOString(),
    })
    .eq("id", id);
  if (error) {
    if (error.code === CLASH) return { ok: false, error: toMe ? "You already have a job at that time." : `${name} already has a job at that time.` };
    return { ok: false, error: error.message };
  }
  let told = "They've been sent an alert.";
  if (!toMe && memberId) {
    const job = booking.services?.name ?? "A job";
    const when = whenText(booking.starts_at, business.timezone);
    const reached = await pushToUsers(db, business.id, [memberId], {
      title: `New job from ${business.name}`,
      body: `${job}, ${when}${booking.postcode ? ` in ${booking.postcode}` : ""}.`,
      url: "/app/diary",
      tag: `job-${id}`,
    }).catch((err) => {
      console.error("Job push failed", err);
      return 0;
    });
    // No phone alerts set up on their side: email them instead.
    if (!reached) {
      const { data: u } = await db.auth.admin.getUserById(memberId);
      const to = u?.user?.email;
      const emailed = to ? await emailTeamJob(to, { name, businessName: business.name, job, when, link: `${env.appUrl()}/app/diary` }) : false;
      told = emailed ? "They don't have phone alerts on yet, so we emailed them." : "They don't have phone alerts on yet, so let them know.";
    }
    if (tell) {
      const c = await tellCustomer(db, business, id, name).catch(() => "manual" as const);
      told += c === "sent" ? " We've told the customer who's coming." : c === "manual" ? " Let the customer know from the diary." : "";
    }
  }
  revalidatePath("/app", "layout");
  return { ok: true, message: toMe ? "It's back in your diary." : `Passed to ${name}. ${told}` };
}

function whenText(iso: string, tz: string) {
  return `${new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: tz })} at ${fmtTime(iso, tz)}`;
}

const Outside = z
  .object({
    sub_name: z.string().trim().min(1, "Add their name.").max(60),
    sub_phone: z.string().trim().max(20).optional().default(""),
    sub_email: z.string().trim().toLowerCase().max(200).optional().default(""),
    handoff_note: z.string().trim().max(500).optional().default(""),
    send_via: z.enum(["whatsapp", "text", "email"]).optional().default("whatsapp"),
    tell_customer: z.boolean().optional().default(true),
    invite_to_team: z.boolean().optional().default(false),
  })
  .refine((v) => v.sub_phone || v.sub_email, { message: "Add their mobile or their email, so we can send them the job." })
  .refine((v) => (v.send_via === "email" ? v.sub_email : v.sub_phone), { message: "Add their details for the way you chose to send it." })
  .refine((v) => !v.sub_phone || waDigits(v.sub_phone), { message: "That mobile number doesn't look right. Try 07… or +44…" })
  .refine((v) => !v.sub_email || z.string().email().safeParse(v.sub_email).success, { message: "That email address doesn't look right." });

export type PassResult = { ok: true; sentVia: ("whatsapp" | "text" | "email")[]; link: string; whatsapp: string | null } | { ok: false; error: string };

/**
 * Pass a job to a tradesperson outside BoshUp!. We send them the job straight
 * away: by email, and on WhatsApp from the business's own number once it's
 * connected. If neither could go, the owner gets a ready-made WhatsApp message.
 */
export async function passToOutside(id: string, input: { sub_name: string; sub_phone?: string; sub_email?: string; handoff_note?: string; send_via?: "whatsapp" | "text" | "email"; tell_customer?: boolean; invite_to_team?: boolean }): Promise<PassResult> {
  const { business, userId, email: myEmail } = await requireTeamOwner();
  if (!canPassJobsOn(business)) return { ok: false, error: "Pick a plan to pass jobs on." };
  const parsed = Outside.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { sub_name, sub_phone, sub_email, handoff_note, send_via, tell_customer, invite_to_team } = parsed.data;
  const { db, booking } = await loadBooking(id, business.id);
  if (!booking) return { ok: false, error: "That booking has gone." };
  const token = newToken();
  const digits = waDigits(sub_phone);
  // Asked to join the team too: the invite rides along with the job, and the
  // job page takes them to joining as soon as they say yes.
  let teamInviteId: string | null = null;
  if (invite_to_team && hasTeam(business)) {
    const { data: inv, error: invErr } = await db
      .from("team_invites")
      .insert({ business_id: business.id, email: sub_email || null, phone: digits ? `+${digits}` : null, display_name: sub_name, token: newToken(), invited_by: userId })
      .select("id")
      .single<{ id: string }>();
    if (invErr) console.error("Invite with job failed", invErr.message);
    teamInviteId = inv?.id ?? null;
  }
  const { error } = await db
    .from("bookings")
    .update({ assigned_to: null, sub_name, sub_phone: digits ? `+${digits}` : null, sub_email: sub_email || null, handoff_note: handoff_note || null, handoff_token: token, handoff_status: "sent", handoff_at: new Date().toISOString(), handoff_sent_via: null, handoff_via: send_via, sub_reminded_at: null, customer_told: tell_customer ? "pending" : "off", team_invite_id: teamInviteId })
    .eq("id", id);
  if (error) return { ok: false, error: error.message };

  const link = `${env.appUrl()}/job/${token}`;
  const from = business.owner_name || business.name;
  const job = booking.services?.name ?? "Job";
  const when = whenText(booking.starts_at, business.timezone);
  const askedBy = business.owner_name && business.owner_name !== business.name ? `${business.owner_name} at ${business.name}` : business.name;
  // Sent the way the owner chose. WhatsApp goes from the business number once
  // it's connected; until then the owner sends it from their own WhatsApp.
  const wa = send_via === "whatsapp" && digits ? await sendJobOfferWhatsApp(db, business.id, `+${digits}`, [sub_name, askedBy, `${job}, ${when}`, link]) : false;
  const sms = send_via === "text" && digits ? await sendSms(`+${digits}`, `Hi ${sub_name}, ${askedBy} would like to pass you a job: ${job}, ${when}. See it and say yes or no: ${link}`) : false;
  const mail = send_via === "email" && sub_email ? await emailJobOffer(sub_email, { subName: sub_name, from, businessName: business.name, job, when, link, note: handoff_note || null, replyTo: myEmail }) : false;
  const sentVia = [...(wa ? (["whatsapp"] as const) : []), ...(sms ? (["text"] as const) : []), ...(mail ? (["email"] as const) : [])];
  if (sentVia.length) await db.from("bookings").update({ handoff_sent_via: sentVia.join(",") }).eq("id", id);
  revalidatePath("/app", "layout");
  // Not sent automatically but we have their number: a ready-made WhatsApp message.
  const text = `Hi ${sub_name}, it's ${from}. Can you take this job for me? ${job}, ${when}. Details and a yes/no button here: ${link}`;
  return { ok: true, sentVia, link, whatsapp: digits && !sentVia.length ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : null };
}

/** Invite the person you're passing a job to onto your team, from the diary. */
export async function inviteFromJob(input: { name: string; phone: string; email: string; via: "whatsapp" | "text" | "email" }): Promise<InviteResult> {
  const form = new FormData();
  form.set("display_name", input.name);
  form.set("phone", input.phone);
  form.set("email", input.email);
  form.set("send_via", input.via);
  return inviteMember(null, form);
}

/** The owner told the customer themselves (no WhatsApp number connected yet). */
export async function markCustomerTold(id: string): Promise<ActionResult> {
  const { business } = await requireTeamOwner();
  await createAdminClient().from("bookings").update({ customer_told: "sent" }).eq("id", id).eq("business_id", business.id);
  revalidatePath("/app", "layout");
  return { ok: true };
}
