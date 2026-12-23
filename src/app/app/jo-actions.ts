"use server";
import { revalidatePath } from "next/cache";
import { DateTime } from "luxon";
import { requireBusiness } from "@/lib/auth";
import { slotLabel } from "@/lib/availability";
import { runJo, type JoTurn } from "@/lib/jo/run";
import { hasOwnerJo, planName } from "@/lib/plans";
import { createAdminClient } from "@/lib/supabase/admin";

const HISTORY_LIMIT = 30;
const MAX_LENGTH = 2000;
/** Each question costs a real AI answer. Far more than anyone needs in a day. */
const MAX_A_DAY = 100;

export type JoState =
  | { allowed: false }
  | { allowed: true; greeting: string; messages: JoTurn[]; suggestions: string[] };

/** Opens the Jo panel: the chat so far, and a greeting that mentions the next job. */
export async function openJo(): Promise<JoState> {
  const { supabase, userId, business } = await requireBusiness();
  if (!hasOwnerJo(business)) return { allowed: false };

  const now = DateTime.now().setZone(business.timezone);
  const [history, next] = await Promise.all([
    supabase
      .from("jo_messages")
      .select("role, body")
      .eq("business_id", business.id)
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(HISTORY_LIMIT),
    supabase
      .from("bookings")
      .select("starts_at, postcode, services(name)")
      .eq("business_id", business.id)
      .eq("status", "confirmed")
      .gte("starts_at", now.toUTC().toISO()!)
      .lte("starts_at", now.plus({ hours: 36 }).toUTC().toISO()!)
      .order("starts_at")
      .limit(1)
      .maybeSingle<{ starts_at: string; postcode: string | null; services: { name: string } | null }>(),
  ]);

  const name = business.owner_name || "there";
  const job = next.data;
  const greeting = job
    ? `Hi ${name}. Your next job is ${job.services?.name ?? "a booking"}, ${slotLabel(Date.parse(job.starts_at), business.timezone)}${job.postcode ? ` in ${job.postcode}` : ""}. Want to check you've got everything for it?`
    : `Hi ${name}, I'm ${business.agent_name || "Jo"}${/[.!?]$/.test(business.agent_name || "Jo") ? "" : "."} Ask me about your jobs, your business or anything in the app.`;
  const suggestions = job
    ? ["Prep me for my next job", "Find the nearest trade counter to that job", "What's on this week?"]
    : ["What's on this week?", "Where's the nearest tip?", "What should I set up next?"];

  return { allowed: true, greeting, messages: ((history.data ?? []) as JoTurn[]).reverse(), suggestions };
}

export async function askJo(text: string): Promise<{ ok: true; reply: string } | { ok: false; error: string }> {
  const { supabase, userId, business } = await requireBusiness();
  if (!hasOwnerJo(business)) return { ok: false, error: "Your assistant in the app comes with the Pro plan." };
  const body = text.trim().slice(0, MAX_LENGTH);
  if (!body) return { ok: false, error: `Type a message for ${business.agent_name || "Jo"}.` };

  const db = createAdminClient();
  const { count } = await db.from("jo_messages").select("id", { count: "exact", head: true }).eq("business_id", business.id).eq("role", "user").gte("created_at", new Date(Date.now() - 86_400_000).toISOString());
  if ((count ?? 0) >= MAX_A_DAY) return { ok: false, error: `You've asked ${business.agent_name || "Jo"} ${MAX_A_DAY} questions today, which is the limit. Try again tomorrow.` };
  const { data: rows } = await db
    .from("jo_messages")
    .select("role, body")
    .eq("business_id", business.id)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(HISTORY_LIMIT);
  const history: JoTurn[] = [...((rows ?? []) as JoTurn[]).reverse(), { role: "user", body }];

  const { data: wa } = await supabase.from("whatsapp_accounts").select("status").eq("business_id", business.id).maybeSingle();
  let reply: string;
  try {
    reply = await runJo(db, {
      businessId: business.id,
      history,
      facts: { whatsappConnected: wa?.status === "connected", planLabel: planName(business.plan), channel: "app", scope: "full" },
    });
  } catch (err) {
    console.error("Jo failed", err);
    return { ok: false, error: `${business.agent_name || "Jo"} couldn't answer just now. Try again in a moment.` };
  }

  // Explicit times keep the two in order (one insert would give both the same time).
  const at = Date.now();
  const { error } = await db.from("jo_messages").insert([
    { business_id: business.id, user_id: userId, role: "user", body, created_at: new Date(at).toISOString() },
    { business_id: business.id, user_id: userId, role: "assistant", body: reply, created_at: new Date(at + 1).toISOString() },
  ]);
  if (error) console.error("Saving Jo chat failed", error.message);
  revalidatePath("/app", "layout");
  return { ok: true, reply };
}

/** Starts a fresh chat with Jo. */
export async function clearJo(): Promise<void> {
  const { userId, business } = await requireBusiness();
  await createAdminClient().from("jo_messages").delete().eq("business_id", business.id).eq("user_id", userId);
}
