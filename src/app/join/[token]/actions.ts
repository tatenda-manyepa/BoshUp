"use server";
import { createHash, randomInt } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "zod";
import { PRIVACY_VERSION, TERMS_VERSION } from "@/lib/legal";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { inviteState, waDigits } from "@/lib/team";
import { sendSms } from "@/lib/sms";
import { emailJoinCode } from "@/lib/team-email";

type Invite = {
  id: string;
  business_id: string;
  email: string | null;
  phone: string | null;
  display_name: string | null;
  created_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  code_hash: string | null;
  code_sent_at: string | null;
  code_attempts: number;
  code_channel: string | null;
  code_to: string | null;
  businesses: { name: string } | null;
};

const CODE_MINUTES = 15;
const MAX_ATTEMPTS = 5;
const hashCode = (token: string, code: string) => createHash("sha256").update(`${token}:${code}`).digest("hex");

async function loadInvite(token: string): Promise<{ invite: Invite } | { error: string }> {
  if (!/^[A-Za-z0-9_-]{30,}$/.test(token)) return { error: "This invite link isn't right. Ask for a new one." };
  const { data: invite } = await createAdminClient()
    .from("team_invites")
    .select("id, business_id, email, phone, display_name, created_at, accepted_at, revoked_at, code_hash, code_sent_at, code_attempts, code_channel, code_to, businesses(name)")
    .eq("token", token)
    .maybeSingle<Invite>();
  if (!invite) return { error: "This invite link isn't right. Ask for a new one." };
  const state = inviteState(invite);
  if (state !== "ok") return { error: state === "expired" ? "This invite has run out. Ask for a new one." : "This invite has already been used or cancelled." };
  return { invite };
}

async function addMember(invite: Invite, userId: string, phone: string | null): Promise<string | null> {
  const db = createAdminClient();
  const { data: existing } = await db.from("business_members").select("business_id").eq("user_id", userId).limit(1).maybeSingle();
  if (existing && existing.business_id !== invite.business_id) return "This email already has its own BoshUp! business. Ask to be invited on a different email.";
  if (!existing) {
    const { error } = await db.from("business_members").insert({ business_id: invite.business_id, user_id: userId, role: "staff", display_name: invite.display_name, phone });
    if (error) return error.message;
  }
  await db.from("team_invites").update({ accepted_at: new Date().toISOString(), accepted_by: userId, code_hash: null }).eq("id", invite.id);
  // Jobs they said yes to before joining now sit in their own diary.
  const { data: jobs } = await db.from("bookings").select("id").eq("team_invite_id", invite.id).eq("handoff_status", "accepted").in("status", ["pending", "confirmed"]);
  for (const j of jobs ?? []) {
    await db
      .from("bookings")
      .update({ assigned_to: userId, sub_name: null, sub_phone: null, sub_email: null, handoff_token: null, handoff_status: null, handoff_via: null })
      .eq("id", j.id)
      .then(({ error }) => error && console.error("Moving joined job failed", j.id, error.message));
  }
  return null;
}

/** Join a team from an invite link when already logged in. The link itself is the key. */
export async function acceptInvite(token: string): Promise<{ error: string }> {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub as string | undefined;
  if (!userId) redirect(`/join/${token}`);
  const found = await loadInvite(token);
  if ("error" in found) return found;
  const error = await addMember(found.invite, userId, null);
  if (error) return { error };
  redirect("/app?joined=1");
}

const Details = z.object({
  name: z.string().trim().min(1, "Add your first name.").max(40),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(200)
    .refine((v) => !v || z.string().email().safeParse(v).success, "That email address doesn't look right."),
  phone: z.string().trim().min(1, "Add your mobile number.").max(20),
  password: z.string().min(8, "Use at least 8 characters for your password."),
  channel: z.enum(["email", "sms"]),
});
type DetailsInput = { name: string; email: string; phone: string; password: string; channel: "email" | "sms" };

export type JoinStep = { ok: true; sentTo: string } | { ok: false; error: string; existing?: boolean };

function check(input: DetailsInput): { error: string } | { d: z.infer<typeof Details>; phone: string } {
  const parsed = Details.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const digits = waDigits(parsed.data.phone);
  if (!digits) return { error: "That mobile number doesn't look right. Try 07… or +44…" };
  if (parsed.data.channel === "email" && !parsed.data.email) return { error: "Add your email, or get your code by text instead." };
  return { d: parsed.data, phone: `+${digits}` };
}

