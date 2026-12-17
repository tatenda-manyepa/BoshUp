import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Business } from "@/lib/types";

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
  const { data: membership } = await supabase
    .from("business_members")
    .select("business_id")
    .eq("user_id", userId)
    .order("created_at")
    .limit(1)
    .maybeSingle();
  if (!membership) redirect("/onboarding");
  const { data: business } = await supabase
    .from("businesses")
    .select("*")
    .eq("id", membership.business_id)
    .single<Business>();
  if (!business) redirect("/onboarding");
  return { supabase, userId, email, business };
});
