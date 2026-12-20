import { describe, expect, it } from "vitest";
import { hasDeposits, newAccountRequest } from "./deposits";

const b = (plan: string, status: string | null = "active") => ({ plan, created_at: new Date().toISOString(), subscription_status: status, whatsapp_off_at: null, suspended_at: null }) as never;

describe("deposits", () => {
  it("come with the trial, Pro and Growth, not Starter", () => {
    expect(hasDeposits(b("trial", null))).toBe(true);
    expect(hasDeposits(b("pro"))).toBe(true);
    expect(hasDeposits(b("growth"))).toBe(true);
    expect(hasDeposits(b("starter"))).toBe(false);
  });

  it("create trader accounts with Accounts v2: full dashboard, Stripe fees and losses, UK card payments", () => {
    const r = newAccountRequest({ id: "b1", name: "Kinte Kunta" }, "a@b.co");
    expect(r).toMatchObject({
      contact_email: "a@b.co",
      display_name: "Kinte Kunta",
      identity: { country: "GB" },
      dashboard: "full",
      defaults: { responsibilities: { fees_collector: "stripe", losses_collector: "stripe" } },
      configuration: { merchant: { capabilities: { card_payments: { requested: true } } } },
    });
    expect("contact_email" in newAccountRequest({ id: "b1", name: "X" }, "")).toBe(false);
  });
});