/** Step 1: check their details and send a 6-digit code by email or text, whichever they chose. */
export async function sendJoinCode(token: string, input: DetailsInput & { terms: boolean }): Promise<JoinStep> {
  const c = check(input);
  if ("error" in c) return { ok: false, error: c.error };
  if (!input.terms) return { ok: false, error: "Please agree to the terms of service and privacy policy to carry on." };
  const found = await loadInvite(token);
  if ("error" in found) return { ok: false, error: found.error };
  const { invite } = found;
  if (invite.code_sent_at && Date.now() - Date.parse(invite.code_sent_at) < 30_000) {
    return { ok: false, error: "We've just sent a code. Give it a moment before asking for another." };
  }
  const to = c.d.channel === "email" ? c.d.email : c.phone;
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await createAdminClient()
    .from("team_invites")
    .update({ code_hash: hashCode(token, code), code_sent_at: new Date().toISOString(), code_attempts: 0, code_channel: c.d.channel, code_to: to, display_name: c.d.name })
    .eq("id", invite.id);
  const business = invite.businesses?.name ?? "the team";
  const sent =
    c.d.channel === "email"
      ? await emailJoinCode(to, business, code)
      : await sendSms(to, `${code} is your BoshUp! code to join ${business}. It works for 15 minutes.`);
  if (!sent) {
    return { ok: false, error: c.d.channel === "email" ? "We couldn't email your code just now. Try again, or get it by text." : "We couldn't text your code just now. Try again, or get it by email." };
  }
  return { ok: true, sentTo: to };
}

/** Step 2: the code proves the email or mobile is theirs. Make their login, add them to the team and log them in. */
export async function finishJoin(token: string, input: DetailsInput & { code: string }): Promise<JoinStep> {
  const c = check(input);
  if ("error" in c) return { ok: false, error: c.error };
  const code = input.code.replace(/\D/g, "");
  if (code.length !== 6) return { ok: false, error: "Enter the 6-digit code we sent you." };
  const found = await loadInvite(token);
  if ("error" in found) return { ok: false, error: found.error };
  const { invite } = found;
  const db = createAdminClient();
  if (!invite.code_hash || !invite.code_sent_at) return { ok: false, error: "Ask for a code first." };
  // The code only counts for the email or mobile it was sent to.
  const to = c.d.channel === "email" ? c.d.email : c.phone;
  if (invite.code_channel !== c.d.channel || invite.code_to !== to) return { ok: false, error: "You changed your details, so send a new code." };
  if (Date.now() - Date.parse(invite.code_sent_at) > CODE_MINUTES * 60_000) return { ok: false, error: "That code has run out. Send a new one." };
  if (invite.code_attempts >= MAX_ATTEMPTS) return { ok: false, error: "Too many tries. Send a new code." };
  if (hashCode(token, code) !== invite.code_hash) {
    await db.from("team_invites").update({ code_attempts: invite.code_attempts + 1 }).eq("id", invite.id);
    return { ok: false, error: "That code isn't right. Check it and try again." };
  }

  // They log in with their mobile, or their email if they gave one. The one
  // the code went to is proven; the other came with the invite only they got.
  const { data: created, error } = await db.auth.admin.createUser({
    phone: c.phone,
    phone_confirm: true,
    ...(c.d.email ? { email: c.d.email, email_confirm: true } : {}),
    password: c.d.password,
    user_metadata: { name: c.d.name, mobile: c.phone, joined_with: c.d.channel, terms_version: TERMS_VERSION, privacy_version: PRIVACY_VERSION, terms_accepted_at: new Date().toISOString() },
  });
  if (error || !created.user) {
    if (/already|registered|exists/i.test(error?.message ?? "")) {
      return { ok: false, existing: true, error: `There's already a BoshUp! login with that ${c.d.email ? "email or mobile" : "mobile"}. Log in with it to join.` };
    }
    return { ok: false, error: error?.message ?? "We couldn't make your login. Try again." };
  }
  await db.from("team_invites").update({ display_name: c.d.name }).eq("id", invite.id);
  const memberError = await addMember({ ...invite, display_name: c.d.name }, created.user.id, c.phone);
  if (memberError) return { ok: false, error: memberError };

  const supabase = await createClient();
  const { error: signInError } = await supabase.auth.signInWithPassword({ phone: c.phone, password: c.d.password });
  if (signInError) redirect(`/?auth=login&next=${encodeURIComponent("/app?joined=1")}`);
  redirect("/app?joined=1");
}
