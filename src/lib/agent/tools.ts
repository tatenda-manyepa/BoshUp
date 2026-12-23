import "server-only";
import { closeDepositLink, createDepositLink } from "@/lib/deposits";
import { tellDoerCancelled } from "@/lib/booking-updates";
import type Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DateTime } from "luxon";
import { checkSlot, findSlots, preferNearby, slotLabel, type AvailabilityInput } from "@/lib/availability";
import { isMobileBusiness, loadBusy, offersBoth, type BusinessContext } from "@/lib/data";
import { distanceKm, kmToMiles, lookupPostcode, normalisePostcode, type LatLng } from "@/lib/geo";
import { formatPence, priceText } from "@/lib/templates";
import type { Conversation, Customer, Service } from "@/lib/types";
import { alertOwner } from "@/lib/owner-alert";
import { requestQuote } from "@/lib/quotes/prepare";
import { bookable, pounds, quotesOn, type Quote } from "@/lib/quotes/rules";
import { answerQuote } from "@/lib/quotes/send";

export type ToolContext = {
  db: SupabaseClient;
  ctx: BusinessContext;
  conversation: Conversation;
  customer: Customer;
  now: Date;
  /** Filled in as tools run, for logging and tests. */
  actions: string[];
};

const QUOTE_ID = { type: "string", description: "Only when booking a quote the customer has accepted: its quote_id from the context, so the quoted price and time are used" };

const WHERE = {
  type: "string",
  enum: ["customer", "business"],
  description: "Only for businesses that offer both, and only for services without a fixed where: \"business\" if the customer is coming to the business, \"customer\" if the business goes to them.",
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
        quote_id: QUOTE_ID,
        date_from: { type: "string", description: "Earliest day wanted, YYYY-MM-DD (optional)" },
        date_to: { type: "string", description: "Latest day wanted, YYYY-MM-DD (optional)" },
        moving_booking_id: { type: "string", description: "When moving an existing booking: its booking_id from get_my_bookings, so its own time doesn't count as taken" },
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
        quote_id: QUOTE_ID,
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
    name: "move_booking",
    description:
      "Move one of this customer's upcoming bookings to a new time they've chosen. start must be an exact start value returned by check_availability. Keeps the job details and anything already paid. Use this to change a time; never cancel and book again.",
    input_schema: {
      type: "object",
      properties: {
        booking_id: { type: "string", description: "booking_id from get_my_bookings" },
        start: { type: "string", description: "ISO start time exactly as returned by check_availability" },
      },
      required: ["booking_id", "start"],
    },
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
    name: "record_feedback",
    description: "Save the customer's answer to an after-job feedback question (see the feedback note in the context). Returns what to say next.",
    input_schema: {
      type: "object",
      properties: {
        booking_id: { type: "string" },
        question: { type: "string", description: "The question they're answering" },
        answer: { type: "string", description: "Their answer, in their words" },
        rating: { type: "integer", minimum: 1, maximum: 5, description: "Only for the 1 to 5 rating question" },
      },
      required: ["booking_id", "question", "answer"],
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

/** Only for businesses with JobQuote switched on. */
const QUOTE_TOOLS: Anthropic.Tool[] = [
  {
    name: "request_quote",
    description:
      "Ask the owner for a written quote for this customer. Call it once you know what they need. If a quote is already being prepared, call it again to add what's new, repeating the whole request. The owner checks the quote before the customer gets it. Returns no price.",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string", description: "The job in 2 to 6 words, e.g. 'Replace bathroom tap'" },
        request: { type: "string", description: "Everything the customer said about the job: what they want, sizes, numbers, materials, access. Facts only, no prices" },
        service_id: { type: "string", description: "id of the closest service, if one fits" },
        postcode: { type: "string", description: "Customer's full UK postcode, if known" },
        customer_name: { type: "string" },
      },
      required: ["title", "request"],
    },
  },
  {
    name: "answer_quote",
    description: "Record that the customer clearly accepted or turned down a quote they've been sent. Only when they say so themselves; a question or 'sounds good, but' isn't a yes.",
    input_schema: {
      type: "object",
      properties: {
        quote_id: { type: "string", description: "The quote_id from the context" },
        answer: { type: "string", enum: ["accept", "decline"] },
      },
      required: ["quote_id", "answer"],
    },
  },
];

