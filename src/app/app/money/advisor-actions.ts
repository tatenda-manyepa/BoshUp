"use server";
import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/auth";
import { loadInsights, writeNote, type AdvisorNote } from "@/lib/advisors/run";
import { ADVISORS, MAX_NOTE, type Advisor } from "@/lib/advisors/insights";
import { chaseUnpaid } from "@/lib/job-payments";
import { hasAdvisors } from "@/lib/plans";
import { createAdminClient } from "@/lib/supabase/admin";

const isAdvisor = (a: unknown): a is Advisor => a === "penny" || a === "gaffer";

/** A fresh note from Penny (The Books) or Frank (The Gaffer). At most one an hour, so it stays cheap. */
export async function refreshNote(advisor: string): Promise<{ ok: true; note: AdvisorNote } | { ok: false; error: string }> {
  const { business } = await requireOwner();
  if (!isAdvisor(advisor) || !hasAdvisors(business)) return { ok: false, error: "The advisors come with the Growth plan." };
  const db = createAdminClient();
  const insights = await loadInsights(db, business);
  const last = insights.notes[advisor];
  if (last && last.body.length <= MAX_NOTE && Date.now() - Date.parse(last.created_at) < 3_600_000) return { ok: true, note: last };
  const note = await writeNote(db, business, advisor, insights);
  revalidatePath("/app/money");
  return { ok: true, note };
}

/**
 * The owner's answer to a suggestion. Nothing happens until they approve; every
 * answer is logged, and the suggestion is hidden for 30 days either way.
 */
export async function decideSuggestion(key: string, approve: boolean): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const { business, userId } = await requireOwner();
  if (!hasAdvisors(business)) return { ok: false, error: "The advisors come with the Growth plan." };
  const db = createAdminClient();
  const { suggestions } = await loadInsights(db, business);
  const s = suggestions.find((x) => x.key === key);
  if (!s) return { ok: false, error: "That suggestion has changed. Refresh the page." };
  let result: string | null = null;
  let message = approve ? "Done." : `OK, ${ADVISORS[s.advisor].name} won't mention it for a month.`;
  if (approve && s.action?.kind === "chase_owed") {
    const r = await chaseUnpaid(db, business);
    result = `sent ${r.sent}, manual ${r.manual}`;
    message =
      r.sent && !r.manual
        ? `Reminder sent to ${r.sent} customer${r.sent === 1 ? "" : "s"}.`
        : r.sent
          ? `Sent ${r.sent}. ${r.manual} couldn't go automatically: use Send link on each one below.`
          : "They couldn't go automatically (no WhatsApp connection or they had one today). Use Send link on each one below.";
  }
  const { error } = await db.from("advisor_actions").insert({ business_id: business.id, advisor: s.advisor, suggestion_key: s.key, title: s.title, decision: approve ? "approved" : "dismissed", result, actor: userId });
  if (error) console.error("Advisor decision not logged", error.message);
  revalidatePath("/app/money");
  return { ok: true, message };
}

/** "How was last month?": a question for Penny or Frank, answered only from the figures. Up to 20 a day. */
export async function askAdvisor(advisor: string, question: string): Promise<{ ok: true; note: AdvisorNote } | { ok: false; error: string }> {
  const { business } = await requireOwner();
  if (!isAdvisor(advisor) || !hasAdvisors(business)) return { ok: false, error: "The advisors come with the Growth plan." };
  const q = question.trim().slice(0, 300);
  if (q.length < 3) return { ok: false, error: "Type a question first." };
  const db = createAdminClient();
  const { count } = await db
    .from("advisor_notes")
    .select("id", { count: "exact", head: true })
    .eq("business_id", business.id)
    .not("question", "is", null)
    .gte("created_at", new Date(Date.now() - 86_400_000).toISOString());
  if ((count ?? 0) >= 20) return { ok: false, error: "That's today's 20 questions used. Ask again tomorrow." };
  const insights = await loadInsights(db, business);
  return { ok: true, note: await writeNote(db, business, advisor, insights, undefined, q) };
}

/** Penny's settings: already VAT registered, and the tax-pot share the owner chose (with their accountant). */
export async function saveAdvisorSettings(_prev: unknown, form: FormData): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const { supabase, business } = await requireOwner();
  const raw = String(form.get("tax_pot_pct") ?? "").trim();
  const pct = raw === "" ? null : Math.round(Number(raw));
  if (pct != null && (!Number.isFinite(pct) || pct < 1 || pct > 60)) return { ok: false, error: "Pick a tax pot between 1% and 60%, or leave it empty." };
  const { error } = await supabase.from("businesses").update({ vat_registered: form.get("vat_registered") === "on", tax_pot_pct: pct }).eq("id", business.id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/app/money");
  return { ok: true, message: "Saved." };
}
