import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DateTime } from "luxon";
import { checkSlot, findSlots, slotLabel, type AvailabilityInput } from "@/lib/availability";
import { isMobileBusiness, loadBusy, offersBoth, type BusinessContext } from "@/lib/data";
import { distanceKm, kmToMiles, lookupPostcode, normalisePostcode, type LatLng } from "@/lib/geo";
import { formatPence, priceText } from "@/lib/templates";
import type { Conversation, Customer } from "@/lib/types";
import { notifyOwner } from "@/lib/whatsapp/notify";

export type ToolContext = {
  db: SupabaseClient;
  ctx: BusinessContext;
  conversation: Conversation;
  customer: Customer;
  now: Date;
  /** Filled in as tools run, for logging and tests. */
  actions: string[];
};

const WHERE = {
  type: "string",
  enum: ["customer", "business"],
  description: "Only for businesses that offer both: \"business\" if the customer is coming to the business, \"customer\" if the business goes to them.",
};

export const TOOLS: Anthropic.Tool[] = [
  {
    name: "check_availability",
    description:
      "Find free start times for a service. Returns up to 6 options with exact start times and labels. Always call this before offering times. For mobile businesses pass the customer's postcode.",
    input_schema: {
      type: "object",
      properties: {
        service_id: { type: "string", description: "id of the service from the services list" },
        postcode: { type: "string", description: "Customer's full UK postcode, if known" },
        where: WHERE,
        date_from: { type: "string", description: "Earliest day wanted, YYYY-MM-DD (optional)" },
        date_to: { type: "string", description: "Latest day wanted, YYYY-MM-DD (optional)" },
        part_of_day: { type: "string", enum: ["any", "morning", "afternoon", "evening"], description: "Preferred part of day (optional)" },
      },
      required: ["service_id"],
    },
  },
  {
    name: "book_appointment",
    description:
      "Book a slot the customer has chosen. start must be an exact start value returned by check_availability. Returns ok:true with the status, or ok:false with a reason.",
    input_schema: {
      type: "object",
      properties: {
        service_id: { type: "string" },
        start: { type: "string", description: "ISO start time exactly as returned by check_availability" },
        customer_name: { type: "string" },
        postcode: { type: "string" },
        where: WHERE,
        address: { type: "string", description: "First line of address, if given" },
        job_details: { type: "string", description: "Short summary of the job and the answers to the service's questions" },
      },
      required: ["service_id", "start", "customer_name", "job_details"],
    },
  },
  {
    name: "save_customer_details",
    description: "Save details the customer has shared (name, postcode, address, notes) so they're remembered next time.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string" },
        postcode: { type: "string" },
        where: WHERE,
        address: { type: "string" },
        notes: { type: "string" },
      },
    },
  },
  {
    name: "get_my_bookings",
    description: "List this customer's upcoming bookings (for questions like 'when is my appointment' or before cancelling).",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "cancel_booking",
    description: "Cancel one of this customer's upcoming bookings, after they've clearly asked to cancel.",
    input_schema: {
      type: "object",
      properties: { booking_id: { type: "string" }, reason: { type: "string" } },
      required: ["booking_id"],
    },
  },
  {
    name: "hand_over_to_owner",
    description:
      "Pass the conversation to the owner: emergencies, complaints, anything outside the services or rules, or when stuck. The assistant stops replying in this chat after this.",
    input_schema: {
      type: "object",
      properties: {
        reason: { type: "string", enum: ["emergency", "complaint", "custom_request", "outside_area", "stuck", "asked_for_person", "other"] },
        summary: { type: "string", description: "One or two sentences the owner can act on" },
        urgent: { type: "boolean" },
      },
      required: ["reason", "summary"],
    },
  },
];

type Json = Record<string, unknown>;

