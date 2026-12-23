import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { FakeDb } from "@/test/fake-db";

/** The things that go wrong in real life: Claude down, Meta refusing, links paid late, bookings moved and cancelled. */

const sent: string[] = [];
let sendFails: Error | null = null;
vi.mock("@/lib/whatsapp/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/whatsapp/api")>()),
  sendText: async (_p: string, _t: string, _to: string, body: string) => {
    if (sendFails) throw sendFails;
    sent.push(body);
    return `wamid.out.${sent.length}`;
  },
  sendImage: async () => "wamid.card",
  markRead: async () => undefined,
}));

let claude: () => Promise<{ reply: string | null; actions: string[] }>;
vi.mock("@/lib/agent/run", () => ({ runAgent: () => claude() }));

const alerts: { title: string; body: string }[] = [];
vi.mock("@/lib/owner-alert", () => ({ alertOwner: async (_d: unknown, _b: unknown, m: { title: string; body: string }) => void alerts.push(m) }));
const ops: string[] = [];
vi.mock("@/lib/ops-alert", () => ({ opsAlert: async (key: string) => void ops.push(key) }));

const stripeCalls: string[] = [];
let session: Record<string, unknown> = {};
vi.stubGlobal("fetch", async (url: string, init?: { method?: string }) => {
  const path = String(url).replace("https://api.stripe.com/v1/", "");
  stripeCalls.push(`${init?.method ?? "GET"} ${path}`);
  if (path.endsWith("/expire") && session.status !== "open") return new Response(JSON.stringify({ error: { message: "Only open sessions can be expired" } }), { status: 400 });
  return new Response(JSON.stringify(session), { status: 200 });
});
process.env.STRIPE_SECRET_KEY = "test";

const { processWebhook, recoverMissedMessages } = await import("@/lib/whatsapp/inbound");
const { applySubscription } = await import("@/lib/stripe");
const { closeDepositLink, settleDeposit } = await import("@/lib/deposits");
const { checkoutForToken, recordJobPaid, sendDuePaymentReminders } = await import("@/lib/job-payments");
const { sendDueChecklists, sendDueFollowups } = await import("@/lib/job-messages");
const { runTool } = await import("@/lib/agent/tools");
const { loadBusinessContext } = await import("@/lib/data");
const { updateCustomer } = await import("@/lib/booking-updates");
const { toE164 } = await import("@/lib/format");
type Business = import("@/lib/types").Business;

const BIZ = "biz";
let fake: FakeDb;
let db: SupabaseClient;

const message = (id: string, from = "447700900123") => ({
  entry: [{ changes: [{ value: { metadata: { phone_number_id: "111" }, contacts: [{ wa_id: from, profile: { name: "Sam" } }], messages: [{ id, from, type: "text", text: { body: "Hi" } }] } }] }],
});
const booking = (more: Record<string, unknown> = {}) => {
  const row = { id: "bk", business_id: BIZ, customer_id: "c1", service_id: "s1", conversation_id: null, source: "whatsapp", status: "confirmed", starts_at: "2027-01-12T10:00:00.000Z", ends_at: "2027-01-12T11:00:00.000Z", lat: null, lng: null, deposit_status: "none", payment_status: "none", customers: { name: "Sam", phone: "+447700900123", wa_id: "447700900123", opted_out_at: null }, services: { name: "Boiler service" }, ...more };
  fake.table("bookings").push(row);
  return row as Record<string, unknown>;
};
const business = () => fake.table("businesses")[0] as unknown as Business;

beforeEach(() => {
  sent.length = alerts.length = ops.length = stripeCalls.length = 0;
  sendFails = null;
  session = {};
  claude = async () => ({ reply: "Hello!", actions: [] });
  fake = new FakeDb();
  db = fake as unknown as SupabaseClient;
  fake.table("businesses").push({ id: BIZ, owner_id: "u1", name: "Dave's Plumbing", owner_name: "Dave", timezone: "Europe/London", home_lat: null, home_lng: null, buffer_minutes: 15, min_notice_hours: 2, max_days_ahead: 14, slot_step_minutes: 60, booking_mode: "approve", agent_enabled: true, agent_name: "Jo", plan: "pro", subscription_status: "active", wa_welcome_card: false, created_at: "2026-12-01T00:00:00Z" });
  fake.table("services").push({ id: "s1", business_id: BIZ, name: "Boiler service", duration_minutes: 60, deposit_pence: 0, questions: [], active: true, sort: 0 });
  for (let d = 1; d <= 5; d++) fake.table("working_hours").push({ business_id: BIZ, weekday: d, start_time: "09:00:00", end_time: "17:00:00" });
  fake.table("whatsapp_accounts").push({ business_id: BIZ, phone_number_id: "111", status: "connected" });
  fake.table("whatsapp_secrets").push({ business_id: BIZ, access_token: "tok" });
  fake.table("stripe_connect_accounts").push({ business_id: BIZ, account_id: "acct_1", charges_enabled: true });
});

