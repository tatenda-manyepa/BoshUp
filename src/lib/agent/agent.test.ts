import { beforeEach, describe, expect, it, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { FakeDb } from "@/test/fake-db";

// Postcode lookups are deterministic in tests (no network).
vi.mock("@/lib/geo", async (orig) => {
  const real = await orig<typeof import("@/lib/geo")>();
  const places: Record<string, { lat: number; lng: number }> = {
    "M14 5RT": { lat: 53.4466, lng: -2.2186 }, // ~3 miles from base
    "LS1 4AP": { lat: 53.7997, lng: -1.5492 }, // Leeds, ~36 miles
  };
  return {
    ...real,
    lookupPostcode: async (pc: string) => {
      const n = real.normalisePostcode(pc);
      return n && places[n] ? { ...places[n], postcode: n } : null;
    },
  };
});

// WhatsApp sends are captured, not sent.
const sent: { to: string; body: string }[] = [];
vi.mock("@/lib/whatsapp/api", async (orig) => {
  const real = await orig<typeof import("@/lib/whatsapp/api")>();
  return {
    ...real,
    sendText: async (_pid: string, _tok: string, to: string, body: string) => {
      sent.push({ to, body });
      return `wamid.out.${sent.length}`;
    },
    markRead: async () => undefined,
  };
});

const { runAgent } = await import("./run");
const { recordInbound, respond } = await import("@/lib/conversations");
const { processWebhook } = await import("@/lib/whatsapp/inbound");
const { buildSystemPrompt } = await import("./prompt");
const { loadBusinessContext } = await import("@/lib/data");

const NOW = new Date("2027-01-11T08:00:00Z"); // Monday 08:00 in London
const BIZ = "b0000000-0000-0000-0000-000000000001";
const SERVICE = "s0000000-0000-0000-0000-000000000001";

let fake: FakeDb;
let db: SupabaseClient;

function seed(overrides: Record<string, unknown> = {}) {
  fake = new FakeDb();
  db = fake as unknown as SupabaseClient;
  fake.table("businesses").push({
    id: BIZ,
    owner_id: "u1",
    name: "Dave's Plumbing",
    business_type: "plumber",
    owner_name: "Dave",
    owner_mobile: null,
    timezone: "Europe/London",
    home_postcode: "M1 1AE",
    home_lat: 53.4808,
    home_lng: -2.2426,
    travel_radius_miles: 10,
    buffer_minutes: 15,
    min_notice_hours: 2,
    max_days_ahead: 14,
    slot_step_minutes: 60,
    booking_mode: "approve",
    agent_enabled: true,
    agent_name: "Jo",
    faqs: null,
    cancellation_policy: null,
    plan: "trial",
    first_booking_at: null,
    created_at: "2027-01-08T09:00:00Z", // 3 days into the 7-day trial at NOW
    ...overrides,
  });
  fake.table("services").push({
    id: SERVICE,
    business_id: BIZ,
    name: "Boiler service",
    description: null,
    duration_minutes: 60,
    price_from_pence: 8000,
    price_to_pence: 11000,
    price_note: null,
    deposit_pence: 0,
    questions: ["Boiler make", "Full postcode"],
    active: true,
    sort: 0,
  });
  for (let d = 1; d <= 5; d++) {
    fake.table("working_hours").push({ id: `h${d}`, business_id: BIZ, weekday: d, start_time: "09:00:00", end_time: "17:00:00" });
  }
}

type Step = (messages: Anthropic.MessageParam[]) => Anthropic.ContentBlock[];

/** A scripted stand-in for Claude: each step returns the next content blocks. */
function scripted(steps: Step[]) {
  const calls: Anthropic.MessageCreateParamsNonStreaming[] = [];
  let i = 0;
  const create = async (params: Anthropic.MessageCreateParamsNonStreaming) => {
    calls.push(structuredClone(params));
    const content = steps[i++](params.messages);
    const toolUse = content.some((c) => c.type === "tool_use");
    return { content, stop_reason: toolUse ? "tool_use" : "end_turn" } as unknown as Anthropic.Message;
  };
  return { create, calls };
}

const text = (t: string) => ({ type: "text", text: t, citations: null }) as Anthropic.ContentBlock;
const tool = (name: string, input: Record<string, unknown>) =>
  ({ type: "tool_use", id: `tu_${name}_${Math.random().toString(36).slice(2, 7)}`, name, input }) as Anthropic.ContentBlock;

/** The JSON result of the most recent tool call Claude made. */
function lastToolResult(messages: Anthropic.MessageParam[]) {
  const last = messages.at(-1)!;
  const block = (last.content as Anthropic.ToolResultBlockParam[]).find((b) => b.type === "tool_result")!;
  return JSON.parse(String(block.content));
}

beforeEach(() => {
  sent.length = 0;
  seed();
});

describe("BoshUp! agent", () => {
  it("checks availability, books a real free slot and replies", async () => {
    const stored = await recordInbound(db, { businessId: BIZ, channel: "test", externalId: "test-session-1", body: "Hi, can you service my Worcester boiler? M14 5RT. I'm Sam" });
    let offered: { start: string; label: string }[] = [];
    const claude = scripted([
      () => [tool("check_availability", { service_id: SERVICE, postcode: "M14 5RT" })],
      (msgs) => {
        offered = lastToolResult(msgs).slots;
        return [tool("book_appointment", { service_id: SERVICE, start: offered[0].start, customer_name: "Sam", postcode: "m145rt", job_details: "Worcester boiler service" })];
      },
      (msgs) => {
        const r = lastToolResult(msgs);
        return [text(`Hi Sam, I'm Jo, Dave's AI assistant. You're booked in for *${r.when}*; Dave will confirm shortly.`)];
      },
    ]);

    const result = await respond(db, stored!.conversation.id, { now: NOW, createMessage: claude.create });

    // Earliest offer respects 2h notice from 08:00 → 10:00 Monday.
    expect(offered[0]).toEqual({ start: "2027-01-11T10:00:00.000Z", label: "Mon 11 Jan, 10am" });
    const bookings = fake.table("bookings");
    expect(bookings).toHaveLength(1);
    expect(bookings[0]).toMatchObject({ status: "pending", source: "test", created_by: "agent", postcode: "M14 5RT", service_id: SERVICE });
    expect(fake.table("customers")[0]).toMatchObject({ name: "Sam", postcode: "M14 5RT" });
    // Test bookings don't start the trial clock.
    expect(fake.table("businesses")[0].first_booking_at).toBeNull();
    expect(result.reply).toContain("Mon 11 Jan, 10am");
    const out = fake.table("messages").filter((m) => m.direction === "out");
    expect(out).toHaveLength(1);
    expect(out[0].author).toBe("agent");
    // The instructions and tools went to Claude, with the system prompt cached.
    const first = claude.calls[0];
    expect((first.system as Anthropic.TextBlockParam[])[0].cache_control).toEqual({ type: "ephemeral" });
    expect(first.tools?.map((t) => (t as Anthropic.Tool).name)).toContain("book_appointment");
  });

  it("fact check: a made-up price is sent back once and fixed", async () => {
    const stored = await recordInbound(db, { businessId: BIZ, channel: "test", externalId: "test-session-fc1", body: "How much is a boiler service?" });
    const claude = scripted([() => [text("It's £65.")], () => [text("A boiler service is £80 to £110.")]]);
    const result = await runAgent(db, { conversationId: stored!.conversation.id, now: NOW, createMessage: claude.create });
    expect(result.reply).toBe("A boiler service is £80 to £110.");
    expect(result.actions).toContain("fact_check:1");
    const correction = claude.calls[1].messages.at(-1)!;
    expect(String(correction.content)).toContain("£65");
  });

  it("fact check: if it's still wrong, the owner takes over", async () => {
    const stored = await recordInbound(db, { businessId: BIZ, channel: "test", externalId: "test-session-fc2", body: "Can you come at 7pm?" });
    const claude = scripted([() => [text("Yes, 6pm is fine.")], () => [text("Sure, 6pm then.")]]);
    const result = await runAgent(db, { conversationId: stored!.conversation.id, now: NOW, createMessage: claude.create });
    expect(result.reply).toContain("Let me check that with Dave");
    expect(result.actions).toContain("fact_check:blocked");
    expect(result.actions.some((a) => a.startsWith("hand_over_to_owner"))).toBe(true);
  });

  it("won't double-book: the next customer is offered a later time with a buffer", async () => {
    fake.table("bookings").push({ id: "existing", business_id: BIZ, starts_at: "2027-01-11T10:00:00.000Z", ends_at: "2027-01-11T11:00:00.000Z", status: "confirmed", lat: null, lng: null });
    const stored = await recordInbound(db, { businessId: BIZ, channel: "test", externalId: "test-session-2", body: "Boiler service please, M14 5RT" });
    let offered: { start: string }[] = [];
    const claude = scripted([
      () => [tool("check_availability", { service_id: SERVICE, postcode: "M14 5RT" })],
      (msgs) => {
        offered = lastToolResult(msgs).slots;
        return [text("I can do 12pm.")];
      },
    ]);
    await runAgent(db, { conversationId: stored!.conversation.id, now: NOW, createMessage: claude.create });
    expect(offered.map((s) => s.start)).not.toContain("2027-01-11T10:00:00.000Z");
    expect(offered.map((s) => s.start)).not.toContain("2027-01-11T11:00:00.000Z"); // 15-min buffer
    expect(offered[0].start).toBe("2027-01-11T12:00:00.000Z");
  });

  it("refuses a booking for a time that isn't free", async () => {
    const stored = await recordInbound(db, { businessId: BIZ, channel: "test", externalId: "test-session-3", body: "Book me Sunday 3am" });
    let result: Record<string, unknown> = {};
    const claude = scripted([
      () => [tool("book_appointment", { service_id: SERVICE, start: "2027-01-17T03:00:00Z", customer_name: "Jo", postcode: "M14 5RT", job_details: "x" })],
      (msgs) => {
        result = lastToolResult(msgs);
        return [text("Sorry, that time isn't available.")];
      },
    ]);
    await runAgent(db, { conversationId: stored!.conversation.id, now: NOW, createMessage: claude.create });
    expect(result).toMatchObject({ ok: false, reason: "slot_unavailable" });
    expect(fake.table("bookings")).toHaveLength(0);
  });

  it("spots a postcode outside the travel area", async () => {
    const stored = await recordInbound(db, { businessId: BIZ, channel: "test", externalId: "test-session-4", body: "Leeds LS1 4AP, boiler service?" });
    let result: Record<string, unknown> = {};
    const claude = scripted([
      () => [tool("check_availability", { service_id: SERVICE, postcode: "LS1 4AP" })],
      (msgs) => {
        result = lastToolResult(msgs);
        return [text("Sorry, that's outside our area.")];
      },
    ]);
    await runAgent(db, { conversationId: stored!.conversation.id, now: NOW, createMessage: claude.create });
    expect(result).toMatchObject({ ok: false, reason: "outside_area", radius_miles: 10 });
  });

  it("follows a service's own where when the business works both ways", async () => {
    seed({ work_mode: "both" });
    // This service always happens at the business: Jo mustn't ask, and no postcode is needed.
    fake.table("services")[0].location = "business";
    const stored = await recordInbound(db, { businessId: BIZ, channel: "test", externalId: "test-session-where", body: "Boiler service please" });
    let result: Record<string, unknown> = {};
    const claude = scripted([
      () => [tool("check_availability", { service_id: SERVICE })],
      (msgs) => {
        result = lastToolResult(msgs);
        return [text("Here are some times.")];
      },
    ]);
    await runAgent(db, { conversationId: stored!.conversation.id, now: NOW, createMessage: claude.create });
    expect(result).toMatchObject({ ok: true, postcode: "M1 1AE" });
    expect((result.slots as unknown[]).length).toBeGreaterThan(0);
    expect(claude.calls[0].system).toEqual(expect.arrayContaining([expect.objectContaining({ text: expect.stringContaining("where: customer always comes to the business") })]));
  });

  it("still asks where for services without a fixed where", async () => {
    seed({ work_mode: "both" });
    const stored = await recordInbound(db, { businessId: BIZ, channel: "test", externalId: "test-session-where-2", body: "Boiler service please" });
    let result: Record<string, unknown> = {};
    const claude = scripted([
      () => [tool("check_availability", { service_id: SERVICE })],
      (msgs) => {
        result = lastToolResult(msgs);
        return [text("Will you come to us, or shall we visit?")];
      },
    ]);
    await runAgent(db, { conversationId: stored!.conversation.id, now: NOW, createMessage: claude.create });
    expect(result).toMatchObject({ ok: false, reason: "need_where" });
  });

  it("records after-job feedback and asks happy customers for a review", async () => {
    fake.table("businesses")[0].google_review_url = "https://g.page/r/dave/review";
    fake.table("bookings").push({ id: "bk-done", business_id: BIZ, service_id: SERVICE, status: "completed", source: "whatsapp", starts_at: "2027-01-08T09:00:00Z", ends_at: "2027-01-08T10:00:00Z", followup_status: "sent", followup_sent_at: "2027-01-10T12:00:00Z" });
    const stored = await recordInbound(db, { businessId: BIZ, channel: "test", externalId: "test-session-fb", body: "5, brilliant" });
    fake.table("bookings").at(-1)!.customer_id = stored!.customer.id;
    let result: Record<string, unknown> = {};
    const claude = scripted([
      () => [tool("record_feedback", { booking_id: "bk-done", question: "How would you rate the job, from 1 to 5?", answer: "5, brilliant", rating: 5 })],
      (msgs) => {
        result = lastToolResult(msgs);
        return [text("Thank you! Would you mind leaving a review?")];
      },
    ]);
    await runAgent(db, { conversationId: stored!.conversation.id, now: NOW, createMessage: claude.create });
    expect(claude.calls[0].system).toEqual(expect.arrayContaining([expect.objectContaining({ text: expect.stringContaining("booking_id=bk-done") })]));
    expect(result).toMatchObject({ ok: true, review_link: "https://g.page/r/dave/review" });
    expect(fake.table("job_feedback")[0]).toMatchObject({ booking_id: "bk-done", rating: 5 });
  });

  it("hands over emergencies and then stays quiet", async () => {
    const stored = await recordInbound(db, { businessId: BIZ, channel: "test", externalId: "test-session-5", body: "I can smell gas!!" });
    const claude = scripted([
      () => [tool("hand_over_to_owner", { reason: "emergency", summary: "Customer smells gas", urgent: true })],
      () => [text("Please call the National Gas Emergency line on 0800 111 999 now. I've told Dave.")],
    ]);
    const first = await runAgent(db, { conversationId: stored!.conversation.id, now: NOW, createMessage: claude.create });
    expect(first.actions).toContain("hand_over_to_owner:emergency:urgent");
    expect(fake.table("handovers")[0]).toMatchObject({ urgent: true, reason: "emergency" });
    expect(fake.table("conversations")[0]).toMatchObject({ status: "needs_owner", agent_paused: true });

    await recordInbound(db, { businessId: BIZ, channel: "test", externalId: "test-session-5", body: "Hello??" });
    const second = await runAgent(db, { conversationId: stored!.conversation.id, now: NOW, createMessage: scripted([]).create });
    expect(second.reply).toBeNull();
  });

  it("stays quiet once the 7-day trial has ended without a plan", async () => {
    seed({ created_at: "2027-01-01T09:00:00Z" });
    const stored = await recordInbound(db, { businessId: BIZ, channel: "test", externalId: "test-session-9", body: "Hi, are you free Friday?" });
    const result = await runAgent(db, { conversationId: stored!.conversation.id, now: NOW, createMessage: scripted([]).create });
    expect(result.reply).toBeNull();
  });

  it("drops its reply if the customer sent another message meanwhile", async () => {
    const stored = await recordInbound(db, { businessId: BIZ, channel: "test", externalId: "test-session-6", body: "Hi" });
    const claude = scripted([
      () => {
        // The customer types again while Claude is thinking.
        fake.table("messages").push({ id: "late", conversation_id: stored!.conversation.id, business_id: BIZ, direction: "in", author: "customer", body: "Actually...", created_at: "2099-01-01T00:00:00Z" });
        return [text("Hi! How can I help?")];
      },
    ]);
    const result = await runAgent(db, { conversationId: stored!.conversation.id, now: NOW, createMessage: claude.create });
    expect(result.superseded).toBe(true);
    expect(result.reply).toBeNull();
  });

  it("auto mode confirms straight away and starts the trial clock for real bookings", async () => {
    seed({ booking_mode: "auto" });
    fake.table("whatsapp_accounts").push({ business_id: BIZ, phone_number_id: "111", status: "connected" });
    fake.table("whatsapp_secrets").push({ business_id: BIZ, access_token: "tok" });
    const stored = await recordInbound(db, { businessId: BIZ, channel: "whatsapp", externalId: "447700900123", phone: "+447700900123", body: "Boiler service, M14 5RT, Sam" });
    const claude = scripted([
      () => [tool("check_availability", { service_id: SERVICE, postcode: "M14 5RT" })],
      (msgs) => [tool("book_appointment", { service_id: SERVICE, start: lastToolResult(msgs).slots[1].start, customer_name: "Sam", job_details: "service" })],
      () => [text("Confirmed!")],
    ]);
    await respond(db, stored!.conversation.id, { now: NOW, createMessage: claude.create });
    expect(fake.table("bookings")[0]).toMatchObject({ status: "confirmed", source: "whatsapp" });
    expect(fake.table("businesses")[0].first_booking_at).not.toBeNull();
    expect(sent).toEqual([{ to: "447700900123", body: "Confirmed!" }]);
  });

  it("builds instructions with honesty rules and the real services", async () => {
    const ctx = await loadBusinessContext(db, BIZ);
    const prompt = buildSystemPrompt(ctx);
    expect(prompt).toContain("Dave's Plumbing's AI assistant");
    expect(prompt).toContain(`id=${SERVICE}`);
    expect(prompt).toContain("£80–£110");
    expect(prompt).toContain("0800 111 999");
    expect(prompt).toContain("travels up to 10 miles from M1 1AE");
  });
});

describe("WhatsApp webhook processing", () => {
  const payload = (id: string, body: string) => ({
    object: "whatsapp_business_account",
    entry: [
      {
        changes: [
          {
            field: "messages",
            value: {
              metadata: { phone_number_id: "111" },
              contacts: [{ wa_id: "447700900123", profile: { name: "Sam P" } }],
              messages: [{ id, from: "447700900123", type: "text", text: { body } }],
            },
          },
        ],
      },
    ],
  });

  beforeEach(() => {
    fake.table("whatsapp_accounts").push({ business_id: BIZ, phone_number_id: "111", status: "connected" });
    fake.table("whatsapp_secrets").push({ business_id: BIZ, access_token: "tok" });
  });

  it("stores the message, replies once, and ignores Meta's retries", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test");
    const runs: string[] = [];
    // processWebhook calls respond() with the real Claude client, so stub the module-level call.
    const conversations = await import("@/lib/conversations");
    const spy = vi.spyOn(conversations, "respond").mockImplementation(async (_db, id) => {
      runs.push(id);
      return { reply: null, actions: [], superseded: false };
    });

    await processWebhook(db, payload("wamid.in.1", "Hi, are you free Thursday?"));
    await processWebhook(db, payload("wamid.in.1", "Hi, are you free Thursday?")); // retry

    const inbound = fake.table("messages").filter((m) => m.direction === "in");
    expect(inbound).toHaveLength(1);
    expect(fake.table("customers")[0]).toMatchObject({ phone: "+447700900123", name: "Sam P", wa_id: "447700900123" });
    expect(fake.table("conversations")[0]).toMatchObject({ channel: "whatsapp", external_id: "447700900123" });
    expect(runs).toHaveLength(1);
    spy.mockRestore();
  });

  it("STOP opts a customer out without waking the assistant, and START opts back in", async () => {
    const conversations = await import("@/lib/conversations");
    const spy = vi.spyOn(conversations, "respond").mockImplementation(async () => ({ reply: null, actions: [], superseded: false }));
    // The reply goes out inside the 24-hour window the customer's STOP just opened.
    await processWebhook(db, payload("wamid.in.stop", "STOP"));
    expect(fake.table("customers")[0].opted_out_at).toBeTruthy();
    expect(sent.at(-1)!.body).toContain("You won't get reminders or follow-up messages");
    await processWebhook(db, payload("wamid.in.start", "start"));
    expect(fake.table("customers")[0].opted_out_at).toBeNull();
    expect(sent.at(-1)!.body).toContain("You're back on");
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("treats the owner texting their own business number as talking to their assistant", async () => {
    fake.table("businesses")[0].owner_mobile = "+447700900123";
    fake.table("businesses")[0].owner_id = "u1";
    fake.table("businesses")[0].owner_whatsapp_chat = true;
    const jo = await import("@/lib/jo/run");
    const histories: unknown[] = [];
    const spy = vi.spyOn(jo, "runJo").mockImplementation(async (_db, args) => {
      histories.push(args.history);
      expect(args.facts).toMatchObject({ channel: "whatsapp", scope: "full" });
      return "Tomorrow you've got Sam's boiler service at 9am.";
    });
    await processWebhook(db, payload("wamid.owner.1", "What's on tomorrow?"));
    await processWebhook(db, payload("wamid.owner.1", "What's on tomorrow?")); // Meta retry
    expect(spy).toHaveBeenCalledTimes(1);
    expect(fake.table("messages")).toHaveLength(0); // never treated as a customer
    expect(fake.table("jo_messages").map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(sent.at(-1)).toMatchObject({ to: "447700900123", body: "Tomorrow you've got Sam's boiler service at 9am." });
    expect(fake.table("businesses")[0].owner_wa_last_inbound_at).toBeTruthy();
    spy.mockRestore();
  });

  it("ignores messages for numbers that aren't connected", async () => {
    const bad = payload("wamid.in.2", "hello");
    bad.entry[0].changes[0].value.metadata.phone_number_id = "999";
    await processWebhook(db, bad);
    expect(fake.table("messages")).toHaveLength(0);
  });
});
