import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { FakeDb } from "@/test/fake-db";

const created: string[] = [];
vi.mock("./api", async (orig) => ({
  ...(await orig<typeof import("./api")>()),
  findTemplate: async (_w: string, _t: string, name: string) => (name === "job_offer" ? { status: "APPROVED" } : null),
  createTemplate: async (_w: string, _t: string, t: { name: string }) => {
    created.push(t.name);
    return { status: "PENDING" };
  },
}));
const { keepTemplatesReady } = await import("./handoff-template");

describe("WhatsApp templates kept ready", () => {
  it("creates templates a number is missing, and leaves approved ones alone", async () => {
    const fake = new FakeDb();
    fake.table("whatsapp_accounts").push({ business_id: "b1", waba_id: "w1", status: "connected", template_statuses: { job_reminder: "APPROVED", job_update: "APPROVED" }, reminder_template_status: "APPROVED" });
    fake.table("whatsapp_secrets").push({ business_id: "b1", access_token: "tok" });
    const r = await keepTemplatesReady(fake as unknown as SupabaseClient, new Date("2026-12-20T21:05:00Z"));
    expect(created).toEqual(["payment_request", "quote_ready", "call_followup"]);
    expect(r).toEqual({ checked: 1, created: 4 });
    expect(fake.table("whatsapp_accounts")[0].template_statuses).toMatchObject({ job_offer: "APPROVED", payment_request: "PENDING", job_reminder: "APPROVED" });
  });

  it("runs once an hour", async () => {
    const r = await keepTemplatesReady(new FakeDb() as unknown as SupabaseClient, new Date("2026-12-20T21:20:00Z"));
    expect(r).toEqual({ checked: 0, created: 0 });
  });
});