describe("when the assistant can't answer", () => {
  it("tells the customer the owner will reply, once, and alerts the owner and KAI-TEQ", async () => {
    claude = async () => {
      throw new Error("credit balance is too low");
    };
    await processWebhook(db, message("m1"));
    await processWebhook(db, message("m2"));
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("passed it to Dave");
    expect(fake.table("handovers")).toHaveLength(1);
    expect(fake.table("handovers")[0]).toMatchObject({ reason: "no_reply" });
    expect(alerts).toHaveLength(1);
    expect(ops).toEqual(["assistant", "assistant"]);
  });

  it("answers a message once, even if Meta delivers it twice", async () => {
    await processWebhook(db, message("m1"));
    await processWebhook(db, message("m1"));
    expect(sent).toEqual(["Hello!"]);
  });

  it("picks up a delivery that was cut off, and only once", async () => {
    const now = new Date();
    fake.table("webhook_events").push({ id: 1, provider: "whatsapp", payload: message("m9"), processed_at: null, received_at: new Date(now.getTime() - 10 * 60_000).toISOString() });
    expect(await recoverMissedMessages(db, now)).toEqual({ recovered: 1, failed: 0 });
    expect(await recoverMissedMessages(db, now)).toEqual({ recovered: 0, failed: 0 });
    expect(sent).toEqual(["Hello!"]);
  });

  it("stops replying to a runaway chat and asks the owner to look", async () => {
    await processWebhook(db, message("m0"));
    const conversation = fake.table("conversations")[0];
    for (let i = 0; i < 60; i++) fake.table("messages").push({ id: `x${i}`, conversation_id: conversation.id, business_id: BIZ, direction: "in", created_at: "2099-01-01T00:00:00Z" });
    await processWebhook(db, message("m1"));
    expect(conversation.agent_paused).toBe(true);
    expect(fake.table("handovers").at(-1)).toMatchObject({ reason: "busy_chat" });
  });

  it("shows a message Meta couldn't deliver and tells the owner once", async () => {
    fake.table("messages").push({ id: "out", conversation_id: "conv", business_id: BIZ, wa_message_id: "wamid.x", meta: { kind: "reminder", booking_id: "bk" }, direction: "out" });
    booking({ reminder_status: "sent" });
    const failed = { entry: [{ changes: [{ value: { metadata: { phone_number_id: "111" }, statuses: [{ id: "wamid.x", status: "failed", errors: [{ code: 131042, title: "Payment issue" }] }] } }] }] };
    await processWebhook(db, failed);
    await processWebhook(db, failed);
    expect(alerts.map((a) => a.title)).toEqual(["WhatsApp needs a payment method"]);
    expect(fake.table("bookings")[0].reminder_status).toBe("failed");
  });
});

describe("BoshUp! plans", () => {
  const sub = (id: string, status: string) => ({ id, status, customer: "cus", metadata: { business_id: BIZ }, items: { data: [{ price: { lookup_key: "boshup_growth_monthly" } }] } }) as never;

  it("an unpaid checkout or an old plan ending never ends the current plan", async () => {
    fake.table("businesses")[0].stripe_subscription_id = "sub_new";
    await applySubscription(db, sub("sub_x", "incomplete_expired"));
    await applySubscription(db, sub("sub_old", "canceled"));
    expect(fake.table("businesses")[0]).toMatchObject({ plan: "pro", stripe_subscription_id: "sub_new", subscription_status: "active" });
    await applySubscription(db, sub("sub_new", "canceled"));
    expect(fake.table("businesses")[0].subscription_status).toBe("canceled");
  });
});

