import { describe, expect, it } from "vitest";
import { moneySummary, poundsText } from "./money";

const svc = (name: string, price: number | null) => ({ name, price_from_pence: price });
const now = new Date("2027-03-17T12:00:00Z"); // Wednesday

describe("moneySummary", () => {
  it("adds done jobs this week and month, and what's booked ahead", () => {
    const s = moneySummary(
      [
        { starts_at: "2027-03-15T09:00:00Z", status: "completed", source: "whatsapp", services: svc("Boiler service", 8000) },
        { starts_at: "2027-03-02T09:00:00Z", status: "completed", source: "manual", services: svc("Leak", 7500) },
        { starts_at: "2027-02-20T09:00:00Z", status: "completed", source: "whatsapp", services: svc("Leak", 7500) },
        { starts_at: "2027-03-18T09:00:00Z", status: "confirmed", source: "whatsapp", services: svc("Quote", null) },
        { starts_at: "2027-03-16T09:00:00Z", status: "completed", source: "test", services: svc("Leak", 7500) },
        { starts_at: "2027-03-16T09:00:00Z", status: "cancelled", source: "whatsapp", services: svc("Leak", 7500) },
      ],
      "Europe/London",
      now,
    );
    expect(s.thisWeek).toEqual({ pence: 8000, jobs: 1, unpriced: 0 });
    expect(s.thisMonth).toEqual({ pence: 15500, jobs: 2, unpriced: 0 });
    expect(s.lastMonth.pence).toBe(7500);
    expect(s.bookedAhead).toEqual({ pence: 0, jobs: 1, unpriced: 1 });
    expect(s.topServices[0].name).toBe("Boiler service");
  });

  it("marks totals that include unpriced jobs", () => {
    expect(poundsText({ pence: 123400, jobs: 3, unpriced: 1 })).toBe("£1,234+");
    expect(poundsText({ pence: 0, jobs: 0, unpriced: 0 })).toBe("£0");
  });
});
