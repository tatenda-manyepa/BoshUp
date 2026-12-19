import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DateTime } from "luxon";
import { slotLabel } from "@/lib/availability";
import type { BusinessContext } from "@/lib/data";
import { lookupPostcode, normalisePostcode, type LatLng } from "@/lib/geo";
import { addTimeOffFor, approveBookingFor, declineBookingFor, markJobFor } from "@/lib/owner-actions";
import { findShops, mapsSearchLink, SHOP_KINDS, type ShopKind } from "./shops";

export type JoToolContext = { db: SupabaseClient; ctx: BusinessContext; now: Date; actions?: string[] };

export const JO_TOOLS: Anthropic.Tool[] = [
  {
    name: "get_jobs",
    description: "The owner's booked jobs (confirmed and waiting for approval) with time, service, customer, postcode, address and the job details the customer gave.",
    input_schema: {
      type: "object",
      properties: { range: { type: "string", enum: ["today", "tomorrow", "next_7_days"], description: "Which jobs (default next_7_days)" } },
    },
  },
  {
    name: "find_nearby_shops",
    description:
      "Find the nearest shops, trade counters, merchants, or the tip (recycling_tip: recycling centres and waste transfer stations), near a job's postcode or the owner's base. Returns real places from OpenStreetMap with distance, address, opening hours if known, a map link, and a Google Maps search link for more.",
    input_schema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: [...SHOP_KINDS], description: "What sort of shop" },
        what: { type: "string", description: "What they need, in plain words, e.g. '15mm compression fittings' (used for the Maps search link)" },
        postcode: { type: "string", description: "Full UK postcode to search near, e.g. the job's. Leave out to use the owner's base." },
      },
      required: ["kind", "what"],
    },
  },
  {
    name: "change_booking",
    description:
      "Change a booking in the diary, only when the owner has clearly asked: approve a request, cancel/decline it (the customer is told and offered another time), or mark it done or a no-show. booking_id comes from get_jobs.",
    input_schema: {
      type: "object",
      properties: {
        booking_id: { type: "string" },
        action: { type: "string", enum: ["approve", "cancel", "done", "no_show"] },
      },
      required: ["booking_id", "action"],
    },
  },
  {
    name: "block_days_off",
    description: "Block whole days so no bookings are offered (holiday, day off), only when the owner has clearly asked.",
    input_schema: {
      type: "object",
      properties: {
        from: { type: "string", description: "First day, YYYY-MM-DD" },
        to: { type: "string", description: "Last day, YYYY-MM-DD (same as from for one day)" },
        reason: { type: "string" },
      },
      required: ["from"],
    },
  },
];

type Json = Record<string, unknown>;

async function getJobs(t: JoToolContext, input: Json): Promise<Json> {
  const b = t.ctx.business;
  const now = DateTime.fromJSDate(t.now, { zone: b.timezone });
  const range = input.range === "today" || input.range === "tomorrow" ? input.range : "next_7_days";
  const from = range === "tomorrow" ? now.plus({ days: 1 }).startOf("day") : range === "today" ? now.startOf("day") : now;
  const to = range === "today" ? now.endOf("day") : range === "tomorrow" ? now.plus({ days: 1 }).endOf("day") : now.plus({ days: 7 }).endOf("day");
  const { data } = await t.db
    .from("bookings")
    .select("id, starts_at, status, source, postcode, address, job_details, customer_id, service_id")
    .eq("business_id", b.id)
    .in("status", ["pending", "confirmed"])
    .gte("starts_at", from.toUTC().toISO()!)
    .lte("starts_at", to.toUTC().toISO()!)
    .order("starts_at")
    .limit(30);
  const rows = data ?? [];
  const customerIds = [...new Set(rows.map((r) => r.customer_id).filter(Boolean))] as string[];
  const { data: customers } = customerIds.length ? await t.db.from("customers").select("id, name").in("id", customerIds) : { data: [] };
  const names = new Map((customers ?? []).map((c: { id: string; name: string | null }) => [c.id, c.name]));
  return {
    ok: true,
    range,
    jobs: rows.map((r) => ({
      booking_id: r.id,
      when: slotLabel(Date.parse(r.starts_at), b.timezone),
      status: r.status === "pending" ? "waiting for your approval" : "confirmed",
      test: r.source === "test" || undefined,
      service: t.ctx.services.find((s) => s.id === r.service_id)?.name ?? "Appointment",
      customer: (r.customer_id && names.get(r.customer_id)) || "Customer",
      postcode: r.postcode,
      address: r.address,
      job_details: r.job_details,
    })),
  };
}

async function findNearbyShops(t: JoToolContext, input: Json): Promise<Json> {
  const b = t.ctx.business;
  const kind = (SHOP_KINDS as readonly string[]).includes(String(input.kind)) ? (input.kind as ShopKind) : "trade_counter";
  const what = String(input.what || kind.replace(/_/g, " ")).slice(0, 80);
  let at: LatLng | null = null;
  let near = b.home_postcode ?? "";
  const pc = typeof input.postcode === "string" ? normalisePostcode(input.postcode) : null;
  if (pc) {
    const found = await lookupPostcode(pc);
    if (found) {
      at = found;
      near = found.postcode;
    }
  }
  if (!at && b.home_lat != null && b.home_lng != null) at = { lat: b.home_lat, lng: b.home_lng };
  if (!at) return { ok: false, reason: "no_location", message: "Ask which postcode to search near." };
  const shops = await findShops(kind, at);
  return {
    ok: true,
    near,
    shops,
    more: mapsSearchLink(what, near),
    note: shops.length ? "Stock and opening hours can change: suggest a quick call first." : "No shops found on the map nearby. Give the Google Maps link instead.",
  };
}

export async function runJoTool(t: JoToolContext, name: string, input: Json): Promise<Json> {
  switch (name) {
    case "get_jobs":
      return getJobs(t, input);
    case "find_nearby_shops":
      return findNearbyShops(t, input);
    case "change_booking": {
      const id = String(input.booking_id ?? "");
      const b = t.ctx.business;
      const r =
        input.action === "approve"
          ? await approveBookingFor(t.db, b, id)
          : input.action === "cancel"
            ? await declineBookingFor(t.db, b, id)
            : input.action === "done" || input.action === "no_show"
              ? await markJobFor(t.db, b, id, input.action === "done" ? "completed" : "no_show")
              : ({ ok: false, reason: "Unknown action" } as const);
      t.actions?.push(`change_booking:${input.action}:${r.ok}`);
      return r;
    }
    case "block_days_off": {
      const r = await addTimeOffFor(t.db, t.ctx.business, String(input.from ?? ""), String(input.to ?? input.from ?? ""), input.reason as string | undefined);
      t.actions?.push(`block_days_off:${r.ok}`);
      return r;
    }
    default:
      return { ok: false, reason: `Unknown tool ${name}` };
  }
}
