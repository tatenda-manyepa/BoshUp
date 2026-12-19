"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireBusiness } from "@/lib/auth";
import { deliver, recordInbound, respond } from "@/lib/conversations";
import { slotLabel } from "@/lib/availability";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Booking, Conversation } from "@/lib/types";

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

async function loadOwnBooking(id: string) {
  const { supabase, business } = await requireBusiness();
  // RLS limits this to the signed-in user's business.
  const { data: booking } = await supabase.from("bookings").select("*").eq("id", id).single<Booking>();
  if (!booking) throw new Error("Booking not found");
  return { supabase, business, booking };
}

async function tellCustomer(booking: Booking, text: string) {
  if (!booking.conversation_id) return;
  const db = createAdminClient();
  const { data: conversation } = await db.from("conversations").select("*").eq("id", booking.conversation_id).single<Conversation>();
  if (conversation) await deliver(db, conversation, "agent", text);
}

export async function approveBooking(id: string): Promise<ActionResult> {
  const { supabase, business, booking } = await loadOwnBooking(id);
  if (booking.status !== "pending") return { ok: false, error: "This booking isn't waiting for approval." };
  await supabase.from("bookings").update({ status: "confirmed" }).eq("id", id);
  if (!business.first_booking_at && booking.source !== "test") {
    // Billing fields are protected from owners, so the server sets the trial clock.
    await createAdminClient().from("businesses").update({ first_booking_at: new Date().toISOString() }).eq("id", business.id).is("first_booking_at", null);
  }
  await tellCustomer(booking, `Good news: ${business.owner_name || business.name} has confirmed your booking for *${slotLabel(Date.parse(booking.starts_at), business.timezone)}*. See you then!`);
  revalidatePath("/app", "layout");
  return { ok: true };
}

export async function declineBooking(id: string): Promise<ActionResult> {
  const { supabase, business, booking } = await loadOwnBooking(id);
  await supabase.from("bookings").update({ status: "cancelled" }).eq("id", id);
  await tellCustomer(
    booking,
    `Sorry, ${slotLabel(Date.parse(booking.starts_at), business.timezone)} doesn't work after all. Reply here and I'll find you another time.`,
  );
  revalidatePath("/app", "layout");
  return { ok: true };
}

export async function setBookingStatus(id: string, status: "completed" | "no_show" | "cancelled"): Promise<ActionResult> {
  const { supabase } = await loadOwnBooking(id);
  await supabase.from("bookings").update({ status }).eq("id", id);
  revalidatePath("/app", "layout");
  return { ok: true };
}

const ManualBooking = z.object({
  customerName: z.string().trim().min(1, "Add the customer's name."),
  customerPhone: z.string().trim().optional(),
  serviceId: z.string().uuid("Pick a service."),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date."),
  time: z.string().regex(/^\d{2}:\d{2}$/, "Pick a time."),
  postcode: z.string().trim().optional(),
  notes: z.string().trim().optional(),
});

export async function createManualBooking(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase, business } = await requireBusiness();
  const parsed = ManualBooking.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const m = parsed.data;
  const { data: service } = await supabase.from("services").select("id, duration_minutes").eq("id", m.serviceId).single();
  if (!service) return { ok: false, error: "Service not found." };

  const { DateTime } = await import("luxon");
  const start = DateTime.fromISO(`${m.date}T${m.time}`, { zone: business.timezone });
  const end = start.plus({ minutes: service.duration_minutes });

  const { data: customer, error: custErr } = await supabase
    .from("customers")
    .insert({ business_id: business.id, name: m.customerName, phone: m.customerPhone || null, postcode: m.postcode || null })
    .select("id")
    .single();
  if (custErr) return { ok: false, error: custErr.code === "23505" ? "A customer with that phone number already exists." : custErr.message };

  const { error } = await supabase.from("bookings").insert({
    business_id: business.id,
    customer_id: customer.id,
    service_id: service.id,
    starts_at: start.toUTC().toISO(),
    ends_at: end.toUTC().toISO(),
    status: "confirmed",
    source: "manual",
    created_by: "owner",
    postcode: m.postcode || null,
    job_details: m.notes || null,
  });
  if (error) return { ok: false, error: error.code === "23P01" ? "That clashes with another booking." : error.message };
  revalidatePath("/app", "layout");
  return { ok: true, message: "Booking added." };
}

// ---- Conversations ---------------------------------------------------------

async function loadOwnConversation(id: string) {
  const { supabase, business } = await requireBusiness();
  const { data: conversation } = await supabase.from("conversations").select("*").eq("id", id).single<Conversation>();
  if (!conversation) throw new Error("Conversation not found");
  return { supabase, business, conversation };
}

/** The owner writes to the customer. BoshUp! steps back in that chat until resumed. */
export async function sendOwnerMessage(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const id = String(form.get("conversationId"));
  const body = String(form.get("body") ?? "").trim();
  if (!body) return { ok: false, error: "Write a message first." };
  const { supabase, conversation } = await loadOwnConversation(id);
  await supabase.from("conversations").update({ agent_paused: true }).eq("id", id);
  const result = await deliver(createAdminClient(), conversation, "owner", body);
  revalidatePath(`/app/inbox/${id}`);
  return result.ok ? { ok: true } : { ok: false, error: result.error };
}

export async function setAgentPaused(id: string, paused: boolean): Promise<ActionResult> {
  const { supabase } = await loadOwnConversation(id);
  await supabase
    .from("conversations")
    .update({ agent_paused: paused, ...(paused ? {} : { status: "open" }) })
    .eq("id", id);
  if (!paused) {
    await supabase.from("handovers").update({ resolved_at: new Date().toISOString() }).eq("conversation_id", id).is("resolved_at", null);
  }
  revalidatePath(`/app/inbox/${id}`);
  revalidatePath("/app", "layout");
  return { ok: true };
}

export async function resolveHandover(id: string): Promise<ActionResult> {
  const { supabase } = await requireBusiness();
  await supabase.from("handovers").update({ resolved_at: new Date().toISOString() }).eq("id", id);
  revalidatePath("/app", "layout");
  return { ok: true };
}

// ---- Try BoshUp! (test chat) ---------------------------------------------------

/** Send a message as a pretend customer and get BoshUp!'s real reply. Bookings are marked as tests. */
export async function sendTestMessage(sessionId: string, body: string): Promise<ActionResult> {
  const { business } = await requireBusiness();
  const text = body.trim();
  if (!text) return { ok: false, error: "Type a message." };
  if (!/^[a-z0-9-]{8,64}$/.test(sessionId)) return { ok: false, error: "Bad session." };
  const db = createAdminClient();
  const stored = await recordInbound(db, {
    businessId: business.id,
    channel: "test",
    externalId: sessionId,
    profileName: null,
    body: text,
  });
  if (!stored) return { ok: false, error: "Message not saved." };
  try {
    await respond(db, stored.conversation.id);
  } catch (err) {
    console.error("Test chat failed", err);
    return { ok: false, error: `${business.agent_name || "Jo"} couldn't reply. Check ANTHROPIC_API_KEY is set.` };
  }
  revalidatePath("/app/try");
  return { ok: true };
}

export async function resetTestChat(sessionId: string): Promise<ActionResult> {
  const { supabase, business } = await requireBusiness();
  await supabase.from("bookings").update({ status: "cancelled" }).eq("business_id", business.id).eq("source", "test").in("status", ["pending", "confirmed"]);
  await supabase.from("conversations").delete().eq("business_id", business.id).eq("channel", "test").eq("external_id", sessionId);
  revalidatePath("/app", "layout");
  return { ok: true };
}
