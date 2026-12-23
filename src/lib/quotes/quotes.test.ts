import { beforeEach, describe, expect, it, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { FakeDb } from "@/test/fake-db";
import type { Business, Service } from "@/lib/types";

vi.mock("@/lib/geo", async (orig) => {
  const real = await orig<typeof import("@/lib/geo")>();
  const places: Record<string, { lat: number; lng: number }> = { "M14 5RT": { lat: 53.4466, lng: -2.2186 }, "LS1 4AP": { lat: 53.7997, lng: -1.5492 } };
  return {
    ...real,
    lookupPostcode: async (pc: string) => {
      const n = real.normalisePostcode(pc);
      return n && places[n] ? { ...places[n], postcode: n } : null;
    },
  };
});
const alerts: { title: string; body: string }[] = [];
vi.mock("@/lib/owner-alert", () => ({ alertOwner: async (_d: unknown, _b: unknown, m: { title: string; body: string }) => (alerts.push(m), "push") }));
vi.mock("@/lib/ops-alert", () => ({ opsAlert: async () => true }));
const templates: { name: string; params: string[] }[] = [];
let templateReady = false;
vi.mock("@/lib/whatsapp/handoff-template", async (orig) => ({
  ...(await orig<typeof import("@/lib/whatsapp/handoff-template")>()),
  sendJobTemplate: async (_d: unknown, _b: string, _to: string, name: string, params: string[]) => (templateReady ? (templates.push({ name, params }), "wamid.t") : null),
}));

const rules = await import("./rules");
const { draftQuote, keepQuotesMoving, requestQuote, draftForChat } = await import("./prepare");
const { answerQuote, sendQuote } = await import("./send");
const { quoteNotes } = await import("./chat");
const { runTool, toolsFor } = await import("@/lib/agent/tools");
const { buildSystemPrompt } = await import("@/lib/agent/prompt");
const { loadBusinessContext } = await import("@/lib/data");
const { recordInbound } = await import("@/lib/conversations");

const NOW = new Date("2027-01-11T10:00:00Z"); // Monday 10:00 in London
const BIZ = "b0000000-0000-0000-0000-000000000001";
const TAP = "s0000000-0000-0000-0000-000000000001";
const later = (h: number) => new Date(NOW.getTime() + h * 3_600_000);

let fake: FakeDb;
let db: SupabaseClient;
const business = () => fake.table("businesses")[0] as unknown as Business;
const quote = (i = 0) => fake.table("quotes")[i] as unknown as import("./rules").Quote;

beforeEach(() => {
  alerts.length = templates.length = 0;
  templateReady = false;
  fake = new FakeDb();
  (fake as unknown as { storage: unknown }).storage = { from: () => ({ download: async () => ({ data: new Blob(["jpeg"]), error: null }) }) };
  db = fake as unknown as SupabaseClient;
  fake.table("businesses").push({
    id: BIZ, owner_id: "u1", name: "Dave's Plumbing", business_type: "plumber", trade: "Plumber", owner_name: "Dave", timezone: "Europe/London",
    home_postcode: "M1 1AE", home_lat: 53.4808, home_lng: -2.2426, travel_radius_miles: 10, buffer_minutes: 15, min_notice_hours: 2, max_days_ahead: 14,
    slot_step_minutes: 60, booking_mode: "approve", agent_enabled: true, agent_name: "Jo", plan: "pro", work_mode: "mobile", created_at: "2026-12-01T09:00:00Z",
    first_booking_at: null, faqs: null, cancellation_policy: null, quotes_enabled: true, quote_valid_days: 30, quote_note: "Materials included.",
  });
  const s = (id: string, name: string, from: number | null, to: number | null, extra = {}) => ({ id, business_id: BIZ, name, description: null, duration_minutes: 60, price_from_pence: from, price_to_pence: to, price_note: null, deposit_pence: 0, questions: [], active: true, sort: 0, ...extra });
  fake.table("services").push(s(TAP, "Tap replacement", 6500, 6500, { deposit_pence: 2000 }), s("s2", "Radiator swap", 12000, 20000, { sort: 1 }));
  fake.table("quote_prices").push({ id: "p1", business_id: BIZ, name: "Labour", unit: "hour", price_pence: 4550, sort: 0 });
  for (let d = 1; d <= 5; d++) fake.table("working_hours").push({ id: `h${d}`, business_id: BIZ, weekday: d, start_time: "09:00:00", end_time: "17:00:00" });
});

async function chat(channel: "test" | "whatsapp" = "test", photo = true) {
  const r = await recordInbound(db, { businessId: BIZ, channel, externalId: "447700900111", phone: "+447700900111", profileName: "Sam", body: "[Sent a photo]", ...(photo ? { meta: { media: { kind: "image", path: `${BIZ}/c/1.jpg`, mime: "image/jpeg", size: 100 } } } : {}) });
  fake.table("conversations")[0].last_inbound_at = NOW.toISOString();
  return r!;
}
async function toolContext(channel: "test" | "whatsapp" = "test") {
  const { conversation, customer } = await chat(channel);
  return { db, ctx: await loadBusinessContext(db, BIZ), conversation, customer, now: NOW, actions: [] as string[] };
}
const reply = (answer: unknown, stop = "end_turn") => async () => ({ content: [{ type: "text", text: typeof answer === "string" ? answer : JSON.stringify(answer) }], stop_reason: stop }) as unknown as Anthropic.Message;
const twoTaps = { title: "Replace two taps", lines: [{ ref: "P1", quantity: 2, quantity_from: "customer_said", reason: "They asked for two." }], missing: [], checks: ["Check the stopcock works"] };
const make = async (channel: "test" | "whatsapp" = "whatsapp", answer: unknown = twoTaps) => {
  const c = await chat(channel);
  await requestQuote(db, { business: business(), conversationId: c.conversation.id, customerId: c.customer.id, isTest: channel === "test", title: null, request: "Two taps replaced", postcode: "M14 5RT", serviceId: null }, NOW);
  await draftQuote(db, quote().id, { now: NOW, createMessage: reply(answer) });
  Object.assign(quote(), { number: 7 });
  return c;
};

describe("the sums", () => {
  it("works out totals in whole pence, and never while a price is missing", () => {
    expect(rules.quoteTotal([{ qty: 1.5, unit_pence: 4550 }, { qty: 3, unit_pence: 333 }])).toBe(7824);
    expect(rules.quoteTotal([{ qty: 1, unit_pence: 100 }, { qty: 1, unit_pence: null }])).toBeNull();
    expect(rules.quoteTotal([])).toBeNull();
    expect(rules.notReady([{ name: "Skip", unit: "each", qty: 1, unit_pence: null }])).toContain("Skip");
  });
  it("reads prices the way people type them", () => {
    expect([rules.parsePrice("£1,250.50"), rules.parsePrice("45"), rules.parsePrice("4.5"), rules.parsePrice("abc"), rules.parsePrice("-5"), rules.parsePrice("")]).toEqual([125050, 4500, 450, null, null, null]);
  });
  it("takes prices only from the owner's list, whatever the AI says", () => {
    const entries = rules.priceEntries(fake.table("services") as unknown as Service[], fake.table("quote_prices") as unknown as import("./rules").QuotePrice[]);
    const d = rules.buildDraft(
      {
        title: "Job for £5",
        lines: [
          { ref: "P2", quantity: 1, quantity_from: "seen_in_photo", reason: "Old radiator" },
          { ref: "P2", quantity: 4, quantity_from: "assumed", reason: "again" },
          { ref: "P99", quantity: 1, quantity_from: "assumed", reason: "made up" },
          { ref: "P3", quantity: -2, quantity_from: "assumed", reason: "" },
        ],
        missing: [{ name: "Thermostatic valve", reason: "Needed" }, { name: "Extra £50", reason: "" }],
        checks: ["Charge about £200", "Check the pipe size"],
      },
      entries,
    );
    expect(d.title).toBeNull();
    expect(d.lines.map((l) => [l.name, l.qty, l.unit_pence, l.estimated])).toEqual([["Radiator swap", 1, 12000, true], ["Labour", 1, 4550, true], ["Thermostatic valve", 1, null, true]]);
    expect(d.lines[0].hint).toContain("starts at the lowest");
    expect(d.checks).toEqual(['Check how many for "Labour".', "Check the pipe size"]);
  });
  it("lasts to the end of the last day, over a clock change too", () => {
    expect(rules.validUntil(new Date("2027-03-20T10:00:00Z"), 10, "Europe/London")).toBe("2027-03-30T22:59:59.999Z");
  });
  it("comes with every plan and the trial", () => {
    const b = business();
    expect(rules.quotesOn(b, NOW)).toBe(true);
    expect(rules.quotesOn({ ...b, plan: "starter" }, NOW)).toBe(true);
    expect(rules.quotesOn({ ...b, plan: "cancelled" }, NOW)).toBe(false);
    expect(rules.quotesOn({ ...b, plan: "trial", created_at: "2027-01-10T09:00:00Z" }, NOW)).toBe(true);
    expect(rules.quotesOn({ ...b, quotes_enabled: false }, NOW)).toBe(false);
    expect(rules.quotesOn({ ...b, suspended_at: NOW.toISOString() }, NOW)).toBe(false);
  });
});

describe("drafting", () => {
  it("drafts from the photos and the owner's prices, tells the owner, and sends the customer nothing", async () => {
    let asked: Anthropic.MessageCreateParamsNonStreaming | null = null;
    const c = await chat("whatsapp");
    await requestQuote(db, { business: business(), conversationId: c.conversation.id, customerId: c.customer.id, isTest: false, title: null, request: "Two taps", postcode: null, serviceId: null }, NOW);
    const before = fake.table("messages").length;
    expect(await draftQuote(db, quote().id, { now: NOW, createMessage: async (p) => ((asked = p), reply(twoTaps)()) })).toBe("drafted");
    expect(quote()).toMatchObject({ status: "draft", total_pence: 13000, title: "Replace two taps", service_id: TAP, duration_minutes: 120, note: "Materials included.", by_ai: true });
    expect(fake.table("messages").length).toBe(before);
    expect(alerts[0].title).toBe("Quote for Sam ready to check");
    const sent = JSON.stringify(asked);
    expect(sent).toContain('"type":"image"');
    expect(sent).not.toMatch(/£|6500|65\.00|4550/); // the AI is never shown a price
  });
  it("tries once more after a failure, then leaves it for the owner to price", async () => {
    const c = await chat("whatsapp");
    await requestQuote(db, { business: business(), conversationId: c.conversation.id, customerId: c.customer.id, isTest: false, title: "Taps", request: "Two taps", postcode: null, serviceId: null }, NOW);
    expect(await draftQuote(db, quote().id, { now: NOW, createMessage: reply(twoTaps, "refusal") })).toBe("retry");
    expect(await draftQuote(db, quote().id, { now: NOW, createMessage: reply("not json") })).toBe("blank");
    expect(quote()).toMatchObject({ status: "draft", lines: [], total_pence: null, by_ai: false, title: "Taps" });
    expect(alerts).toHaveLength(1);
  });
  it("finishes a draft that was cut off, without two runs doing the same one", async () => {
    const c = await chat("whatsapp");
    await requestQuote(db, { business: business(), conversationId: c.conversation.id, customerId: c.customer.id, isTest: false, title: null, request: "Two taps", postcode: null, serviceId: null }, NOW);
    Object.assign(quote(), { attempts: 1, draft_started_at: NOW.toISOString(), created_at: NOW.toISOString() });
    expect(await draftQuote(db, quote().id, { now: later(0.01), createMessage: reply(twoTaps) })).toBe("skipped");
    expect((await keepQuotesMoving(db, later(0.25), { createMessage: reply(twoTaps) })).drafted).toBe(1);
    expect(quote().status).toBe("draft");
  });
  it("adds to the open quote, redrafts it, and drops a draft of the older request", async () => {
    const c = await make();
    const again = (request: string) => requestQuote(db, { business: business(), conversationId: c.conversation.id, customerId: c.customer.id, isTest: false, title: null, request, postcode: null, serviceId: null }, NOW);
    expect(await again("Three taps")).toEqual({ updated: true });
    expect(fake.table("quotes")).toHaveLength(1);
    expect(quote()).toMatchObject({ status: "drafting", request: "Three taps" });
    // The customer adds something while Claude is still thinking.
    const r = await draftQuote(db, quote().id, { now: NOW, createMessage: async () => (await again("Four taps"), reply(twoTaps)()) });
    expect(r).toBe("skipped");
    expect(quote()).toMatchObject({ status: "drafting", request: "Four taps" });
    await draftForChat(db, c.conversation.id, { now: NOW, createMessage: reply(twoTaps) });
    expect(quote().status).toBe("draft");
  });
  it("keeps the owner's own prices when the customer adds something", async () => {
    const c = await make();
    Object.assign(quote(), { edited_at: NOW.toISOString(), total_pence: 9900 });
    const v = quote().version;
    await requestQuote(db, { business: business(), conversationId: c.conversation.id, customerId: c.customer.id, isTest: false, title: null, request: "And a shower", postcode: null, serviceId: null }, NOW);
    expect(quote()).toMatchObject({ status: "draft", total_pence: 9900, version: v + 1 });
    expect(alerts.at(-1)!.title).toBe("A quote needs another look");
  });
  it("nudges the owner once, in the daytime", async () => {
    await make();
    expect((await keepQuotesMoving(db, later(2))).nudged).toBe(0);
    expect((await keepQuotesMoving(db, later(10))).nudged).toBe(0); // 8pm
    expect((await keepQuotesMoving(db, later(4))).nudged).toBe(1);
    expect((await keepQuotesMoving(db, later(5))).nudged).toBe(0);
  });
});

describe("sending and answering", () => {
  it("sends only the version the owner saw, once", async () => {
    await make("test");
    const { id, version } = quote();
    expect(await sendQuote(db, business(), id, version - 1, NOW)).toMatchObject({ ok: false });
    expect(await sendQuote(db, business(), id, version, NOW)).toMatchObject({ ok: true, how: "sent" });
    expect(await sendQuote(db, business(), id, version, NOW)).toMatchObject({ ok: false, error: "This quote has already been sent." });
    const out = fake.table("messages").filter((m) => m.direction === "out");
    expect(out).toHaveLength(1);
    expect(out[0].body).toContain("£130.00");
    expect(out[0].meta).toMatchObject({ buttons: ["Yes, go ahead", "I have a question"] });
  });
  it("won't send with a missing price, without a plan, or for another business", async () => {
    await make("test", { ...twoTaps, missing: [{ name: "New valve", reason: "" }] });
    const { id, version } = quote();
    expect(await sendQuote(db, business(), id, version, NOW)).toMatchObject({ ok: false, error: 'Add a price for "New valve" first.' });
    expect(await sendQuote(db, { ...business(), plan: "cancelled" }, id, version, NOW)).toMatchObject({ ok: false });
    expect(await sendQuote(db, { ...business(), id: "other" }, id, version, NOW)).toMatchObject({ ok: false });
    expect(quote().status).toBe("draft");
  });
  it("uses the template after 24 hours, or gives the owner the message to send", async () => {
    await make();
    templateReady = true;
    fake.table("conversations")[0].last_inbound_at = later(-30).toISOString();
    expect(await sendQuote(db, business(), quote().id, quote().version, NOW)).toMatchObject({ ok: true, how: "sent" });
    expect(templates[0]).toMatchObject({ name: "quote_ready", params: ["Sam", "Dave's Plumbing", "Replace two taps, £130.00 in total, valid until Wednesday 10 February", expect.stringContaining("/quote/")] });
    templateReady = false;
    Object.assign(quote(), { status: "draft" });
    const r = await sendQuote(db, business(), quote().id, quote().version, NOW);
    expect(r).toMatchObject({ ok: true, how: "manual", share: expect.stringContaining("https://wa.me/447700900111?text=") });
    expect(quote()).toMatchObject({ status: "sent", sent_how: "manual" });
  });
  it("replaces the last quote in the chat only once the new one goes", async () => {
    const c = await make("test");
    await sendQuote(db, business(), quote().id, quote().version, NOW);
    await requestQuote(db, { business: business(), conversationId: c.conversation.id, customerId: c.customer.id, isTest: true, title: null, request: "Three taps", postcode: null, serviceId: null }, NOW);
    await draftQuote(db, quote(1).id, { now: NOW, createMessage: reply(twoTaps) });
    expect(quote(0).status).toBe("sent");
    await sendQuote(db, business(), quote(1).id, quote(1).version, NOW);
    expect([quote(0).status, quote(1).status]).toEqual(["replaced", "sent"]);
  });
  it("accepts only the price shown, once, and in time", async () => {
    await make();
    const q = { ...quote() };
    expect(await answerQuote(db, business(), q, true, q.version, NOW)).toMatchObject({ ok: false, reason: "gone" }); // not approved yet
    templateReady = true;
    fake.table("conversations")[0].last_inbound_at = null;
    await sendQuote(db, business(), q.id, q.version, NOW);
    const sent = { ...quote() };
    expect(await answerQuote(db, business(), sent, true, sent.version - 1, NOW)).toMatchObject({ ok: false, reason: "changed" });
    expect(await answerQuote(db, business(), sent, true, sent.version, later(24 * 31))).toMatchObject({ ok: false, reason: "expired" });
    expect(await answerQuote(db, { ...business(), suspended_at: "x" }, sent, true, sent.version, NOW)).toMatchObject({ ok: false });
    expect(await answerQuote(db, business(), sent, true, sent.version, NOW)).toMatchObject({ ok: true, bookable: true });
    // A second tap from a stale page.
    expect(await answerQuote(db, business(), sent, false, sent.version, NOW)).toMatchObject({ ok: false });
    expect(quote().status).toBe("accepted");
    expect(alerts.at(-1)!.title).toBe("Sam accepted your quote");
  });
  it("puts it under Needs you when the owner has to agree the date", async () => {
    await make();
    Object.assign(quote(), { status: "sent", service_id: null, valid_until: later(48).toISOString() });
    expect(await answerQuote(db, business(), { ...quote() }, true, quote().version, NOW)).toMatchObject({ ok: true, bookable: false });
    expect(fake.table("handovers")[0]).toMatchObject({ reason: "quote_accepted" });
  });
});

describe("the assistant", () => {
  it("only has the quote tools when quotes are on", async () => {
    const ctx = await loadBusinessContext(db, BIZ);
    expect(toolsFor(ctx, NOW).map((t) => t.name)).toContain("request_quote");
    expect(buildSystemPrompt(ctx, NOW)).toContain("# Quotes");
    ctx.business.plan = "starter";
    expect(toolsFor(ctx, NOW).map((t) => t.name)).toContain("request_quote");
    ctx.business.quotes_enabled = false;
    expect(toolsFor(ctx, NOW).map((t) => t.name)).not.toContain("request_quote");
    expect(buildSystemPrompt(ctx, NOW)).not.toContain("# Quotes");
    expect(buildSystemPrompt(ctx, NOW)).toContain("a custom quote");
  });
  it("asks for a quote without learning a price, and checks the area first", async () => {
    const t = await toolContext();
    expect(await runTool(t, "request_quote", { title: "Taps", request: "Two taps" })).toMatchObject({ ok: false, reason: "need_postcode" });
    expect(await runTool(t, "request_quote", { title: "Taps", request: "Two taps", postcode: "LS1 4AP" })).toMatchObject({ ok: false, reason: "outside_area" });
    const r = await runTool(t, "request_quote", { title: "Taps", request: "Two taps", postcode: "M14 5RT", customer_name: "Sam" });
    expect(r.ok).toBe(true);
    expect(JSON.stringify(r)).not.toContain("£");
    expect(quote()).toMatchObject({ status: "drafting", photos: [`${BIZ}/c/1.jpg`], is_test: true, postcode: "M14 5RT" });
    await draftQuote(db, quote().id, { now: NOW, createMessage: reply(twoTaps) });
    const notes = (await quoteNotes(db, business(), t.customer.id, NOW)).join();
    expect(notes).toContain("with Dave to check");
    expect(notes).not.toMatch(/£|130/);
  });
  it("books an accepted quote at the quoted price and length, once", async () => {
    const t = await toolContext();
    await runTool(t, "request_quote", { title: "Taps", request: "Two taps", postcode: "M14 5RT" });
    await draftQuote(db, quote().id, { now: NOW, createMessage: reply(twoTaps) });
    const id = quote().id;
    expect(await runTool(t, "answer_quote", { quote_id: id, answer: "accept" })).toMatchObject({ ok: false, reason: "gone" });
    expect(await runTool(t, "check_availability", { service_id: TAP, quote_id: id })).toMatchObject({ ok: false, reason: "quote_not_accepted" });
    await sendQuote(db, business(), id, quote().version, NOW);
    expect((await quoteNotes(db, business(), t.customer.id, NOW)).join()).toContain("total £130.00");
    expect(await runTool(t, "answer_quote", { quote_id: id, answer: "accept" })).toMatchObject({ ok: true, total: "£130.00" });
    const slots = (await runTool(t, "check_availability", { service_id: "s2", quote_id: id })) as { duration_minutes: number; price: string; deposit: string; slots: { start: string }[] };
    expect(slots).toMatchObject({ duration_minutes: 120, price: "£130.00", deposit: "£20" });
    const book = { service_id: TAP, quote_id: id, start: slots.slots[0].start, customer_name: "Sam", job_details: "Two taps" };
    expect(await runTool(t, "book_appointment", book)).toMatchObject({ ok: true, price: "£130.00" });
    const b = fake.table("bookings")[0] as { starts_at: string; ends_at: string };
    expect(b).toMatchObject({ quote_id: id, quoted_pence: 13000, service_id: TAP });
    expect(Date.parse(b.ends_at) - Date.parse(b.starts_at)).toBe(120 * 60_000);
    expect(await runTool(t, "book_appointment", book)).toMatchObject({ ok: false, reason: "already_booked" });
    expect(await quoteNotes(db, business(), t.customer.id, NOW)).toEqual([]);
  });
  it("never uses another customer's quote", async () => {
    const t = await toolContext();
    fake.table("quotes").push({ id: "q-other", business_id: BIZ, customer_id: "someone-else", status: "accepted", service_id: TAP, duration_minutes: 60, total_pence: 100 });
    expect(await runTool(t, "check_availability", { service_id: TAP, quote_id: "q-other" })).toMatchObject({ ok: false, reason: "unknown_quote" });
    expect(await runTool(t, "answer_quote", { quote_id: "q-other", answer: "accept" })).toMatchObject({ ok: false });
  });
});
