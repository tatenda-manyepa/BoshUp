import { describe, expect, it } from "vitest";
import { hasDeposits, newAccountRequest, ukPhone } from "./deposits";

const b = (plan: string, status: string | null = "active") => ({ plan, created_at: new Date().toISOString(), subscription_status: status, whatsapp_off_at: null, suspended_at: null }) as never;

describe("deposits", () => {
  it("come with every plan and the trial", () => {
    expect(hasDeposits(b("trial", null))).toBe(true);
    expect(hasDeposits(b("pro"))).toBe(true);
    expect(hasDeposits(b("growth"))).toBe(true);
    expect(hasDeposits(b("starter"))).toBe(true);
    expect(hasDeposits(b("cancelled"))).toBe(false);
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

  it("pre-fills what BoshUp! knows, with the BoshUp! page as the website", () => {
    const r = newAccountRequest({ id: "b1", name: "Kinte Kunta", owner_name: "Kudzai M", owner_mobile: "07932 793775", trade: "Plumber", work_mode: "mobile", home_postcode: "DE1 1FB", legal_type: "sole_trader", slug: "kinte-kunta" }, "k@x.co");
    expect(r.identity).toEqual({ country: "GB", entity_type: "individual", individual: { given_name: "Kudzai", email: "k@x.co", phone: "+447932793775" } });
    expect(r.defaults).toMatchObject({ currency: "gbp", profile: { doing_business_as: "Kinte Kunta", business_url: expect.stringMatching(/\/b\/kinte-kunta$/) } });
    const ltd = newAccountRequest({ id: "b2", name: "K Ltd", legal_type: "limited", company_name: "K LTD", company_number: "17601437" }, "");
    expect(ltd.identity).toMatchObject({ entity_type: "company", business_details: { registered_name: "K LTD", id_numbers: [{ type: "gb_crn", value: "17601437" }] } });
    expect(newAccountRequest({ id: "b3", name: "X", legal_type: "sole_trader" }, "", false).identity).toEqual({ country: "GB" });
  });
  it("only passes real UK mobiles to Stripe", () => {
    expect(ukPhone("+44 7932 793775")).toBe("+447932793775");
    expect(ukPhone("447932793775")).toBe("+447932793775");
    expect(ukPhone("12345")).toBeNull();
  });
});