describe("customers' payments", () => {
  it("a refunded deposit stays refunded when the thank-you page is reopened", async () => {
    session = { id: "cs_1", payment_status: "paid", metadata: { booking_id: "bk" } };
    const b = booking({ deposit_status: "refunded", deposit_session_id: "cs_1" });
    expect(await settleDeposit(db, "bk", "cs_1")).toBe(false);
    expect(b.deposit_status).toBe("refunded");
  });

  it("cancelling closes an unpaid deposit link", async () => {
    session = { id: "cs_1", status: "open", payment_status: "unpaid" };
    const b = booking({ status: "cancelled", deposit_status: "requested", deposit_session_id: "cs_1" });
    await closeDepositLink(db, "bk");
    expect(stripeCalls).toContain("POST checkout/sessions/cs_1/expire");
    expect(b.deposit_status).toBe("none");
  });

  it("paid just before the cancellation is recorded, and the owner is told to refund it", async () => {
    session = { id: "cs_1", status: "complete", payment_status: "paid", metadata: { booking_id: "bk" } };
    const b = booking({ status: "cancelled", deposit_status: "requested", deposit_session_id: "cs_1", deposit_pence: 2000 });
    await closeDepositLink(db, "bk");
    expect(b.deposit_status).toBe("paid");
    expect(alerts[0]).toMatchObject({ title: "Paid for a cancelled booking", body: expect.stringContaining("refund it") });
  });

  const owed = () => booking({ status: "completed", payment_status: "requested", payment_token: "tok_1", payment_session_id: "cs_2", payment_session_url: "https://checkout", payment_session_at: new Date().toISOString(), amount_due_pence: 8000, payment_requested_at: "2026-12-01T00:00:00Z", payment_reminded_at: null });

  it("someone who paid and closed the page isn't charged or chased again", async () => {
    session = { id: "cs_2", status: "complete", payment_status: "paid", amount_total: 8000, metadata: { booking_id: "bk", kind: "job" } };
    const b = owed();
    await sendDuePaymentReminders(db, new Date("2026-12-10T12:00:00Z"));
    expect(sent).toEqual([]);
    expect(b.payment_status).toBe("paid");
    expect(await checkoutForToken(db, "tok_1")).toEqual({ paid: "bk" });
  });

  it("chases an unpaid job on Pro, but on Starter leaves it to the owner", async () => {
    session = { id: "cs_2", status: "open", payment_status: "unpaid" };
    const NOW = new Date("2026-12-10T12:00:00Z");
    const conversation = { id: "conv", business_id: BIZ, channel: "whatsapp", external_id: "447700900123", last_inbound_at: NOW.toISOString() };
    fake.table("conversations").push(conversation);
    fake.table("businesses")[0].plan = "starter";
    const b = owed();
    b.conversation_id = "conv";
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    try {
      expect(await sendDuePaymentReminders(db, NOW)).toEqual({ reminded: 0 });
      expect([sent, alerts]).toEqual([[], []]);
      b.payment_reminded_at = null;
      fake.table("businesses")[0].plan = "pro";
      expect(await sendDuePaymentReminders(db, NOW)).toEqual({ reminded: 1 });
      expect(sent[0]).toContain("friendly reminder");
    } finally {
      vi.useRealTimers();
    }
  });

  it("marking a job as paid in cash closes the card link, and is refused if they've paid by card", async () => {
    session = { id: "cs_2", status: "open", payment_status: "unpaid" };
    const b = owed();
    await recordJobPaid(db, BIZ, "bk", 8000, "cash");
    expect(stripeCalls).toContain("POST checkout/sessions/cs_2/expire");
    expect(b.payment_status).toBe("paid");
    await expect(recordJobPaid(db, BIZ, "bk", 8000, "cash")).rejects.toThrow("already paid");
  });
});

describe("around the job", () => {
  const NOW = new Date("2027-01-11T18:00:00Z");
  it.each([["starter", 0], ["pro", 1], ["growth", 1]])("on %s, sends the checklist and the feedback question: %i", async (plan, n) => {
    fake.table("businesses")[0].plan = plan;
    fake.table("conversations").push({ id: "conv", business_id: BIZ, channel: "whatsapp", external_id: "447700900123", last_inbound_at: NOW.toISOString() });
    const next = booking({ id: "next", starts_at: "2027-01-12T08:00:00.000Z", ends_at: "2027-01-12T09:00:00.000Z" });
    const done = booking({ id: "done", conversation_id: "conv", starts_at: "2027-01-11T14:00:00.000Z", ends_at: "2027-01-11T15:00:00.000Z" });
    expect(await sendDueChecklists(db, NOW)).toMatchObject({ checklists: n, failed: 0 });
    expect(await sendDueFollowups(db, NOW)).toMatchObject({ followups: n, failed: 0 });
    expect(next.checklist_status === "off").toBe(n === 0);
    expect(done.followup_status).toBe(n ? "sent" : "off");
  });
});

