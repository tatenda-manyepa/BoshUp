import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { FakeDb } from "@/test/fake-db";

/** Whole phone calls, with Twilio, Retell and WhatsApp played by the fetch below. */
process.env.TWILIO_ACCOUNT_SID = "AC1";
process.env.TWILIO_AUTH_TOKEN = "twilio-token";
process.env.TWILIO_MESSAGING_SERVICE_SID = "MG1";
process.env.TWILIO_VOICE_BUNDLE_SID = "BU1";
process.env.RETELL_API_KEY = "retell-key";
process.env.NEXT_PUBLIC_APP_URL = "https://boshup.test";

const texts: { to: string; body: string }[] = [];
const templates: { name: string; params: string[] }[] = [];
type Register = { agent_override: { agent: Record<string, unknown>; retell_llm: { general_prompt: string; begin_message: string; general_tools: { name: string; url?: string }[] } } };
let registered: Register[] = [];
let retellDown = false;
const released: string[] = [];
vi.stubGlobal("fetch", async (input: string | URL, init?: { method?: string; body?: unknown }) => {
  const url = String(input);
  const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
  if (url.includes("api.retellai.com")) {
    if (retellDown) return json({ message: "down" }, 500);
    if (url.endsWith("/list-voices")) return json([
      { voice_id: "costly", voice_name: "Pricey", gender: "female", provider: "elevenlabs", accent: "British" },
      { voice_id: "us", voice_name: "Texan", gender: "female", provider: "cartesia", accent: "American" },
      { voice_id: "tom", voice_name: "Tom", gender: "male", provider: "cartesia", accent: "British" },
      { voice_id: "amy", voice_name: "Amy", gender: "female", provider: "cartesia", accent: "British" },
    ]);
    if (url.endsWith("/create-retell-llm")) return json({ llm_id: "llm_1" });
    if (url.endsWith("/create-agent")) return json({ agent_id: "agent_1" });
    if (url.endsWith("/v2/register-phone-call")) {
      registered.push(JSON.parse(String(init?.body)));
      return json({ call_id: `call_${registered.length}` });
    }
    if (url.includes("/v2/get-call/")) return json({ call_id: "call_1", duration_ms: 61_000, transcript_object: [{ role: "user", content: "Hello?" }] });
  }
  if (url.includes("Messages.json")) {
    const p = new URLSearchParams(String(init?.body));
    texts.push({ to: p.get("To")!, body: p.get("Body")! });
    return json({});
  }
  if (url.includes("IncomingPhoneNumbers/") && init?.method === "DELETE") {
    released.push(url);
    return new Response(null, { status: 204 });
  }
  return json({ status: 404, result: null }, 404); // postcodes.io: unknown, carry on without a map
});
vi.mock("@/lib/whatsapp/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/whatsapp/api")>()),
  sendTemplate: async (_p: string, _t: string, _to: string, name: string, _l: string, params: string[]) => {
    templates.push({ name, params });
    return `wamid.${templates.length}`;
  },
}));
const alerts: { title: string; body: string }[] = [];
vi.mock("@/lib/owner-alert", () => ({ alertOwner: async (_d: unknown, _b: unknown, m: { title: string; body: string }) => void alerts.push(m) }));
const ops: string[] = [];
vi.mock("@/lib/ops-alert", () => ({ opsAlert: async (key: string) => void ops.push(key) }));

const { answerCall, afterDial, callTool, callEvent, keepCallsTidy } = await import("./calls");
const { verifyRetell } = await import("./retell");
const { verifyTwilio } = await import("./twilio");
const { processWebhook } = await import("@/lib/whatsapp/inbound");
const { updateCustomer } = await import("@/lib/booking-updates");
const { factCheck } = await import("@/lib/agent/fact-check");
const rules = await import("./rules");
type Business = import("@/lib/types").Business;

