import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DateTime } from "luxon";
import { slotLabel } from "@/lib/availability";
import { deliver } from "@/lib/conversations";
import type { Booking, Business, Conversation } from "@/lib/types";

/**
 * Diary changes the owner can ask Jo to make (in the app or by WhatsApp).
 * Each one checks the booking belongs to this business, and tells the customer
 * where it should. Uses the server's database client.
 */
export type OwnerActionResult = { ok: true; done: string } | { ok: false; reason: string };

async function ownBooking(db: SupabaseClient, business: Business, id: string): Promise<Booking | null> {
  const { data } = await db.from("bookings").select("*").eq("id", id).eq("business_id", business.id).maybeSingle<Booking>();
  return data ?? null;
}

async function tellCustomer(db: SupabaseClient, booking: Booking, text: string) {
  if (!booking.conversation_id) return;
  const { data: conversation } = await db.from("conversations").select("*").eq("id", booking.conversation_id).maybeSingle<Conversation>();
  if (conversation) await deliver(db, conversation, "agent", text);
}

export async function approveBookingFor(db: SupabaseClient, business: Business, id: string): Promise<OwnerActionResult> {
  const booking = await ownBooking(db, business, id);
  if (!booking) return { ok: false, reason: "not_found" };
  if (booking.status !== "pending") return { ok: false, reason: `It's ${booking.status}, not waiting for approval.` };
  await db.from("bookings").update({ status: "confirmed" }).eq("id", id);
  if (!business.first_booking_at && booking.source !== "test") {
    await db.from("businesses").update({ first_booking_at: new Date().toISOString() }).eq("id", business.id).is("first_booking_at", null);
  }
  const when = slotLabel(Date.parse(booking.starts_at), business.timezone);
  await tellCustomer(db, booking, `Good news: ${business.owner_name || business.name} has confirmed your booking for *${when}*. See you then!`);
  return { ok: true, done: `Approved ${when}. The customer has been told.` };
}

export async function declineBookingFor(db: SupabaseClient, business: Business, id: string): Promise<OwnerActionResult> {
  const booking = await ownBooking(db, business, id);
  if (!booking) return { ok: false, reason: "not_found" };
  if (!["pending", "confirmed"].includes(booking.status)) return { ok: false, reason: `It's already ${booking.status}.` };
  await db.from("bookings").update({ status: "cancelled" }).eq("id", id);
  const when = slotLabel(Date.parse(booking.starts_at), business.timezone);
  await tellCustomer(
    db,
    booking,
    booking.status === "pending"
      ? `Sorry, ${when} doesn't work after all. Reply here and I'll find you another time.`
      : `Sorry, ${business.owner_name || business.name} can't make your booking on ${when} after all. Reply here and I'll find you another time.`,
  );
  return { ok: true, done: `Cancelled ${when}. The customer has been told and asked to pick another time.` };
}

export async function markJobFor(db: SupabaseClient, business: Business, id: string, status: "completed" | "no_show"): Promise<OwnerActionResult> {
  const booking = await ownBooking(db, business, id);
  if (!booking) return { ok: false, reason: "not_found" };
  await db.from("bookings").update({ status }).eq("id", id);
  return { ok: true, done: status === "completed" ? "Marked as done." : "Marked as a no-show." };
}

/** Days off (whole days, in the business's time zone). */
export async function addTimeOffFor(db: SupabaseClient, business: Business, from: string, to: string, reason?: string): Promise<OwnerActionResult> {
  const start = DateTime.fromISO(from, { zone: business.timezone });
  const end = DateTime.fromISO(to || from, { zone: business.timezone });
  if (!start.isValid || !end.isValid || end < start) return { ok: false, reason: "Dates should be YYYY-MM-DD, with the end on or after the start." };
  const { error } = await db.from("time_off").insert({
    business_id: business.id,
    starts_at: start.startOf("day").toUTC().toISO(),
    ends_at: end.endOf("day").toUTC().toISO(),
    reason: reason?.slice(0, 120) || null,
  });
  if (error) return { ok: false, reason: error.message };
  const { count } = await db
    .from("bookings")
    .select("id", { count: "exact", head: true })
    .eq("business_id", business.id)
    .in("status", ["pending", "confirmed"])
    .gte("starts_at", start.startOf("day").toUTC().toISO()!)
    .lte("starts_at", end.endOf("day").toUTC().toISO()!);
  const clash = count ? ` Heads up: ${count} booking${count === 1 ? " is" : "s are"} already in those days, so they're still on.` : "";
  return { ok: true, done: `Blocked ${start.toFormat("ccc d LLL")}${end > start ? ` to ${end.toFormat("ccc d LLL")}` : ""}. Jo won't offer those days.${clash}` };
}