export const toolsFor = (ctx: BusinessContext, now: Date): Anthropic.Tool[] => (quotesOn(ctx.business, now) ? [...TOOLS, ...QUOTE_TOOLS] : TOOLS);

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

/**
 * Where this job happens. A service set to "customer" or "business" decides it;
 * otherwise it's what the customer said.
 */
export function effectiveWhere(service: Pick<Service, "location">, where: unknown): unknown {
  return service.location === "customer" || service.location === "business" ? service.location : where;
}

async function resolveLocation(t: ToolContext, postcodeInput: string | undefined, whereInput: unknown, service: Service): Promise<
  { ok: true; location: LatLng | null; postcode: string | null; atBusiness?: boolean } | { ok: false; error: Json }
> {
  const b = t.ctx.business;
  // A service's own where only counts while the business works both ways.
  const where = offersBoth(b) ? effectiveWhere(service, whereInput) : whereInput;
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

type Accepted = Quote & { duration_minutes: number; total_pence: number };

/** The accepted quote being booked: undefined when there isn't one, or a reason it can't be used. */
async function acceptedQuote(t: ToolContext, id: unknown): Promise<{ quote?: Accepted; error?: Json }> {
  if (!id) return {};
  const { data } = await t.db.from("quotes").select("*").eq("id", String(id)).eq("business_id", t.ctx.business.id).eq("customer_id", t.customer.id).maybeSingle<Quote>();
  if (!data) return { error: { ok: false, reason: "unknown_quote", message: "Use a quote_id from the context, or leave it out." } };
  if (data.status !== "accepted") return { error: { ok: false, reason: "quote_not_accepted", message: "They need to accept the quote first (answer_quote)." } };
  if (!bookable(data)) return { error: { ok: false, reason: "owner_arranges", message: `${t.ctx.business.owner_name || "The owner"} arranges the date for this one. Tell the customer they'll be in touch.` } };
  return { quote: data as Accepted };
}

async function checkAvailability(t: ToolContext, input: Json): Promise<Json> {
  const { quote, error: quoteError } = await acceptedQuote(t, input.quote_id);
  if (quoteError) return quoteError;
  const service = t.ctx.services.find((s) => s.id === (quote?.service_id ?? input.service_id));
  if (!service) return { ok: false, reason: "unknown_service", message: "Use a service id from the services list." };
  const loc = await resolveLocation(t, input.postcode as string | undefined, input.where, service);
  if (!loc.ok) return loc.error;

  // Remember the postcode so booking (and next time) doesn't need it again.
  if (!loc.atBusiness && loc.postcode && loc.postcode !== t.customer.postcode) {
    const update = { postcode: loc.postcode, ...(loc.location ?? {}) };
    await t.db.from("customers").update(update).eq("id", t.customer.id);
    Object.assign(t.customer, update);
  }

  const b = t.ctx.business;
  const horizon = new Date(t.now.getTime() + (b.max_days_ahead + 1) * 86_400_000);
  const moving = input.moving_booking_id ? await ownBooking(t, input.moving_booking_id) : null;
  const busy = without(await loadBusy(t.db, b.id, new Date(t.now.getTime() - 86_400_000), horizon), moving);
  const part = (input.part_of_day as string) || "any";
  // A quoted job takes the time the owner set for it; a booking being moved keeps its own length.
  const minutes = quote?.duration_minutes ?? (moving ? (Date.parse(moving.ends_at) - Date.parse(moving.starts_at)) / 60_000 : service.duration_minutes);
  const avail = availabilityInput(t, minutes, busy, loc.location);
  // Route-smart: with a job location, look wider and favour days already working nearby.
  const routeSmart = part === "any" && Boolean(loc.location) && !loc.atBusiness;
  let slots = findSlots({
    ...avail,
    from: input.date_from as string | undefined,
    to: input.date_to as string | undefined,
    limit: part === "any" && !routeSmart ? 6 : 40,
    perDay: part === "any" && !routeSmart ? 3 : 20,
  });
  if (routeSmart) {
    const wide = slots;
    // Spread the non-nearby fallbacks across days, up to 3 a day, like the normal search.
    const perDay = new Map<string, number>();
    const spread = wide.filter((s) => {
      const d = s.start.slice(0, 10);
      const n = perDay.get(d) ?? 0;
      perDay.set(d, n + 1);
      return n < 3;
    });
    slots = preferNearby(avail, [...new Set([...spread, ...wide])], 6);
  }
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
    duration_minutes: minutes,
    price: quote ? pounds(quote.total_pence) : priceText(service),
    deposit: service.deposit_pence > 0 ? formatPence(upfrontPence(service, quote)) : null,
    postcode: loc.postcode,
    slots: slots.map((s) => ({ start: s.start, label: s.label, ...(s.nearby ? { nearby: true } : {}) })),
    note: slots.length ? undefined : "No free times in that range. Offer to look at other days, or hand over.",
  };
}