const NOW = new Date("2027-01-11T10:00:00Z"); // a Monday
const SAM = "+447700900123";
const LINE = "+441332000000";
let fake: FakeDb;
let db: SupabaseClient;
const ring = (sid = "CA1", from = SAM, now = NOW) => answerCall(db, { CallSid: sid, From: from, To: LINE }, now);
const call = (i = 0) => fake.table("voice_calls")[i];
const biz = () => fake.table("businesses")[0];
const whatsapp = () => {
  fake.table("whatsapp_accounts").push({ business_id: "b", phone_number_id: "111", waba_id: "w", status: "connected", display_phone: "+44 7700 900999", template_statuses: { job_update: "APPROVED", call_followup: "APPROVED" } });
  fake.table("whatsapp_secrets").push({ business_id: "b", access_token: "tok" });
};
const end = (over: Record<string, unknown> = {}, id = "call_1") => callEvent(db, "call_ended", { call_id: id, duration_ms: 90_000, transcript_object: [{ role: "agent", content: "Hi, you've reached Dave's Plumbing." }, { role: "user", content: "Hi, it's Sam" }], ...over }, NOW);

beforeEach(() => {
  texts.length = templates.length = alerts.length = ops.length = released.length = 0;
  registered = [];
  retellDown = false;
  fake = new FakeDb();
  db = fake as unknown as SupabaseClient;
  fake.table("businesses").push({ id: "b", owner_id: "u", name: "Dave's Plumbing", owner_name: "Dave", owner_mobile: "+447700900001", business_type: "plumber", timezone: "Europe/London", home_lat: null, home_lng: null, travel_radius_miles: 0, buffer_minutes: 0, min_notice_hours: 2, max_days_ahead: 14, slot_step_minutes: 60, booking_mode: "auto", agent_enabled: true, agent_name: "Jo", agent_avatar: "jo", plan: "pro", slug: "daves", created_at: "2026-12-01T00:00:00Z" });
  fake.table("services").push({ id: "s1", business_id: "b", name: "Boiler service", duration_minutes: 60, price_from_pence: 8000, price_to_pence: null, price_note: null, deposit_pence: 0, questions: [], active: true, sort: 0 });
  for (let d = 1; d <= 5; d++) fake.table("working_hours").push({ business_id: "b", weekday: d, start_time: "09:00:00", end_time: "17:00:00" });
  fake.table("phone_lines").push({ business_id: "b", number: LINE, twilio_sid: "PN1", ai_on: true, voice_id: null, first_call_at: null, minutes_alert: null, ending_at: null, created_at: "2027-01-01" });
});

