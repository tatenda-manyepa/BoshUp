"use server";
import { revalidatePath } from "next/cache";
import type { Quote } from "@/lib/quotes/rules";
import { answerQuote, inviteToBook } from "@/lib/quotes/send";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Business } from "@/lib/types";

/** The customer accepts or turns down their quote. No account needed: the private link is the key. */
export async function respondToQuote(token: string, version: number, accept: boolean): Promise<{ ok: boolean; error?: string }> {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{30,}$/.test(token)) return { ok: false, error: "That link isn't right." };
  const db = createAdminClient();
  const { data: quote } = await db.from("quotes").select("*").eq("token", token).maybeSingle<Quote>();
  const { data: business } = quote ? await db.from("businesses").select("*").eq("id", quote.business_id).maybeSingle<Business>() : { data: null };
  if (!quote || !business) return { ok: false, error: "This quote isn't available any more." };
  const r = await answerQuote(db, business, quote, accept === true, Number(version));
  revalidatePath(`/quote/${token}`);
  if (!r.ok) return { ok: false, error: r.error };
  // Their answer is saved whatever happens to the message.
  if (accept) await inviteToBook(db, business, r.quote).catch((err) => console.error("Quote thank-you not sent", quote.id, err));
  return { ok: true };
}