/** "the £20 deposit" or "the full £80 now". */
function upfrontWords(s: { deposit_pence: number; pay_in_full?: boolean }) {
  return s.pay_in_full ? `the full ${formatPence(s.deposit_pence)} now` : `the ${formatPence(s.deposit_pence)} deposit`;
}

/** What's paid when booking. On a quote, "paid in full" means the quoted total, and a deposit is never more than it. */
function upfrontPence(s: Pick<Service, "deposit_pence" | "pay_in_full">, quote?: Accepted): number {
  if (!quote || s.deposit_pence <= 0) return s.deposit_pence;
  return s.pay_in_full ? quote.total_pence : Math.min(s.deposit_pence, quote.total_pence);
}

async function bookAppointment(t: ToolContext, input: Json): Promise<Json> {
  const b = t.ctx.business;
  const { quote, error: quoteError } = await acceptedQuote(t, input.quote_id);
  if (quoteError) return quoteError;
  const listed = t.ctx.services.find((s) => s.id === (quote?.service_id ?? input.service_id));
  if (!listed) return { ok: false, reason: "unknown_service" };
  if (quote) {
    const { data: already } = await t.db.from("bookings").select("id").eq("quote_id", quote.id).in("status", ["pending", "confirmed", "completed"]).limit(1).maybeSingle();
    if (already) return { ok: false, reason: "already_booked", message: "This quote is already booked. Use get_my_bookings, and move_booking to change the time." };
  }
  const service: Service = quote ? { ...listed, duration_minutes: quote.duration_minutes, deposit_pence: upfrontPence(listed, quote) } : listed;
  const loc = await resolveLocation(t, input.postcode as string | undefined, input.where, service);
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
      deposit_full: service.deposit_pence > 0 && Boolean(service.pay_in_full),
      ...(service.deposit_pence > 0 ? { deposit_pence: service.deposit_pence } : {}),
      conversation_id: t.conversation.id,
      ...(quote ? { quote_id: quote.id, quoted_pence: quote.total_pence } : {}),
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

  // A deposit link on the trader's own Stripe account, when they've connected it.
  let depositLink: string | null = null;
  if (service.deposit_pence > 0 && t.conversation.channel !== "test") {
    depositLink = await createDepositLink(t.db, b, { id: booking.id, starts_at: start.toISOString() }, service).catch((err) => {
      console.error("Deposit link failed", booking.id, err);
      return null;
    });
  }

  const label = slotLabel(start.getTime(), b.timezone);
  if (status === "pending" && t.conversation.channel !== "test") {
    await alertOwner(t.db, b, { title: "New booking request", body: `${service.name} for ${name}, ${label}. Tap to approve.`, url: "/app#needs-you", tag: `booking-${booking.id}` });
  }
  t.actions.push(`book_appointment:${status}:${service.name}:${label}`);
  return {
    ok: true,
    booking_id: booking.id,
    status,
    when: label,
    service: service.name,
    price: quote ? pounds(quote.total_pence) : priceText(service),
    deposit: service.deposit_pence > 0 ? formatPence(service.deposit_pence) : null,
    ...(service.pay_in_full && service.deposit_pence > 0 ? { paid_in_full_when_booking: true } : {}),
    ...(depositLink ? { deposit_link: depositLink } : {}),
    tell_customer:
      (status === "pending"
        ? `It's booked in as a request; ${b.owner_name || "the owner"} will confirm shortly.`
        : "It's confirmed.") +
      (depositLink
        ? ` Include this link to pay ${upfrontWords(service)}, paid straight to ${b.name}: ${depositLink} (it works for 23 hours).`
        : service.deposit_pence > 0
          ? ` Say ${b.owner_name || "the owner"} will send how to pay ${upfrontWords(service)}.`
          : ""),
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

type OwnBooking = {
  id: string;
  service_id: string | null;
  starts_at: string;
  ends_at: string;
  status: string;
  lat: number | null;
  lng: number | null;
  assigned_to: string | null;
  sub_name: string | null;
  handoff_status: string | null;
  deposit_status: string;
  deposit_pence: number | null;
};

/** One of this customer's live bookings with this business, or null. */
async function ownBooking(t: ToolContext, id: unknown): Promise<OwnBooking | null> {
  const { data } = await t.db
    .from("bookings")
    .select("id, service_id, starts_at, ends_at, status, lat, lng, assigned_to, sub_name, handoff_status, deposit_status, deposit_pence")
    .eq("id", String(id))
    .eq("customer_id", t.customer.id)
    .eq("business_id", t.ctx.business.id)
    .maybeSingle<OwnBooking>();
  return data && ["pending", "confirmed"].includes(data.status) ? data : null;
}

/** Busy times without the booking being moved (or its copy in Google Calendar). */
function without(busy: AvailabilityInput["busy"], b: Pick<OwnBooking, "starts_at" | "ends_at"> | null): AvailabilityInput["busy"] {
  if (!b) return busy;
  const ms = (v: string | Date) => new Date(v).getTime();
  return busy.filter((x) => !(ms(x.start) === ms(b.starts_at) && ms(x.end) === ms(b.ends_at)));
}

async function moveBooking(t: ToolContext, input: Json): Promise<Json> {
  const b = t.ctx.business;
  const booking = await ownBooking(t, input.booking_id);
  if (!booking || Date.parse(booking.starts_at) <= t.now.getTime()) return { ok: false, reason: "not_found", message: "Use a booking_id from get_my_bookings." };
  // Someone else is doing it, and their diary isn't the one we check.
  if (booking.assigned_to || booking.sub_name) return { ok: false, reason: "ask_owner", message: "Someone else is doing this job, so hand over to the owner to agree a new time." };
  const start = new Date(String(input.start));
  if (Number.isNaN(start.getTime())) return { ok: false, reason: "slot_unavailable", message: "Use a start value from check_availability." };
  const minutes = (Date.parse(booking.ends_at) - Date.parse(booking.starts_at)) / 60_000;
  const end = new Date(start.getTime() + minutes * 60_000);
  const busy = without(await loadBusy(t.db, b.id, new Date(start.getTime() - 86_400_000), new Date(end.getTime() + 86_400_000)), booking);
  const place = booking.lat != null && booking.lng != null ? { lat: booking.lat, lng: booking.lng } : null;
  const check = checkSlot(availabilityInput(t, minutes, busy, place), start);
  if (!check.ok) return { ok: false, reason: "slot_unavailable", message: `${check.reason} Check availability again and offer new times.` };

  const status = b.booking_mode === "auto" ? "confirmed" : "pending";
  const { data: moved, error } = await t.db
    .from("bookings")
    // A new time needs its own reminder and checklist.
    .update({ starts_at: start.toISOString(), ends_at: end.toISOString(), status, reminder_status: null, reminder_sent_at: null, checklist_status: null })
    .eq("id", booking.id)
    .in("status", ["pending", "confirmed"])
    .select("id")
    .maybeSingle();
  if (error) {
    if ((error as { code?: string }).code === "23P01") return { ok: false, reason: "slot_unavailable", message: "Someone just took that time. Check availability again." };
    throw new Error(`Moving booking failed: ${(error as { message: string }).message}`);
  }
  if (!moved) return { ok: false, reason: "not_found" };

  const was = slotLabel(Date.parse(booking.starts_at), b.timezone);
  const label = slotLabel(start.getTime(), b.timezone);
  const service = t.ctx.services.find((s) => s.id === booking.service_id)?.name ?? "booking";
  if (t.conversation.channel !== "test") {
    await alertOwner(t.db, b, {
      title: status === "pending" ? "New time to approve" : "Booking moved",
      body: `${t.customer.name || "A customer"} moved their ${service} from ${was} to ${label}.${status === "pending" ? " Tap to approve." : ""}`,
      url: status === "pending" ? "/app#needs-you" : "/app/diary",
      tag: `booking-${booking.id}`,
    });
  }
  t.actions.push(`move_booking:${status}:${label}`);
  return {
    ok: true,
    booking_id: booking.id,
    status,
    was,
    when: label,
    service,
    tell_customer:
      (status === "pending" ? `The new time is requested; ${b.owner_name || "the owner"} will confirm shortly.` : "The new time is confirmed.") +
      (booking.deposit_status === "paid" ? " What they've already paid carries over, so there's nothing more to pay now." : ""),
  };
}

async function cancelBooking(t: ToolContext, input: Json): Promise<Json> {
  const booking = await ownBooking(t, input.booking_id);
  if (!booking) return { ok: false, reason: "not_found" };
  await t.db.from("bookings").update({ status: "cancelled" }).eq("id", booking.id);
  await closeDepositLink(t.db, booking.id);
  const paid = booking.deposit_status === "paid" && booking.deposit_pence ? formatPence(booking.deposit_pence) : null;
  const label = slotLabel(Date.parse(booking.starts_at), t.ctx.business.timezone);
  if (t.conversation.channel !== "test") {
    const stillToTell = await tellDoerCancelled(t.db, t.ctx.business, booking, label);
    await alertOwner(t.db, t.ctx.business, {
      title: "Booking cancelled",
      body: `${t.customer.name || "A customer"} cancelled their booking for ${label}.${stillToTell ? ` Let ${stillToTell} know: they were doing it.` : ""}${paid ? ` They'd paid ${paid}: refund it in the Diary under Show cancelled if you want to.` : ""}`,
      url: "/app/diary?cancelled=1",
      tag: `booking-${booking.id}`,
    });
  }
  t.actions.push(`cancel_booking:${label}`);
  return { ok: true, cancelled: label, policy: t.ctx.business.cancellation_policy, ...(paid ? { paid, tell_customer: `They'd paid ${paid}. Don't promise a refund: say ${t.ctx.business.owner_name || "the owner"} has been told and will be in touch about it.` } : {}) };
}

async function recordFeedback(t: ToolContext, input: Json): Promise<Json> {
  const b = t.ctx.business;
  const { data: booking } = await t.db
    .from("bookings")
    .select("id")
    .eq("id", String(input.booking_id))
    .eq("business_id", b.id)
    .eq("customer_id", t.customer.id)
    .maybeSingle();
  if (!booking) return { ok: false, reason: "not_found" };
  const rating = Number.isInteger(input.rating) && (input.rating as number) >= 1 && (input.rating as number) <= 5 ? (input.rating as number) : null;
  const { data: existing } = await t.db.from("job_feedback").select("id, rating, answers").eq("booking_id", booking.id).maybeSingle();
  const answers = [...(Array.isArray(existing?.answers) ? existing.answers : []), { question: String(input.question ?? "").slice(0, 200), answer: String(input.answer ?? "").slice(0, 1000) }];
  const row = { rating: rating ?? existing?.rating ?? null, answers, updated_at: new Date().toISOString() };
  if (existing) await t.db.from("job_feedback").update(row).eq("id", existing.id);
  else await t.db.from("job_feedback").insert({ business_id: b.id, booking_id: booking.id, customer_id: t.customer.id, ...row });
  t.actions.push(`record_feedback${rating ? `:${rating}` : ""}`);

  if (rating != null && rating <= 3 && t.conversation.channel !== "test") {
    await alertOwner(t.db, b, { title: `${rating}/5 from ${t.customer.name || "a customer"}`, body: `"${String(input.answer).slice(0, 200)}"`, url: `/app/inbox/${t.conversation.id}` });
  }
  if (rating != null && rating >= 4 && b.google_review_url) {
    return { ok: true, review_link: b.google_review_url, tell_customer: "Thank them warmly and ask, if they have a minute, to leave a Google review at review_link. Then ask any remaining question." };
  }
  if (rating != null && rating <= 3) {
    return { ok: true, tell_customer: `Say sorry it wasn't better, that ${b.owner_name || "the owner"} will see this personally, and ask any remaining question.` };
  }
  return { ok: true };
}

async function askForQuote(t: ToolContext, input: Json): Promise<Json> {
  const b = t.ctx.business;
  if (!quotesOn(b, t.now)) return { ok: false, reason: "not_available", message: "Use hand_over_to_owner instead." };
  const request = String(input.request ?? "").trim().slice(0, 2000);
  if (!request) return { ok: false, reason: "need_details", message: "Ask what they need first." };
  const service = t.ctx.services.find((s) => s.id === input.service_id) ?? null;
  // Out of the area? Better said now than after the owner has priced it.
  if (isMobileBusiness(b) && !offersBoth(b)) {
    const loc = await resolveLocation(t, input.postcode as string | undefined, undefined, service ?? ({ location: "any" } as Service));
    if (!loc.ok) return loc.error;
  }
  if (input.postcode || input.customer_name) {
    const saved = await saveCustomerDetails(t, { postcode: input.postcode, name: input.customer_name });
    if (!saved.ok) return saved;
  }
  const { updated } = await requestQuote(
    t.db,
    { business: b, conversationId: t.conversation.id, customerId: t.customer.id, isTest: t.conversation.channel === "test", title: String(input.title ?? "").trim().slice(0, 80) || null, request, postcode: t.customer.postcode, serviceId: service?.id ?? null },
    t.now,
  );
  t.actions.push(`request_quote:${updated ? "updated" : "new"}`);
  return { ok: true, tell_customer: `${b.owner_name || "The owner"} will check the quote and it'll come to them in this chat. Don't give or guess a price, and don't promise when.` };
}

async function customerAnswersQuote(t: ToolContext, input: Json): Promise<Json> {
  const b = t.ctx.business;
  const { data: quote } = await t.db.from("quotes").select("*").eq("id", String(input.quote_id)).eq("business_id", b.id).eq("customer_id", t.customer.id).maybeSingle<Quote>();
  if (!quote) return { ok: false, reason: "unknown_quote", message: "Use a quote_id from the context." };
  if (input.answer !== "accept" && input.answer !== "decline") return { ok: false, reason: "unclear", message: "Ask them whether they'd like to go ahead." };
  const accept = input.answer === "accept";
  const r = await answerQuote(t.db, b, quote, accept, quote.version, t.now);
  if (!r.ok) return { ok: false, reason: r.reason, message: r.error };
  t.actions.push(`answer_quote:${input.answer}`);
  if (!accept) return { ok: true, tell_customer: "Thank them for letting you know, and say they're welcome to get in touch any time." };
  return r.bookable
    ? { ok: true, quote_id: quote.id, service_id: quote.service_id, total: pounds(quote.total_pence ?? 0), tell_customer: "Thank them, repeat the total, then call check_availability with this quote_id and service_id and offer times." }
    : { ok: true, total: pounds(quote.total_pence ?? 0), tell_customer: `Thank them, repeat the total, and say ${b.owner_name || "the owner"} has been told and will be in touch to arrange a date.` };
}

async function handOver(t: ToolContext, input: Json): Promise<Json> {
  const urgent = Boolean(input.urgent) || input.reason === "emergency";
  // On a call this is taking a message: the next time they ring, the assistant still answers.
  const pause = t.conversation.channel !== "voice";
  await t.db.from("handovers").insert({
    business_id: t.ctx.business.id,
    conversation_id: t.conversation.id,
    reason: String(input.reason),
    summary: String(input.summary ?? ""),
    urgent,
  });
  await t.db.from("conversations").update({ status: "needs_owner", agent_paused: pause }).eq("id", t.conversation.id);
  t.conversation.agent_paused = pause;
  if (t.conversation.channel !== "test") {
    await alertOwner(t.db, t.ctx.business, {
      title: `${urgent ? "Urgent: " : ""}${t.customer.name || "A customer"} needs you`,
      body: String(input.summary ?? input.reason),
      url: `/app/inbox/${t.conversation.id}`,
      tag: `handover-${t.conversation.id}`,
      urgent,
    });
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
    case "move_booking":
      return moveBooking(t, input);
    case "cancel_booking":
      return cancelBooking(t, input);
    case "hand_over_to_owner":
      return handOver(t, input);
    case "record_feedback":
      return recordFeedback(t, input);
    case "request_quote":
      return askForQuote(t, input);
    case "answer_quote":
      return customerAnswersQuote(t, input);
    default:
      return { ok: false, reason: `Unknown tool ${name}` };
  }
}
