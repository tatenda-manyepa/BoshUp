"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { env } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export type AuthState = { error?: string; message?: string; existing?: boolean; email?: string };

const Credentials = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(8, "Use at least 8 characters for your password."),
});

function safeNext(next: FormDataEntryValue | null, fallback: string) {
  const value = typeof next === "string" ? next : "";
  return value.startsWith("/") && !value.startsWith("//") ? value : fallback;
}

export async function signIn(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = Credentials.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: "That email and password don't match. Try again or reset your password." };
  redirect(safeNext(formData.get("next"), "/app"));
}

export async function signUp(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = Credentials.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    ...parsed.data,
    options: { emailRedirectTo: `${env.appUrl()}/auth/callback?next=/onboarding` },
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
  if (data.session) redirect("/onboarding");
  return { message: "Nearly there. We've emailed you a link to confirm your address, then you can set up BoshUp!.", email: parsed.data.email };
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/?auth=login");
}
