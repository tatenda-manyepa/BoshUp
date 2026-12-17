import "server-only";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { safetyConfig } from "./config";

/**
 * KAI-TEQ staff only (BOSHUP_ADMIN_EMAILS). Anyone else gets a plain 404, so
 * the page doesn't even admit it exists. Returns the secret-key client,
 * because staff work across every business.
 */
export async function requireAdmin() {
  const { email } = await requireUser();
  const allowed = safetyConfig.adminEmails();
  if (!email || !allowed.includes(email.toLowerCase())) notFound();
  return { db: createAdminClient(), email };
}
