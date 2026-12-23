import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Business } from "@/lib/types";
import type { Role } from "@/lib/team";

/** The signed-in user, verified on the server. Sends visitors to the log in form. */
export const requireUser = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) redirect("/?auth=login");
  return { supabase, userId: claims.sub as string, email: (claims.email as string | undefined) ?? "" };
});

/** The signed-in user's business. Sends users without one to the setup wizard. */
export const requireBusiness = cache(async () => {
  const { supabase, userId, email } = await requireUser();
  const { data: membership, error } = await supabase
    .from("business_members")
    .select("business_id, role")
    .eq("user_id", userId)
    .order("created_at")
    .limit(1)
    .maybeSingle();
  // A database hiccup must not send an existing owner back through sign-up.
  if (error) throw new Error(`Loading your business failed: ${error.message}`);
  if (!membership) redirect("/onboarding");
  const { data: business, error: businessError } = await supabase
    .from("businesses")
    .select("*")
    .eq("id", membership.business_id)
    .maybeSingle<Business>();
  if (businessError) throw new Error(`Loading your business failed: ${businessError.message}`);
  if (!business) redirect("/onboarding");
  const role: Role = membership.role === "staff" ? "staff" : "owner";
  return { supabase, userId, email, business, role, isOwner: role === "owner" };
});

/** Pages and actions only the owner may use (settings, money, team). Staff go back to Today. */
export async function requireOwner() {
  const ctx = await requireBusiness();
  if (!ctx.isOwner) redirect("/app?owner_only=1");
  return ctx;
}
