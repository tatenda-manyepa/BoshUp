import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "@/test/fake-db";

/** Passing a job on works on every plan; a team (and inviting to one) is Growth's. */

let fake: FakeDb;
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/auth", () => ({ requireBusiness: async () => ({ business: fake.table("businesses")[0], userId: "u1", email: "dave@example.com", isOwner: true }) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => fake }));
vi.mock("@/lib/push", () => ({ pushToUsers: async () => 1 }));
vi.mock("@/lib/sms", () => ({ sendSms: async () => false }));
vi.mock("@/lib/handoff-messages", () => ({ tellCustomer: async () => "sent" }));
vi.mock("@/lib/whatsapp/handoff-template", () => ({ sendJobOfferWhatsApp: async () => true }));

const { assignBooking, passToOutside } = await import("@/app/app/team-actions");

const set = (plan: string) => (fake.table("businesses")[0].plan = plan);
const mo = { sub_name: "Mo", sub_phone: "07700900222", invite_to_team: true };

beforeEach(() => {
  fake = new FakeDb();
  fake.table("businesses").push({ id: "biz", owner_id: "u1", name: "Dave's Plumbing", owner_name: "Dave", timezone: "Europe/London", plan: "starter", subscription_status: "active", created_at: "2026-12-01T00:00:00Z" });
  fake.table("bookings").push({ id: "bk", business_id: "biz", status: "confirmed", starts_at: "2027-01-12T10:00:00Z", ends_at: "2027-01-12T11:00:00Z", assigned_to: null, sub_name: null, services: { name: "Boiler service" } });
  fake.table("business_members").push({ business_id: "biz", user_id: "u2", role: "staff", display_name: "Ann" });
});

describe("passing a job on", () => {
  it.each(["starter", "pro"])("on %s, sends it to another tradesperson without a team invite", async (plan) => {
    set(plan);
    expect(await passToOutside("bk", mo)).toMatchObject({ ok: true, sentVia: ["whatsapp"] });
    expect(fake.table("bookings")[0]).toMatchObject({ sub_name: "Mo", handoff_status: "sent", team_invite_id: null });
    expect(fake.table("team_invites")).toHaveLength(0);
    // They can always take it back.
    expect(await assignBooking("bk", null)).toMatchObject({ ok: true });
    expect(fake.table("bookings")[0]).toMatchObject({ sub_name: null, handoff_status: null });
  });
  it("only Growth assigns to team members and invites them along with a job", async () => {
    expect(await assignBooking("bk", "u2")).toMatchObject({ ok: false, error: expect.stringContaining("Another tradesperson") });
    set("growth");
    expect(await assignBooking("bk", "u2")).toMatchObject({ ok: true });
    expect(await passToOutside("bk", mo)).toMatchObject({ ok: true });
    expect(fake.table("team_invites")).toHaveLength(1);
  });
  it("needs a plan", async () => {
    set("cancelled");
    expect(await passToOutside("bk", mo)).toMatchObject({ ok: false });
  });
});
