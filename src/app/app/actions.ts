"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireBusiness } from "@/lib/auth";
import { deliver, recordInbound, respond } from "@/lib/conversations";
import { slotLabel } from "@/lib/availability";
import { createAdminClient } from "@/lib/supabase/admin";
import { tellDoerCancelled, updateCustomer } from "@/lib/booking-updates";
import { closeDepositLink } from "@/lib/deposits";
import { toE164 } from "@/lib/format";
import { lookupPostcode, normalisePostcode } from "@/lib/geo";
import { draftForChat } from "@/lib/quotes/prepare";
import { MEDIA_BUCKET, mediaPath, storedMedia } from "@/lib/media";
import type { Booking, Conversation, Message } from "@/lib/types";

const MAX_PRACTICE_A_DAY = 150;

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

async function loadOwnBooking(id: string) {
  const { supabase, business } = await requireBusiness();
  // RLS limits this to the signed-in user's business.
  const { data: booking } = await supabase.from("bookings").select("*").eq("id", id).single<Booking>();
  if (!booking) throw new Error("Booking not found");
  return { supabase, business, booking };
}

export async function approveBooking(id: string): Promise<ActionResult> {
  const { supabase, business, booking } = await loadOwnBooking(id);
  if (booking.status !== "pending") return { ok: false, error: "This booking isn't waiting for approval." };
  // Only if it's still waiting: the customer may have cancelled a second ago.
  const { data: approved, error } = await supabase.from("bookings").update({ status: "confirmed" }).eq("id", id).eq("status", "pending").select("id").maybeSingle();
  if (error || !approved) return { ok: false, error: error ? "Couldn't approve that just now. Try again." : "This booking isn't waiting for approval any more." };
  if (!business.first_booking_at && booking.source !== "test") {
    // Billing fields are protected from owners, so the server sets the trial clock.
    await createAdminClient().from("businesses").update({ first_booking_at: new Date().toISOString() }).eq("id", business.id).is("first_booking_at", null);
  }
  const when = slotLabel(Date.parse(booking.starts_at), business.timezone);
  await updateCustomer(createAdminClient(), business, id, {
    text: `Good news: ${business.owner_name || business.name} has confirmed your booking for *${when}*. See you then!`,
    update: `your booking for ${when} is confirmed.`,
  });
  revalidatePath("/app", "layout");
  return { ok: true };
}

export async function declineBooking(id: string): Promise<ActionResult> {
  const { supabase, business, booking } = await loadOwnBooking(id);
  if (booking.status !== "pending") return { ok: false, error: "This booking isn't waiting for approval." };
  const { error } = await supabase.from("bookings").update({ status: "cancelled" }).eq("id", id);
  if (error) return { ok: false, error: "Couldn't decline that just now. Try again." };
  const db = createAdminClient();
  await closeDepositLink(db, id);
  const when = slotLabel(Date.parse(booking.starts_at), business.timezone);
  await updateCustomer(db, business, id, {
    text: `Sorry, ${when} doesn't work after all. Reply here and I'll find you another time.`,
    update: `sorry, ${when} doesn't work after all. Reply here to pick another time.`,
  });
  revalidatePath("/app", "layout");
  return { ok: true };
}