function availabilityInput(t: ToolContext, durationMinutes: number, busy: AvailabilityInput["busy"], location: LatLng | null): AvailabilityInput {
  const b = t.ctx.business;
  return {
    timezone: b.timezone,
    now: t.now,
    hours: t.ctx.hours,
    busy,
    durationMinutes,
    bufferMinutes: b.buffer_minutes,
    stepMinutes: b.slot_step_minutes,
    minNoticeHours: b.min_notice_hours,
    maxDaysAhead: b.max_days_ahead,
    location,
  };
}

async function resolveLocation(t: ToolContext, postcodeInput?: string, where?: unknown): Promise<
  { ok: true; location: LatLng | null; postcode: string | null; atBusiness?: boolean } | { ok: false; error: Json }
> {
  const b = t.ctx.business;
  // A customer visiting the business: the job is at the base, whatever their own postcode.
  if (offersBoth(b) && where === "business") {
    return { ok: true, location: { lat: b.home_lat!, lng: b.home_lng! }, postcode: b.home_postcode, atBusiness: true };
  }
  if (offersBoth(b) && where !== "customer") {
    return { ok: false, error: { ok: false, reason: "need_where", message: "Ask whether they're coming to the business or want a visit, then pass where." } };
  }
  const raw = postcodeInput || t.customer.postcode || "";
  if (!raw) {
    if (isMobileBusiness(b)) return { ok: false, error: { ok: false, reason: "need_postcode", message: "Ask for the customer's full postcode first." } };
    return { ok: true, location: null, postcode: null };
  }
  const normal = normalisePostcode(raw);
  if (!normal) return { ok: false, error: { ok: false, reason: "invalid_postcode", message: `"${raw}" doesn't look like a full UK postcode. Ask them to check it.` } };
  const found = await lookupPostcode(normal);
  if (!found) {
    // Unknown or service down: carry on without travel maths rather than block the booking.
    return { ok: true, location: null, postcode: normal };
  }
  if (isMobileBusiness(b)) {
    const miles = kmToMiles(distanceKm({ lat: b.home_lat!, lng: b.home_lng! }, found));
    if (miles > b.travel_radius_miles) {
      return {
        ok: false,
        error: { ok: false, reason: "outside_area", distance_miles: Math.round(miles), radius_miles: b.travel_radius_miles },
      };
    }
  }
  return { ok: true, location: { lat: found.lat, lng: found.lng }, postcode: found.postcode };
}

async function checkAvailability(t: ToolContext, input: Json): Promise<Json> {
  const service = t.ctx.services.find((s) => s.id === input.service_id);
  if (!service) return { ok: false, reason: "unknown_service", message: "Use a service id from the services list." };
  const loc = await resolveLocation(t, input.postcode as string | undefined, input.where);
  if (!loc.ok) return loc.error;

  // Remember the postcode so booking (and next time) doesn't need it again.
  if (!loc.atBusiness && loc.postcode && loc.postcode !== t.customer.postcode) {
    const update = { postcode: loc.postcode, ...(loc.location ?? {}) };
    await t.db.from("customers").update(update).eq("id", t.customer.id);
    Object.assign(t.customer, update);
  }

  const b = t.ctx.business;
  const horizon = new Date(t.now.getTime() + (b.max_days_ahead + 1) * 86_400_000);
  const busy = await loadBusy(t.db, b.id, new Date(t.now.getTime() - 86_400_000), horizon);
  const part = (input.part_of_day as string) || "any";
  let slots = findSlots({
    ...availabilityInput(t, service.duration_minutes, busy, loc.location),
    from: input.date_from as string | undefined,
    to: input.date_to as string | undefined,
    limit: part === "any" ? 6 : 40,
    perDay: part === "any" ? 3 : 20,
  });
  if (part !== "any") {
    slots = slots
      .filter((s) => {
        const hour = DateTime.fromISO(s.start, { zone: b.timezone }).hour;
        return part === "morning" ? hour < 12 : part === "afternoon" ? hour >= 12 && hour < 17 : hour >= 17;
      })
      .slice(0, 6);
  }
  t.actions.push(`check_availability:${service.name}:${slots.length}`);
  return {
    ok: true,
    service: service.name,
    duration_minutes: service.duration_minutes,
    price: priceText(service),
    deposit: service.deposit_pence > 0 ? formatPence(service.deposit_pence) : null,
    postcode: loc.postcode,
    slots: slots.map((s) => ({ start: s.start, label: s.label })),
    note: slots.length ? undefined : "No free times in that range. Offer to look at other days, or hand over.",
  };
}

