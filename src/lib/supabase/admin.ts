import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";

let admin: SupabaseClient | null = null;

/**
 * Supabase client with the secret key. It bypasses row-level security, so only
 * use it in server code that has already checked who it is acting for
 * (webhooks verified by signature, or a member check on the signed-in user).
 */
export function createAdminClient(): SupabaseClient {
  if (!admin) {
    admin = createClient(env.supabaseUrl(), env.supabaseSecretKey(), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return admin;
}
