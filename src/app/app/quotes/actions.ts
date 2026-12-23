"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner } from "@/lib/auth";
import { MAX_LINES, MAX_QUOTE_PENCE, parsePrice, quoteTotal, type Quote, type QuoteLine } from "@/lib/quotes/rules";
import { sendQuote } from "@/lib/quotes/send";
import { createAdminClient } from "@/lib/supabase/admin";

export type QuoteResult = { ok: true; version?: number; how?: "sent" | "manual"; message?: string } | { ok: false; error: string };

const Edits = z.object({
  title: z.string().trim().max(80, "Keep the title under 80 letters."),
  note: z.string().trim().max(600, "Keep the note under 600 letters."),
  serviceId: z.string().uuid().nullable(),
  minutes: z.number().int().min(5).max(1440).nullable(),
  lines: z
    .array(
      z.object({
        name: z.string().trim().min(1, "Every line needs a description.").max(120, "Keep each description under 120 letters."),
        unit: z.string().trim().max(20),
        qty: z.string().trim(),
        price: z.string().trim(),
        hint: z.string().max(400).nullable(),
      }),
    )
    .max(MAX_LINES, `A quote can have up to ${MAX_LINES} lines.`),
});
export type QuoteEdits = z.infer<typeof Edits>;

/** Save the owner's changes. The total is always worked out here, never taken from the browser. */
export async function saveQuote(id: string, version: number, edits: QuoteEdits): Promise<QuoteResult> {
  const { business, supabase } = await requireOwner();
  const parsed = Edits.safeParse(edits);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const e = parsed.data;
  const lines: QuoteLine[] = [];
  for (const l of e.lines) {
    const qty = /^\d{1,5}(\.\d{1,2})?$/.test(l.qty) ? Number(l.qty) : 0;
    if (qty <= 0) return { ok: false, error: `Check how many for "${l.name}".` };
    const unit_pence = l.price ? parsePrice(l.price) : null;
    if (l.price && unit_pence == null) return { ok: false, error: `Check the price for "${l.name}". Use an amount like 45 or 45.50.` };
    lines.push({ name: l.name, unit: l.unit || "each", qty, unit_pence, hint: l.hint, estimated: false });
  }
  const total = quoteTotal(lines);
  if (total != null && total > MAX_QUOTE_PENCE) return { ok: false, error: "That total looks too high. Check the prices and quantities." };
  if (e.serviceId) {
    const { data: service } = await supabase.from("services").select("id").eq("id", e.serviceId).eq("business_id", business.id).maybeSingle();
    if (!service) return { ok: false, error: "Pick one of your services." };
  }
  const { data: saved, error } = await createAdminClient()
    .from("quotes")
    .update({ title: e.title || null, note: e.note || null, service_id: e.serviceId, duration_minutes: e.serviceId ? e.minutes : null, lines, total_pence: total, edited_at: new Date().toISOString(), version: version + 1 })
    .eq("id", id)
    .eq("business_id", business.id)
    .eq("status", "draft")
    .eq("version", version)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: "Couldn't save that just now. Try again." };
  if (!saved) return { ok: false, error: "This quote has changed since you opened it. Reload the page to see the latest." };
  revalidatePath("/app", "layout");
  return { ok: true, version: version + 1, message: "Saved." };
}

/** The owner's yes. This is the only way a quote reaches a customer. */
export async function approveQuote(id: string, version: number): Promise<QuoteResult> {
  const { business } = await requireOwner();
  const r = await sendQuote(createAdminClient(), business, id, version);
  if (!r.ok) return r;
  revalidatePath("/app", "layout");
  return { ok: true, how: r.how, message: r.how === "sent" ? "Sent." : "Approved. Send it with your own WhatsApp below." };
}

async function change(id: string, from: Quote["status"][], patch: (q: Quote) => Partial<Quote>, gone: string): Promise<QuoteResult> {
  const { business } = await requireOwner();
  const db = createAdminClient();
  const { data: q } = await db.from("quotes").select("*").eq("id", id).eq("business_id", business.id).maybeSingle<Quote>();
  if (!q || !from.includes(q.status)) return { ok: false, error: gone };
  const { data: saved, error } = await db.from("quotes").update(patch(q)).eq("id", id).eq("version", q.version).in("status", from).select("id").maybeSingle();
  // Only one quote at a time can be in preparation in a chat.
  if (error?.code === "23505") return { ok: false, error: "There's already a newer quote being prepared for this customer. Use that one." };
  if (error || !saved) return { ok: false, error: error ? "Couldn't save that just now. Try again." : gone };
  revalidatePath("/app", "layout");
  return { ok: true };
}

/** Not quoting for this one. */
export async function dismissQuote(id: string): Promise<QuoteResult> {
  return change(id, ["draft", "drafting"], (q) => ({ status: "dismissed", version: q.version + 1 }), "This quote has already been dealt with.");
}

/** Take back a quote that's out, to change it. The customer can't accept it until it's sent again. */
export async function reopenQuote(id: string): Promise<QuoteResult> {
  const now = new Date().toISOString();
  return change(id, ["sent", "declined", "dismissed"], (q) => ({ status: "draft", version: q.version + 1, edited_at: now, drafted_at: now, nudged_at: now, sent_at: null, sent_how: null, valid_until: null, responded_at: null }), "This quote can't be changed now. The customer may have just accepted it.");
}

/** The owner sent it with their own WhatsApp. */
export async function markQuoteSent(id: string): Promise<QuoteResult> {
  return change(id, ["sent"], () => ({ sent_how: "sent" }), "This quote isn't waiting to be sent.");
}