async function bookAppointment(t: ToolContext, input: Json): Promise<Json> {
  const b = t.ctx.business;
  const service = t.ctx.services.find((s) => s.id === input.service_id);
  if (!service) return { ok: false, reason: "unknown_service" };
  const loc = await resolveLocation(t, input.postcode as string | undefined, input.where);
  if (!loc.ok) return loc.error;

  const start = new Date(String(input.start));
  const end = new Date(start.getTime() + service.duration_minutes * 60_000);
  const busy = await loadBusy(t.db, b.id, new Date(start.getTime() - 86_400_000), new Date(end.getTime() + 86_400_000));
  const check = checkSlot(availabilityInput(t, service.duration_minutes, busy, loc.location), start);
  if (!check.ok) return { ok: false, reason: "slot_unavailable", message: `${check.reason} Check availability again and offer new times.` };

  const status = b.booking_mode === "auto" ? "confirmed" : "pending";
  const name = String(input.customer_name).trim();
  const { data: booking, error } = await t.db
    .from("bookings")
    .insert({
      business_id: b.id,
      customer_id: t.customer.id,
      service_id: service.id,
      starts_at: start.toISOString(),
      ends_at: end.toISOString(),
      status,
      source: t.conversation.channel === "test" ? "test" : t.conversation.channel,
      created_by: "agent",
      postcode: loc.postcode,
      address: loc.atBusiness ? `At ${b.name}` : (input.address as string) || t.customer.address,
      lat: loc.location?.lat ?? null,
      lng: loc.location?.lng ?? null,
      job_details: String(input.job_details ?? ""),
      deposit_status: service.deposit_pence > 0 ? "requested" : "none",
      conversation_id: t.conversation.id,
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23P01") return { ok: false, reason: "slot_unavailable", message: "Someone just took that time. Check availability again." };
    throw new Error(`Booking insert failed: ${error.message}`);
  }

  const customerUpdate: Json = { name };
  if (!loc.atBusiness) {
    if (loc.postcode) customerUpdate.postcode = loc.postcode;
    if (input.address) customerUpdate.address = input.address;
    if (loc.location) Object.assign(customerUpdate, loc.location);
  }
  await t.db.from("customers").update(customerUpdate).eq("id", t.customer.id);
  Object.assign(t.customer, customerUpdate);

  // Record when the first real booking happened (useful for reporting).
  if (!b.first_booking_at && t.conversation.channel !== "test") {
    await t.db.from("businesses").update({ first_booking_at: new Date().toISOString() }).eq("id", b.id).is("first_booking_at", null);
  }

  const label = slotLabel(start.getTime(), b.timezone);
  if (status === "pending" && t.conversation.channel !== "test") {
    await notifyOwner(t.db, b, `New booking request: ${service.name} for ${name}, ${label}. Open BoshUp! to approve.`);
  }
  t.actions.push(`book_appointment:${status}:${service.name}:${label}`);
  return {
    ok: true,
    booking_id: booking.id,
    status,
    when: label,
    service: service.name,
    price: priceText(service),
    deposit: service.deposit_pence > 0 ? formatPence(service.deposit_pence) : null,
    tell_customer:
      status === "pending"
        ? `It's booked in as a request; ${b.owner_name || "the owner"} will confirm shortly.`
        : "It's confirmed.",
  };
}

async function saveCustomerDetails(t: ToolContext, input: Json): Promise<Json> {
  const update: Json = {};
  if (typeof input.name === "string" && input.name.trim()) update.name = input.name.trim();
  if (typeof input.address === "string" && input.address.trim()) update.address = input.address.trim();
  if (typeof input.notes === "string" && input.notes.trim()) {
    update.notes = [t.customer.notes, input.notes.trim()].filter(Boolean).join("\n");
  }
  if (typeof input.postcode === "string" && input.postcode.trim()) {
    const pc = normalisePostcode(input.postcode);
    if (!pc) return { ok: false, reason: "invalid_postcode" };
    update.postcode = pc;
    const found = await lookupPostcode(pc);
    if (found) Object.assign(update, { lat: found.lat, lng: found.lng });
  }
  if (Object.keys(update).length) {
    await t.db.from("customers").update(update).eq("id", t.customer.id);
    Object.assign(t.customer, update);
  }
  t.actions.push("save_customer_details");
  return { ok: true };
}

async function getMyBookings(t: ToolContext): Promise<Json> {
  const { data } = await t.db
    .from("bookings")
    .select("id, starts_at, status, service_id")
    .eq("business_id", t.ctx.business.id)
    .eq("customer_id", t.customer.id)
    .in("status", ["pending", "confirmed"])
    .gte("starts_at", t.now.toISOString())
    .order("starts_at");
  return {
    ok: true,
    bookings: (data ?? []).map((r) => ({
      booking_id: r.id,
      when: slotLabel(Date.parse(r.starts_at), t.ctx.business.timezone),
      status: r.status,
      service: t.ctx.services.find((s) => s.id === r.service_id)?.name ?? "Appointment",
    })),
  };
}

async function cancelBooking(t: ToolContext, input: Json): Promise<Json> {
  const { data: booking } = await t.db
    .from("bookings")
    .select("id, starts_at, status")
    .eq("id", String(input.booking_id))
    .eq("customer_id", t.customer.id)
    .eq("business_id", t.ctx.business.id)
    .maybeSingle();
  if (!booking || !["pending", "confirmed"].includes(booking.status)) return { ok: false, reason: "not_found" };
  await t.db.from("bookings").update({ status: "cancelled" }).eq("id", booking.id);
  const label = slotLabel(Date.parse(booking.starts_at), t.ctx.business.timezone);
  if (t.conversation.channel !== "test") {
    await notifyOwner(t.db, t.ctx.business, `${t.customer.name || "A customer"} cancelled their booking for ${label}.`);
  }
  t.actions.push(`cancel_booking:${label}`);
  return { ok: true, cancelled: label, policy: t.ctx.business.cancellation_policy };
}

async function handOver(t: ToolContext, input: Json): Promise<Json> {
  const urgent = Boolean(input.urgent) || input.reason === "emergency";
  await t.db.from("handovers").insert({
    business_id: t.ctx.business.id,
    conversation_id: t.conversation.id,
    reason: String(input.reason),
    summary: String(input.summary ?? ""),
    urgent,
  });
  await t.db.from("conversations").update({ status: "needs_owner", agent_paused: true }).eq("id", t.conversation.id);
  t.conversation.agent_paused = true;
  if (t.conversation.channel !== "test") {
    await notifyOwner(
      t.db,
      t.ctx.business,
      `${urgent ? "URGENT: " : ""}${t.customer.name || "A customer"} needs you: ${String(input.summary ?? input.reason)}`,
    );
  }
  t.actions.push(`hand_over_to_owner:${input.reason}${urgent ? ":urgent" : ""}`);
  return { ok: true, tell_customer: `${t.ctx.business.owner_name || "The owner"} has been told and will reply personally.` };
}

export async function runTool(t: ToolContext, name: string, input: Json): Promise<Json> {
  switch (name) {
    case "check_availability":
      return checkAvailability(t, input);
    case "book_appointment":
      return bookAppointment(t, input);
    case "save_customer_details":
      return saveCustomerDetails(t, input);
    case "get_my_bookings":
      return getMyBookings(t);
    case "cancel_booking":
      return cancelBooking(t, input);
    case "hand_over_to_owner":
      return handOver(t, input);
    default:
      return { ok: false, reason: `Unknown tool ${name}` };
  }
}