describe("moving and cancelling", () => {
  const NOW = new Date("2027-01-11T08:00:00Z");
  async function ctx() {
    const conversation = { id: "conv", business_id: BIZ, channel: "whatsapp", external_id: "447700900123", last_inbound_at: NOW.toISOString() };
    return { db, ctx: (await loadBusinessContext(db, BIZ))!, conversation, customer: { id: "c1", name: "Sam" }, actions: [], now: NOW } as unknown as Parameters<typeof runTool>[0];
  }

  it("moves the same booking, keeping what's paid, and asks for a fresh reminder", async () => {
    const b = booking({ deposit_status: "paid", deposit_pence: 2000, reminder_status: "sent", checklist_status: "sent" });
    const t = await ctx();
    // Its own old time doesn't count as taken while it's being moved.
    const slots = async (more: object) => ((await runTool(t, "check_availability", { service_id: "s1", postcode: "M1 1AE", date_from: "2027-01-12", ...more })) as { slots: { start: string }[] }).slots.map((s) => s.start);
    expect(await slots({})).not.toContain("2027-01-12T11:00:00.000Z");
    expect(await slots({ moving_booking_id: "bk" })).toContain("2027-01-12T11:00:00.000Z");
    const r = await runTool(t, "move_booking", { booking_id: "bk", start: "2027-01-12T11:00:00.000Z" });
    expect(r).toMatchObject({ ok: true, status: "pending", tell_customer: expect.stringContaining("carries over") });
    expect(b).toMatchObject({ starts_at: "2027-01-12T11:00:00.000Z", ends_at: "2027-01-12T12:00:00.000Z", deposit_status: "paid", reminder_status: null, checklist_status: null });
    expect(fake.table("bookings")).toHaveLength(1);
    expect(alerts[0].title).toBe("New time to approve");
  });

  it("won't move onto another job, or move someone else's booking", async () => {
    booking();
    booking({ id: "other", customer_id: "c2", starts_at: "2027-01-12T13:00:00.000Z", ends_at: "2027-01-12T14:00:00.000Z" });
    const t = await ctx();
    expect(await runTool(t, "move_booking", { booking_id: "bk", start: "2027-01-12T13:00:00.000Z" })).toMatchObject({ ok: false, reason: "slot_unavailable" });
    expect(await runTool(t, "move_booking", { booking_id: "other", start: "2027-01-12T15:00:00.000Z" })).toMatchObject({ ok: false, reason: "not_found" });
  });

  it("a customer cancelling a paid booking isn't promised a refund, and the owner hears about the money", async () => {
    booking({ deposit_status: "paid", deposit_pence: 2000 });
    const r = await runTool(await ctx(), "cancel_booking", { booking_id: "bk" });
    expect(r).toMatchObject({ ok: true, tell_customer: expect.stringContaining("Don't promise a refund") });
    expect(alerts[0].body).toContain("£20");
  });

  it("when the owner cancels, the customer is told, or the owner is asked to tell them", async () => {
    const words = { text: "Sorry, it's cancelled.", update: "sorry, it's cancelled." };
    fake.table("conversations").push({ id: "conv", business_id: BIZ, channel: "whatsapp", external_id: "447700900123", last_inbound_at: new Date().toISOString() });
    const b = booking({ conversation_id: "conv" });
    expect(await updateCustomer(db, business(), "bk", words)).toBe("sent");
    expect(sent).toEqual(["Sorry, it's cancelled."]);
    // More than 24 hours since they wrote, and no approved template yet.
    fake.table("conversations")[0].last_inbound_at = "2026-12-01T00:00:00Z";
    expect(await updateCustomer(db, business(), "bk", words)).toBe("manual");
    expect(fake.table("handovers")[0]).toMatchObject({ reason: "tell_the_customer", summary: expect.stringContaining("+447700900123") });
    b.source = "test";
    expect(await updateCustomer(db, business(), "bk", words)).toBe("none");
  });
});

describe("phone numbers typed by the owner", () => {
  it("become the form WhatsApp needs", () => {
    expect(toE164("07700 900123")).toBe("+447700900123");
    expect(toE164("+44 (0)7700 900123")).toBe("+447700900123");
    expect(toE164("0044 7700 900123")).toBe("+447700900123");
    expect(toE164("447700900123")).toBe("+447700900123");
    expect(toE164("0191 498 0123")).toBe("+441914980123");
    expect(toE164("+353 85 012 3456")).toBe("+353850123456");
    expect(toE164("12345")).toBeNull();
  });
});
