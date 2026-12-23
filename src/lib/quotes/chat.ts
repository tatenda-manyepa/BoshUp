import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Business } from "@/lib/types";
import { bookable, isExpired, pounds, qtyText, quoteName, validDay, type Quote } from "./rules";
import { quoteLink } from "./send";

const RECENT_DAYS = 90;

/** What the assistant needs to know about this customer's quotes. A quote the owner hasn't approved never shows its price. */
export async function quoteNotes(db: SupabaseClient, business: Business, customerId: string, now = new Date()): Promise<string[]> {
  const { data } = await db
    .from("quotes")
    .select("*")
    .eq("business_id", business.id)
    .eq("customer_id", customerId)
    .in("status", ["drafting", "draft", "sent", "accepted"])
    .gte("created_at", new Date(now.getTime() - RECENT_DAYS * 86_400_000).toISOString())
    .order("created_at", { ascending: false })
    .limit(4)
    .returns<Quote[]>();
  const owner = business.owner_name || "the owner";
  const notes: string[] = [];
  for (const q of data ?? []) {
    const job = q.title ? `"${q.title}"` : "their job";
    if (q.status === "drafting" || q.status === "draft") {
      notes.push(`A quote for ${job} is with ${owner} to check. It has no price you can give yet. What you passed on: ${q.request ?? ""}. If they add or change something, call request_quote again with the whole request.`);
      continue;
    }
    const head = `${quoteName(q)} (quote_id=${q.id}) for ${job}, total ${pounds(q.total_pence ?? 0)}`;
    if (q.status === "sent") {
      if (isExpired(q, now)) notes.push(`${head}, ran out on ${validDay(q.valid_until!, business.timezone)}. It can't be accepted any more: offer to ask ${owner} for a new one (request_quote).`);
      else notes.push(`${head}, was sent to them and is valid until ${validDay(q.valid_until!, business.timezone)}: ${quoteLink(q)}. It covers: ${q.lines.map((l) => [l.name, qtyText(l)].filter(Boolean).join(" ")).join("; ")}.${q.note ? ` Note: ${q.note}` : ""} If they clearly say yes ("Yes, go ahead"), call answer_quote. Answer questions only from what's written here; otherwise hand over to ${owner}.`);
      continue;
    }
    const { data: booked } = await db.from("bookings").select("id").eq("quote_id", q.id).in("status", ["pending", "confirmed", "completed"]).limit(1).maybeSingle();
    if (booked) continue;
    notes.push(
      bookable(q)
        ? `${head}, was accepted but isn't booked yet. To book it, call check_availability and book_appointment with service_id=${q.service_id} and this quote_id.`
        : `${head}, was accepted. ${owner} is arranging the date with them directly.`,
    );
  }
  return notes;
}
