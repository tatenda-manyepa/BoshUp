"use server";
import { revalidatePath } from "next/cache";
import { requireBusiness } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

/** "Wrong answer?": the owner flags one of the assistant's replies for KAI-TEQ to look at. */
export async function flagAnswer(messageId: string, note: string): Promise<{ ok: boolean; error?: string }> {
  const { supabase, business, userId } = await requireBusiness();
  // RLS: only a message in this business's chats can be found.
  const { data: m } = await supabase.from("messages").select("id, conversation_id, author, body").eq("id", messageId).maybeSingle<{ id: string; conversation_id: string; author: string; body: string }>();
  if (!m || m.author !== "agent") return { ok: false, error: "Only the assistant's replies can be flagged." };
  const { error } = await createAdminClient()
    .from("ai_flags")
    .upsert(
      { business_id: business.id, conversation_id: m.conversation_id, message_id: m.id, source: "owner", message_body: m.body.slice(0, 2000), note: note.trim().slice(0, 1000) || null, flagged_by: userId },
      { onConflict: "message_id", ignoreDuplicates: false },
    );
  if (error) {
    console.error("Flag not saved", error.message);
    return { ok: false, error: "Couldn't save that. Try again." };
  }
  revalidatePath(`/app/inbox/${m.conversation_id}`);
  return { ok: true };
}
