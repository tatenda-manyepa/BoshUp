"use server";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { inviteState } from "@/lib/team";

/** Join a team from an invite link. The signed-in email must be the one invited. */
export async function acceptInvite(token: string): Promise<{ error: string }> {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub as string | undefined;
  const email = ((claims?.claims?.email as string | undefined) ?? "").toLowerCase();
  if (!userId) redirect(`/?auth=signup&next=${encodeURIComponent(`/join/${token}`)}`);

  const db = createAdminClient();
  const { data: invite } = await db
    .from("team_invites")
    .select("id, business_id, email, display_name, created_at, accepted_at, revoked_at")
    .eq("token", token)
    .maybeSingle<{ id: string; business_id: string; email: string; display_name: string | null; created_at: string; accepted_at: string | null; revoked_at: string | null }>();
  if (!invite) return { error: "This invite link isn't right. Ask for a new one." };
  const state = inviteState(invite);
  if (state !== "ok") return { error: state === "expired" ? "This invite has run out. Ask for a new one." : "This invite has already been used or cancelled." };
  if (invite.email.toLowerCase() !== email) return { error: `This invite is for ${invite.email}. Log in with that email to join.` };

  const { data: existing } = await db.from("business_members").select("business_id").eq("user_id", userId).limit(1).maybeSingle();
  if (existing && existing.business_id !== invite.business_id) {
    return { error: "This email already has its own BoshUp! business. Ask to be invited on a different email." };
  }
  if (!existing) {
    const { error } = await db.from("business_members").insert({ business_id: invite.business_id, user_id: userId, role: "staff", display_name: invite.display_name });
    if (error) return { error: error.message };
  }
  await db.from("team_invites").update({ accepted_at: new Date().toISOString(), accepted_by: userId }).eq("id", invite.id);
  redirect("/app?joined=1");
}
