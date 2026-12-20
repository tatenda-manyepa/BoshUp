import { describe, expect, it } from "vitest";
import { isPaymentReminderDue, owedPence, parsePounds, paymentRequestText, paymentTemplateParams, receivedPence, suggestedAmount } from "./payment-rules";

describe("getting paid", () => {
  it("reads amounts the way people type them", () => {
    expect(parsePounds("£120")).toBe(12000);
    expect(parsePounds("120.5")).toBe(12050);
    expect(parsePounds(" 1,250.99 ")).toBe(125099);
    expect(parsePounds("0.10")).toBeNull();
    expect(parsePounds("12.345")).toBeNull();
    expect(parsePounds("abc")).toBeNull();
  });
  it("suggests the price less the deposit", () => {
    expect(suggestedAmount(12000, 2000)).toBe(10000);
    expect(suggestedAmount(12000, null)).toBe(12000);
    expect(suggestedAmount(2000, 2000)).toBeNull();
    expect(suggestedAmount(null, 0)).toBeNull();
  });
  it("writes the WhatsApp message and template values", () => {
    const p = { customerName: "Sam Jones", businessName: "Kinte Kunta", service: "Boiler service", amountPence: 10000, link: "https://x/pay/t" };
    expect(paymentRequestText(p)).toContain("Hi Sam, thank you for choosing Kinte Kunta for your boiler service. The amount to pay is £100.00.");
    expect(paymentRequestText({ ...p, reminder: true })).toContain("£100.00 is still to pay");
    expect(paymentTemplateParams(p)).toEqual(["Sam", "Kinte Kunta", "boiler service (£100.00 to pay)", "https://x/pay/t"]);
  });
  it("reminds once, after 3 days", () => {
    const now = new Date("2026-12-20T12:00:00Z");
    const b = { payment_status: "requested", payment_requested_at: "2026-12-17T11:00:00Z", payment_reminded_at: null, payment_sent: "sent" };
    expect(isPaymentReminderDue(b, now)).toBe(true);
    expect(isPaymentReminderDue({ ...b, payment_requested_at: "2026-12-18T12:00:00Z" }, now)).toBe(false);
    expect(isPaymentReminderDue({ ...b, payment_reminded_at: "2026-12-20T10:00:00Z" }, now)).toBe(false);
    expect(isPaymentReminderDue({ ...b, payment_status: "paid" }, now)).toBe(false);
  });
  it("counts deposits and balances as money in, requests as owed", () => {
    expect(receivedPence({ deposit_status: "paid", deposit_pence: 2000, payment_status: "paid", paid_pence: 10000 })).toBe(12000);
    expect(receivedPence({ deposit_status: "refunded", deposit_pence: 2000, payment_status: "none" })).toBe(0);
    expect(owedPence({ payment_status: "requested", amount_due_pence: 5000 })).toBe(5000);
    expect(owedPence({ payment_status: "paid", amount_due_pence: 5000 })).toBe(0);
  });
});

describe("money in", () => {
  it("counts each payment in the month it was paid", async () => {
    const { receivedBetween } = await import("./payment-rules");
    const from = new Date("2026-12-01T00:00:00Z");
    const to = new Date("2027-01-01T00:00:00Z");
    const rows = [
      { deposit_status: "paid", deposit_pence: 2000, deposit_paid_at: "2026-11-30T10:00:00Z", payment_status: "paid", paid_pence: 8000, paid_at: "2026-12-02T10:00:00Z" },
      { deposit_status: "refunded", deposit_pence: 2000, deposit_paid_at: "2026-12-03T10:00:00Z", payment_status: "requested", amount_due_pence: 5000 },
    ];
    expect(receivedBetween(rows, from, to)).toEqual({ pence: 8000, payments: 1 });
  });
});

describe("fixed prices", () => {
  it("only sends straight away when the price can't change", async () => {
    const { isFixedPrice } = await import("./payment-rules");
    expect(isFixedPrice({ price_from_pence: 8000, price_to_pence: null, price_note: null })).toBe(true);
    expect(isFixedPrice({ price_from_pence: 8000, price_to_pence: 12000 })).toBe(false);
    expect(isFixedPrice({ price_from_pence: 7500, price_note: "first hour, plus parts" })).toBe(false);
    expect(isFixedPrice({ price_from_pence: null })).toBe(false);
  });
});
