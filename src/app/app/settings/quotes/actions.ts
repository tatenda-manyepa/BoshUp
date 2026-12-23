"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/app/app/actions";
import { requireOwner } from "@/lib/auth";
import { parsePrice, type QuotePrice } from "@/lib/quotes/rules";

const Settings = z.object({
  quotes_enabled: z.string().optional(),
  quote_valid_days: z.coerce.number().int("Use whole days.").min(1, "Quotes need to last at least a day.").max(180, "Quotes can last up to 180 days."),
  quote_note: z.string().trim().max(600, "Keep the note under 600 letters.").optional(),
});

export async function saveQuoteSettings(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase, business } = await requireOwner();
  const parsed = Settings.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const s = parsed.data;
  const { error } = await supabase
    .from("businesses")
    .update({ quotes_enabled: s.quotes_enabled === "on", quote_valid_days: s.quote_valid_days, quote_note: s.quote_note || null })
    .eq("id", business.id);
  if (error) return { ok: false, error: "Couldn't save that just now. Try again." };
  revalidatePath("/app/settings/quotes");
  return { ok: true, message: "Saved." };
}

const PriceRows = z
  .array(z.object({ id: z.string().uuid().nullable(), name: z.string().trim().max(80, "Keep each name under 80 letters."), unit: z.string().trim().max(20, "Keep units short, like hour or m²."), price: z.string().trim() }))
  .max(200, "That's a long list. Keep it to 200 prices.");

/** Save the whole price list: changed rows, new ones, and any that were removed. */
export async function saveQuotePrices(rows: z.input<typeof PriceRows>): Promise<ActionResult> {
  const { supabase, business } = await requireOwner();
  const parsed = PriceRows.safeParse(rows);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const filled = parsed.data.filter((r) => r.name || r.price);
  const { data: existing, error: readError } = await supabase.from("quote_prices").select("id").eq("business_id", business.id);
  if (readError) return { ok: false, error: "Couldn't save that just now. Try again." };
  const known = new Set((existing ?? []).map((e) => e.id as string));
  const list: Omit<QuotePrice, "created_at">[] = [];
  for (const [i, r] of filled.entries()) {
    if (!r.name) return { ok: false, error: "Every price needs a name." };
    const price_pence = parsePrice(r.price);
    if (!price_pence) return { ok: false, error: `Check the price for "${r.name}". Use an amount like 45 or 45.50.` };
    list.push({ id: r.id && known.has(r.id) ? r.id : randomUUID(), business_id: business.id, name: r.name, unit: r.unit || "each", price_pence, sort: i });
  }
  if (list.length) {
    const { error } = await supabase.from("quote_prices").upsert(list);
    if (error) return { ok: false, error: "Couldn't save that just now. Try again." };
  }
  const gone = [...known].filter((id) => !list.some((l) => l.id === id));
  if (gone.length) {
    const { error } = await supabase.from("quote_prices").delete().eq("business_id", business.id).in("id", gone);
    if (error) return { ok: false, error: "Couldn't remove a price just now. Try again." };
  }
  revalidatePath("/app/settings/quotes");
  return { ok: true, message: "Prices saved." };
}