describe("a call the assistant answers", () => {
  it("is sent to Retell with this business's facts, an AI and recording notice, and a British voice at the standard rate", async () => {
    const xml = await ring();
    expect(xml).toContain("sip:call_1@sip.retellai.com");
    const { agent, retell_llm } = registered[0].agent_override;
    expect(agent).toMatchObject({ voice_id: "amy", language: "en-GB", data_storage_retention_days: 7, max_call_duration_ms: 600_000 });
    expect(retell_llm.begin_message).toMatch(/AI assistant.*recorded/);
    expect(retell_llm.general_prompt).toContain("Boiler service | 60 min | from £80");
    expect(retell_llm.general_prompt).not.toContain("[buttons");
    expect(retell_llm.general_tools.map((t) => t.name)).toEqual(["end_call", "check_availability", "book_appointment", "save_customer_details", "get_my_bookings", "move_booking", "cancel_booking", "hand_over_to_owner"]);
    expect(fake.table("phone_lines")[0].first_call_at).toBeTruthy();
  });

  it("isn't registered twice when Twilio asks twice", async () => {
    expect(await ring()).toBe(await ring());
    expect(registered).toHaveLength(1);
  });

  it("books in the real diary and confirms on WhatsApp once, however often Retell reports the end", async () => {
    whatsapp();
    await ring();
    const free = (await callTool(db, "call_1", "check_availability", { service_id: "s1" }, NOW)) as { slots: { start: string }[] };
    const booked = await callTool(db, "call_1", "book_appointment", { service_id: "s1", start: free.slots[0].start, customer_name: "Sam Smith", job_details: "Boiler" }, NOW);
    expect(booked).toMatchObject({ ok: true, status: "confirmed" });
    expect(fake.table("bookings")[0]).toMatchObject({ source: "voice", status: "confirmed" });
    await end();
    await end();
    await callEvent(db, "call_analyzed", { call_id: "call_1", call_analysis: { call_summary: "Sam booked a boiler service." } }, NOW);
    expect(templates).toHaveLength(1);
    expect(templates[0]).toMatchObject({ name: "job_update", params: ["Sam", "boiler service", "Dave's Plumbing", expect.stringMatching(/^it's booked for /)] });
    expect(call()).toMatchObject({ status: "done", seconds: 90, followup: "whatsapp", summary: "Sam booked a boiler service." });
    const voice = fake.table("conversations").find((c) => c.channel === "voice")!;
    expect(fake.table("messages").filter((m) => m.conversation_id === voice.id)).toHaveLength(2);
    // Over: nothing more can be done on this call.
    expect(await callTool(db, "call_1", "get_my_bookings", {}, NOW)).toMatchObject({ ok: false, reason: "call_over" });
  });

  it("falls back to a text if WhatsApp can't reach the caller", async () => {
    whatsapp();
    await ring();
    await callTool(db, "call_1", "hand_over_to_owner", { reason: "other", summary: "Wants Dave" }, NOW);
    await end();
    expect(templates.map((t) => t.name)).toEqual(["call_followup"]);
    alerts.length = 0;
    const failed = { entry: [{ changes: [{ value: { metadata: { phone_number_id: "111" }, statuses: [{ id: "wamid.1", status: "failed", errors: [{ code: 131026 }] }] } }] }] };
    await processWebhook(db, failed);
    await processWebhook(db, failed);
    expect(texts).toHaveLength(1);
    expect(texts[0]).toMatchObject({ to: SAM, body: expect.stringContaining("https://wa.me/447700900999") });
    expect(alerts).toHaveLength(0);
    expect(call().followup).toBe("sms");
  });

  it("takes a message without going quiet on the next call", async () => {
    await ring();
    await callTool(db, "call_1", "hand_over_to_owner", { reason: "emergency", summary: "Burst pipe" }, NOW);
    expect(alerts[0].title).toContain("Urgent");
    expect(fake.table("conversations")[0]).toMatchObject({ status: "needs_owner", agent_paused: false });
  });

  it("never reads out a payment link, and texts a short one instead", async () => {
    fake.table("services")[0].deposit_pence = 2000;
    await ring();
    const free = (await callTool(db, "call_1", "check_availability", { service_id: "s1" }, NOW)) as { slots: { start: string }[] };
    const r = await callTool(db, "call_1", "book_appointment", { service_id: "s1", start: free.slots[0].start, customer_name: "Sam", job_details: "x" }, NOW);
    expect(JSON.stringify(r)).not.toContain("http");
    Object.assign(fake.table("bookings")[0], { deposit_status: "requested", deposit_url: "https://checkout.stripe.com/very-long" });
    await end();
    expect(texts[0].body).toContain(`Pay £20 here to secure it: https://boshup.test/deposit/${fake.table("bookings")[0].id}`);
  });

  it("asks a withheld caller for a number, and never joins them to someone else's record", async () => {
    fake.table("customers").push({ id: "other", business_id: "b", name: "Ann", phone: "+447700900555" });
    await ring("CA1", "+266696687");
    expect(registered[0].agent_override.retell_llm.general_prompt).toContain("withheld");
    const update = fake.from.bind(fake);
    // The real database refuses a second customer with the same number.
    vi.spyOn(fake, "from").mockImplementation((name: string) => {
      const q = update(name);
      if (name === "customers") {
        const real = q.update.bind(q);
        q.update = ((patch: Record<string, unknown>) => (patch.phone === "+447700900555" ? { eq: async () => ({ data: null, error: { code: "23505" } }) } : real(patch))) as unknown as typeof q.update;
      }
      return q;
    });
    await callTool(db, "call_1", "save_customer_details", { name: "Bob", phone: "07700 900555" }, NOW);
    const bob = fake.table("customers").find((c) => c.name === "Bob")!;
    expect(bob.id).not.toBe("other");
    expect(bob.phone).toBeNull();
    expect(bob.notes).toContain("+447700900555");
  });

  it("flags a price nobody gave it", async () => {
    await ring();
    await end({ transcript_object: [{ role: "agent", content: "That'll be £45." }] });
    expect(call().check_note).toContain("£45");
    expect(fake.table("ai_flags")).toHaveLength(1);
  });

  it("the owner ringing it is a test: no customer, no message, but it uses minutes", async () => {
    await ring("CA1", "+447700900001");
    await end();
    expect(call()).toMatchObject({ is_test: true, seconds: 90 });
    expect(fake.table("conversations")[0].channel).toBe("test");
    expect(texts).toHaveLength(0);
  });
});

describe("a call nobody can answer", () => {
  it("on Starter, the caller gets a message back", async () => {
    biz().plan = "starter";
    const xml = await ring();
    expect(xml).toContain("sending you a message now");
    expect(registered).toHaveLength(0);
    expect(texts[0].body).toBe("Hi there, thank you for calling Dave's Plumbing. Sorry we missed you. Tell us what you need and we'll help. More here: https://boshup.test/b/daves");
  });

  it("isn't messaged again for ringing straight back", async () => {
    biz().plan = "starter";
    await ring("CA1");
    expect(await ring("CA2", SAM, new Date(NOW.getTime() + 60_000))).toContain("already sent you a message");
    expect(texts).toHaveLength(1);
  });

  it("when the minutes run out, callers get a message back and the owner is told once", async () => {
    fake.table("voice_calls").push({ id: "old", business_id: "b", twilio_call_sid: "old", mode: "ai", plan: "pro", seconds: 198 * 60, status: "done", actions: [], started_at: "2027-01-05T10:00:00.000Z" });
    await ring();
    await end();
    expect(alerts.filter((a) => a.title.includes("used up"))).toHaveLength(1);
    expect(alerts.find((a) => a.title.includes("used up"))!.body).toContain("nothing extra to pay");
    expect(await ring("CA2", "+447700900777")).toContain("sending you a message now");
    expect(registered).toHaveLength(1);
  });

  it("if Retell is down, the caller is still messaged and KAI-TEQ is told", async () => {
    retellDown = true;
    expect(await ring()).toContain("sending you a message now");
    expect(ops).toContain("voice");
    expect(texts).toHaveLength(1);
  });

  it("if the call never connects to the assistant, the caller is messaged once", async () => {
    await ring();
    expect(await afterDial(db, { CallSid: "CA1", DialCallStatus: "failed" }, NOW)).toContain("sending you a message now");
    await end({ disconnection_reason: "registered_call_timeout", duration_ms: 0 });
    expect(texts).toHaveLength(1);
    expect(call().mode).toBe("text_back");
  });

  it("tells the owner about a landline or withheld caller, who can't be messaged", async () => {
    biz().plan = "starter";
    expect(await ring("CA1", "+441332555666")).toContain("try again a little later");
    expect(alerts[0]).toMatchObject({ title: "You missed a call", body: expect.stringContaining("01332 555666") });
  });

  it("doesn't message someone who replied STOP", async () => {
    biz().plan = "starter";
    fake.table("customers").push({ id: "c1", business_id: "b", name: "Sam", phone: SAM, opted_out_at: "2027-01-01" });
    await ring();
    expect(texts).toHaveLength(0);
  });

  it("does nothing for a business whose plan has ended", async () => {
    biz().plan = "cancelled";
    expect(await ring()).toContain("can't take your call".replace("'", "&#39;"));
    expect(fake.table("voice_calls")).toHaveLength(0);
  });
});

describe("the shared number for trying it out", () => {
  const TRY = "+441332999999";
  const OWNER = "+447700900001";
  const tryIt = (from: string, sid = "CA1") => answerCall(db, { CallSid: sid, From: from, To: TRY }, NOW);
  beforeEach(() => {
    process.env.TWILIO_TRY_NUMBER = "01332 999999";
    fake.table("phone_lines").length = 0;
  });
  afterEach(() => void delete process.env.TWILIO_TRY_NUMBER);

  it("puts the owner's own assistant on, before they have a number", async () => {
    expect(await tryIt(OWNER)).toContain("sip:call_1@sip.retellai.com");
    expect(registered[0].agent_override.retell_llm.begin_message).toContain("Dave's Plumbing");
    await end();
    expect(call()).toMatchObject({ business_id: "b", is_test: true, seconds: 90 });
    expect(texts).toHaveLength(0);
  });

  it("finds a mobile that was saved starting 07", async () => {
    biz().owner_mobile = "07700900001";
    expect(await tryIt(OWNER)).toContain("sip:");
    expect(call().is_test).toBe(true);
  });

  it("tells anyone else how to use it, without naming a business or saving the call", async () => {
    for (const from of [SAM, "+266696687", "+441332555666"]) {
      const xml = await tryIt(from);
      expect(xml).toContain("ring from the mobile number saved");
      expect(xml).not.toContain("Dave");
    }
    expect(registered).toHaveLength(0);
    expect(fake.table("voice_calls")).toHaveLength(0);
  });

  it("goes to the business that confirmed the mobile, not one that only typed it in", async () => {
    fake.table("businesses")[0].owner_mobile_verified_at = "2026-12-01T00:00:00Z";
    fake.table("businesses").push({ ...biz(), id: "other", name: "Copycat", owner_mobile_verified_at: null, created_at: "2027-01-05T00:00:00Z" });
    await tryIt(OWNER);
    expect(call().business_id).toBe("b");
  });

  it("on Starter, plays the missed-call message and texts nobody", async () => {
    biz().plan = "starter";
    expect(await tryIt(OWNER)).toContain("where your customers hear");
    expect(texts).toHaveLength(0);
  });

  it("doesn't mark a real number as working", async () => {
    fake.table("phone_lines").push({ business_id: "b", number: LINE, twilio_sid: "PN1", ai_on: true, voice_id: "tom", first_call_at: null });
    await tryIt(OWNER);
    expect(fake.table("phone_lines")[0].first_call_at).toBeNull();
    expect(registered[0].agent_override.agent.voice_id).toBe("tom");
  });

  it("is off until it's set, and ignores a setting that isn't a UK number", async () => {
    expect(["", "hello", "+14155550100", "+44 1332 999999", "441332999999"].map((n) => rules.tryNumber(n))).toEqual([null, null, null, TRY, TRY]);
    delete process.env.TWILIO_TRY_NUMBER;
    expect(await tryIt(OWNER)).toContain("in use");
  });
});

describe("the owner's changes to a phone booking", () => {
  it("reach the customer, rather than being filed in a call nobody can see", async () => {
    whatsapp();
    fake.table("conversations").push({ id: "v", business_id: "b", customer_id: "c1", channel: "voice", external_id: SAM, last_inbound_at: NOW.toISOString() });
    fake.table("bookings").push({ id: "bk", business_id: "b", customer_id: "c1", source: "voice", conversation_id: "v", customers: { name: "Sam", phone: SAM, wa_id: null, opted_out_at: null }, services: { name: "Boiler service" } });
    expect(await updateCustomer(db, biz() as unknown as Business, "bk", { text: "Confirmed", update: "it's confirmed." }, NOW)).toBe("sent");
    expect(templates[0].name).toBe("job_update");
  });
});

describe("the 15-minute job", () => {
  it("finishes a call whose ending was never reported", async () => {
    await ring();
    expect(await keepCallsTidy(db, new Date(NOW.getTime() + 20 * 60_000))).toMatchObject({ finished: 1 });
    expect(call()).toMatchObject({ status: "done", seconds: 61 });
  });

  it("warns about the divert when a plan ends, and gives the number up a month later", async () => {
    biz().plan = "cancelled";
    expect(await keepCallsTidy(db, NOW)).toMatchObject({ warned: 1, released: 0 });
    expect(await keepCallsTidy(db, new Date(NOW.getTime() + 29 * 86_400_000))).toMatchObject({ warned: 0, released: 0 });
    expect(await keepCallsTidy(db, new Date(NOW.getTime() + 31 * 86_400_000))).toMatchObject({ released: 1 });
    expect(released).toHaveLength(1);
    expect(fake.table("phone_lines")).toHaveLength(0);
  });

  it("keeps the number if they come back", async () => {
    biz().plan = "cancelled";
    await keepCallsTidy(db, NOW);
    biz().plan = "pro";
    await keepCallsTidy(db, new Date(NOW.getTime() + 40 * 86_400_000));
    expect(fake.table("phone_lines")[0].ending_at).toBeNull();
  });
});

describe("the rules", () => {
  it("each plan's minutes, matching the plan cards", async () => {
    const { PLANS } = await import("@/lib/plans");
    for (const id of ["pro", "growth"] as const) expect(PLANS.find((p) => p.id === id)!.features).toContain(`AI answers your calls: ${rules.CALL_MINUTES[id]} minutes a month`);
    expect(PLANS.find((p) => p.id === "starter")!.features).toContain("Missed-call text-back");
  });
  it("trial calls don't count against a paid plan", () => {
    const calls = [{ mode: "ai" as const, plan: "trial", seconds: 600 }, { mode: "ai" as const, plan: "starter", seconds: 60 }, { mode: "ai" as const, plan: "pro", seconds: 120 }];
    expect(rules.secondsUsed(calls, "pro")).toBe(180);
    expect(rules.secondsUsed(calls, "trial")).toBe(600);
  });
  it("the month starts at midnight in the UK, summer time included", () => expect(rules.monthStart(new Date("2027-07-15T12:00:00Z"), "Europe/London").toISOString()).toBe("2027-06-30T23:00:00.000Z"));
  it("only texts UK mobiles", () => {
    expect([SAM, "+447000000000", "+441332123456", "+14155550100", null].map(rules.isUkMobile)).toEqual([true, false, false, false, false]);
  });
  it("knows a withheld number", () => expect([SAM, "anonymous", "+266696687", "", undefined].map(rules.callerNumber)).toEqual([SAM, null, null, null, null]));
  it("checks prices said on a call", () => expect(factCheck("That's £45", ["£80"])).toHaveLength(1));
});

describe("who can call these addresses", () => {
  it("only Twilio", () => {
    // Twilio's own worked example, with our address.
    const params = { CallSid: "CA1", From: SAM, To: LINE };
    const sig = createHmac("sha1", "twilio-token").update(`https://boshup.test/api/voice/incomingCallSidCA1From${SAM}To${LINE}`).digest("base64");
    expect(verifyTwilio("/api/voice/incoming", params, sig)).toBe(true);
    expect(verifyTwilio("/api/voice/incoming", { ...params, From: "+447700900999" }, sig)).toBe(false);
    expect(verifyTwilio("/api/voice/incoming", params, null)).toBe(false);
  });
  it("only Retell, and only recently", () => {
    const t = Date.now();
    const sig = `v=${t},d=${createHmac("sha256", "retell-key").update(`{}${t}`).digest("hex")}`;
    expect(verifyRetell("{}", sig)).toBe(true);
    expect(verifyRetell("{ }", sig)).toBe(false);
    expect(verifyRetell("{}", sig, "retell-key", t + 6 * 60_000)).toBe(false);
    expect(verifyRetell("{}", null)).toBe(false);
  });
});