export async function setBookingStatus(id: string, status: "completed" | "no_show" | "cancelled"): Promise<ActionResult> {
  const { supabase, business, booking } = await loadOwnBooking(id);
  if (!["completed", "no_show", "cancelled"].includes(status)) return { ok: false, error: "Pick what happened." };
  const live = ["pending", "confirmed"].includes(booking.status);
  if (status === "cancelled" && !live) return { ok: false, error: "This booking has already finished or been cancelled." };
  const { error } = await supabase.from("bookings").update({ status }).eq("id", id);
  if (error) return { ok: false, error: "Couldn't save that just now. Try again." };
  if (status === "cancelled") {
    const db = createAdminClient();
    const when = slotLabel(Date.parse(booking.starts_at), business.timezone);
    await closeDepositLink(db, id);
    // Tidying up an old booking isn't news to the customer.
    if (Date.parse(booking.starts_at) > Date.now()) {
      await updateCustomer(db, business, id, {
        text: `Sorry, ${business.owner_name || business.name} has had to cancel your booking for ${when}. Reply here and I'll find you another time.`,
        update: `sorry, your booking for ${when} has been cancelled. Reply here to pick another time.`,
      });
    }
    const stillToTell = await tellDoerCancelled(db, business, booking, when);
    revalidatePath("/app", "layout");
    return { ok: true, message: stillToTell ? `Cancelled. Let ${stillToTell} know: they were doing it.` : "Cancelled." };
  }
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

  if (!start.isValid) return { ok: false, error: "Pick a date and time." };

  // Saved as +44…, so reminders can reach them on WhatsApp.
  const phone = m.customerPhone ? toE164(m.customerPhone) : null;
  if (m.customerPhone && !phone) return { ok: false, error: "That phone number doesn't look right. Try 07… or +44…" };
  const postcode = m.postcode ? (normalisePostcode(m.postcode) ?? m.postcode) : null;
  const place = postcode ? await lookupPostcode(postcode).catch(() => null) : null;

  // Someone who's been before keeps their history, rather than being added twice.
  let customer: { id: string } | null = null;
  if (phone) {
    const { data: known } = await supabase.from("customers").select("id, name, postcode").eq("business_id", business.id).eq("phone", phone).maybeSingle<{ id: string; name: string | null; postcode: string | null }>();
    if (known) {
      customer = known;
      const gaps = { ...(known.name ? {} : { name: m.customerName }), ...(known.postcode || !postcode ? {} : { postcode }) };
      if (Object.keys(gaps).length) await supabase.from("customers").update(gaps).eq("id", known.id);
    }
  }
  if (!customer) {
    const { data: added, error: custErr } = await supabase
      .from("customers")
      .insert({ business_id: business.id, name: m.customerName, phone, postcode, lat: place?.lat ?? null, lng: place?.lng ?? null })
      .select("id")
      .single();
    if (custErr || !added) return { ok: false, error: "Couldn't save that customer just now. Try again." };
    customer = added;
  }

  const { error } = await supabase.from("bookings").insert({
    business_id: business.id,
    customer_id: customer.id,
    service_id: service.id,
    starts_at: start.toUTC().toISO(),
    ends_at: end.toUTC().toISO(),
    status: "confirmed",
    source: "manual",
    created_by: "owner",
    postcode,
    lat: place?.lat ?? null,
    lng: place?.lng ?? null,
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
  const text = body.trim();
  if (!text) return { ok: false, error: "Type a message." };
  return practise(sessionId, text);
}

const MAX_PRACTICE_PHOTO = 900 * 1024;

/** A photo in the practise chat (the page shrinks it first), so quotes from photos can be tried without WhatsApp. */
export async function sendTestPhoto(sessionId: string, form: FormData): Promise<ActionResult> {
  const { business } = await requireBusiness();
  const file = form.get("photo");
  if (!(file instanceof File) || file.type !== "image/jpeg" || file.size === 0 || file.size > MAX_PRACTICE_PHOTO) return { ok: false, error: "That photo couldn't be used. Try another." };
  const path = mediaPath(business.id, "practice", randomUUID(), file.type);
  const { error } = await createAdminClient().storage.from(MEDIA_BUCKET).upload(path, await file.arrayBuffer(), { contentType: file.type });
  if (error) {
    console.error("Practice photo not saved", error);
    return { ok: false, error: "That photo didn't upload. Try again." };
  }
  return practise(sessionId, "[Sent a photo]", { media: { kind: "image", path, mime: file.type, size: file.size } });
}

/** After the reply shows: draft the quote asked for in the practise chat, if there is one. */
export async function draftTestQuote(sessionId: string): Promise<{ quoteId: string | null }> {
  const { supabase, business } = await requireBusiness();
  const { data: conversation } = await supabase.from("conversations").select("id").eq("business_id", business.id).eq("channel", "test").eq("external_id", sessionId).maybeSingle();
  if (!conversation) return { quoteId: null };
  await draftForChat(createAdminClient(), conversation.id);
  // Prices are the owner's, so only they get the link (row security hides quotes from the team).
  const { data: quote } = await supabase.from("quotes").select("id").eq("conversation_id", conversation.id).eq("status", "draft").limit(1).maybeSingle();
  revalidatePath("/app", "layout");
  return { quoteId: quote?.id ?? null };
}

async function practise(sessionId: string, text: string, meta?: Record<string, unknown>): Promise<ActionResult> {
  const { business } = await requireBusiness();
  if (!/^[a-z0-9-]{8,64}$/.test(sessionId)) return { ok: false, error: "Bad session." };
  const db = createAdminClient();
  // Each practise message costs a real AI reply, so there's a generous daily limit.
  const { count } = await db.from("messages").select("id, conversations!inner(channel)", { count: "exact", head: true }).eq("business_id", business.id).eq("direction", "in").eq("conversations.channel", "test").gte("created_at", new Date(Date.now() - 86_400_000).toISOString());
  if ((count ?? 0) >= MAX_PRACTICE_A_DAY) return { ok: false, error: `That's plenty of practice for one day (${MAX_PRACTICE_A_DAY} messages). Carry on tomorrow, or connect WhatsApp for the real thing.` };
  const stored = await recordInbound(db, {
    businessId: business.id,
    channel: "test",
    externalId: sessionId,
    profileName: null,
    body: text,
    meta,
  });
  if (!stored) return { ok: false, error: "Message not saved." };
  try {
    await respond(db, stored.conversation.id);
  } catch (err) {
    console.error("Test chat failed", err);
    return { ok: false, error: `${business.agent_name || "Jo"} couldn't reply just now. Try again in a minute.` };
  }
  revalidatePath("/app/try");
  return { ok: true };
}

export async function resetTestChat(sessionId: string): Promise<ActionResult> {
  const { supabase, business } = await requireBusiness();
  await supabase.from("bookings").update({ status: "cancelled" }).eq("business_id", business.id).eq("source", "test").in("status", ["pending", "confirmed"]);
  const { data: conversation } = await supabase.from("conversations").select("id").eq("business_id", business.id).eq("channel", "test").eq("external_id", sessionId).maybeSingle();
  if (conversation) {
    const db = createAdminClient();
    const { data: sent } = await db.from("messages").select("meta").eq("conversation_id", conversation.id).eq("direction", "in").returns<Pick<Message, "meta">[]>();
    const photos = (sent ?? []).map((m) => storedMedia(m.meta)?.path).filter((p): p is string => Boolean(p?.startsWith(`${business.id}/practice/`)));
    if (photos.length) await db.storage.from(MEDIA_BUCKET).remove(photos);
    await db.from("quotes").delete().eq("conversation_id", conversation.id).eq("is_test", true);
    await supabase.from("conversations").delete().eq("id", conversation.id);
  }
  revalidatePath("/app", "layout");
  return { ok: true };
}
