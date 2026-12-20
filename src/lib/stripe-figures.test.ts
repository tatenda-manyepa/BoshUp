import { describe, expect, it } from "vitest";
import { kindOf, monthTotals } from "./stripe-figures";

describe("Stripe figures", () => {
  it("adds up a month of card payments, fees and refunds", () => {
    expect(
      monthTotals([
        { type: "charge", amount: 8000, fee: 140, currency: "gbp" },
        { type: "payment", amount: 2000, fee: 50, currency: "gbp" },
        { type: "refund", amount: -2000, fee: 0, currency: "gbp" },
        { type: "payout", amount: -5000, fee: 0, currency: "gbp" },
        { type: "charge", amount: 999, fee: 0, currency: "eur" },
      ]),
    ).toEqual({ gross: 10000, fees: 190, refunds: 2000, payments: 2 });
    expect(kindOf("stripe_fee")).toBe("other");
  });
});
