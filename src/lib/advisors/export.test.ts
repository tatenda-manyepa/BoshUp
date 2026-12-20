import { describe, expect, it } from "vitest";
import { jobsCsv, taxYearOf, taxYearRange } from "./export";

describe("accountant export", () => {
  it("knows the UK tax year runs 6 April to 5 April", () => {
    expect(taxYearOf(new Date("2027-04-05T12:00:00Z"))).toBe(2026);
    expect(taxYearOf(new Date("2027-04-06T12:00:00Z"))).toBe(2027);
    expect(taxYearRange(2026).label).toBe("2026-27");
  });

  it("writes one row per job, safe for spreadsheets", () => {
    const csv = jobsCsv(
      [
        { starts_at: "2027-01-05T10:00:00Z", status: "completed", customers: { name: "=Sam" }, services: { name: "Boiler service", trade: "Plumber", price_from_pence: 8000, typical_cost_pence: 1500 }, amount_due_pence: 9000, payment_status: "paid", paid_pence: 9000, paid_at: "2027-01-06T10:00:00Z", payment_method: "cash" },
        { starts_at: "2027-01-07T10:00:00Z", status: "completed", customers: { name: 'Ann "the tap"' }, services: { name: "Tap", price_from_pence: 6500 }, amount_due_pence: 6500, payment_status: "requested" },
      ],
      "Europe/London",
    );
    const lines = csv.trim().split("\r\n");
    expect(lines).toHaveLength(3);
    expect(lines[1]).toBe('"05/01/2027","\'=Sam","Boiler service","Plumber","Done","90.00","90.00","cash","06/01/2027","","15.00",""');
    expect(lines[2]).toContain('"Ann ""the tap"""');
    expect(lines[2]).toMatch(/"65.00"$/);
  });
});
