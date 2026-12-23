"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { env } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { PRIVACY_VERSION, TERMS_VERSION } from "@/lib/legal";
import { safeNext } from "@/lib/safe-next";
import { waDigits } from "@/lib/team";

export type AuthState = { error?: string; message?: string; existing?: boolean; email?: string; expired?: boolean; reset?: boolean };

const Credentials = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(8, "Use at least 8 characters for your password."),
});

/** A UK or + mobile typed where an email could go, as +44…; null if it's not one. */
function asPhone(value: FormDataEntryValue | null): string | null {
  const v = typeof value === "string" ? value.trim() : "";
  if (!v || v.includes("@")) return null;
  const digits = waDigits(v);
  return digits ? `+${digits}` : null;
}

/** Log in with email or mobile (team members can join without an email). */
export async function signIn(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const supabase = await createClient();
  const phone = asPhone(formData.get("email"));
  if (phone) {
    const password = String(formData.get("password") ?? "");
    if (password.length < 8) return { error: "Use at least 8 characters for your password." };
    const { error } = await supabase.auth.signInWithPassword({ phone, password });
    if (error) return { error: "That mobile and password don't match. Try again, or reset your password.", reset: true };
    redirect(safeNext(formData.get("next"), "/app"));
  }
  const parsed = Credentials.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) return { error: /email/i.test(parsed.error.issues[0].message) ? "Enter your email or mobile number." : parsed.error.issues[0].message };
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error?.code === "email_not_confirmed") {
    // The right password, but they never opened the confirmation email: send it again.
    const next = safeNext(formData.get("next"), "/onboarding");
    const { error: resendError } = await supabase.auth.resend({ type: "signup", email: parsed.data.email, options: { emailRedirectTo: `${env.appUrl()}/auth/callback?next=${encodeURIComponent(next)}` } });
    return { error: resendError ? "Confirm your email first: open the link we sent you (check spam or junk too)." : "Confirm your email first. We've just sent you a new link (check spam or junk too)." };
  }
  if (error) return { error: "That email and password don't match. Try again, or reset your password.", reset: true };
  redirect(safeNext(formData.get("next"), "/app"));
}

export async function signUp(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = Credentials.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  if (formData.get("terms") !== "on") return { error: "Please agree to the terms of service and privacy policy to carry on." };
  // Team invites send people back to /join/…; everyone else goes on to set up.
  const next = safeNext(formData.get("next"), "/onboarding");
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    ...parsed.data,
    options: {
      emailRedirectTo: `${env.appUrl()}/auth/callback?next=${encodeURIComponent(next)}`,
      // A record of what they agreed to, and when (kept on the login).
      data: { terms_version: TERMS_VERSION, privacy_version: PRIVACY_VERSION, terms_accepted_at: new Date().toISOString() },
    },
  });
  if (error) {
    if (/already registered|already exists/i.test(error.message)) return { error: "You already have a BoshUp! account with this email.", existing: true };
    return { error: error.message };
  }
  // Supabase doesn't say "this email is taken" (so strangers can't fish for
  // accounts). Instead it returns a user with no identities, and sends nothing.
  if (data.user && (data.user.identities?.length ?? 0) === 0) {
    return { error: "You already have a BoshUp! account with this email.", existing: true };
  }
  if (data.session) redirect(next);
  const then = next.startsWith("/join/") ? "join the team" : "set up BoshUp!";
  return { message: `Nearly there. We've emailed you a link to confirm your address, then you can ${then}.`, email: parsed.data.email };
}

const ResetEmail = z.object({ email: z.string().trim().email("Enter a valid email address.") });
const NewPassword = z
  .object({
    password: z.string().min(8, "Use at least 8 characters for your password."),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: "The two passwords don't match.", path: ["confirm"] });

/** Emails a link that brings the person back to choose a new password. */
export async function requestPasswordReset(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const supabase = await createClient();
  // Logins made with a mobile get a code by text instead of an email link.
  const phone = asPhone(formData.get("email"));
  if (phone) {
    const { error } = await supabase.auth.signInWithOtp({ phone, options: { shouldCreateUser: false } });
    if (error && /rate limit|too many|seconds/i.test(error.message)) return { error: "Too many tries. Wait a minute, then ask for a new code." };
    return { message: "texted", email: phone };
  }
  const parsed = ResetEmail.safeParse({ email: formData.get("email") });
  if (!parsed.success) return { error: "Enter your email or mobile number." };
  const next = encodeURIComponent("/?auth=reset");
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${env.appUrl()}/auth/callback?next=${next}`,
  });
  // Rate limits are worth saying; anything else gets the same answer, so
  // nobody can use this form to find out who has an account.
  if (error && /rate limit|too many|seconds/i.test(error.message)) {
    return { error: "Too many tries. Wait a minute, then ask for a new link." };
  }
  return { message: "sent", email: parsed.data.email };
}

/** The texted code logs them in, then they choose a new password. */
export async function verifyResetCode(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const phone = asPhone(formData.get("phone"));
  const token = String(formData.get("code") ?? "").replace(/\D/g, "");
  if (!phone || token.length !== 6) return { error: "Enter the 6-digit code we texted you.", message: "texted", email: phone ?? "" };
  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ phone, token, type: "sms" });
  if (error) return { error: "That code isn't right or has run out. Check it, or ask for a new one.", message: "texted", email: phone };
  redirect("/?auth=reset");
}

/** Saves the new password for the person who opened the reset link. */
export async function updatePassword(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = NewPassword.safeParse({ password: formData.get("password"), confirm: formData.get("confirm") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) return { error: "This reset link has expired. Ask for a new one.", expired: true };
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (/different from the old|same/i.test(error.message)) return { error: "Choose a password you haven't used before." };
    return { error: error.message };
  }
  redirect("/app");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/?auth=login");
}
