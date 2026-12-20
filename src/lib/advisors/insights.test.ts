import { describe, expect, it } from "vitest";
import { advisorFacts, computeFigures, offLimits, plainNote, suggestions, unsupportedNumbers, type AdvisorBooking, type InsightInput } from "./insights";

const NOW = new Date("2027-01-11T08:00:00Z"); // Monday
const DAY = 86_400_000;
const ago = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString();
const boiler = { name: "Boiler service", duration_minutes: 60, price_from_pence: 8000, deposit_pence: 0 };
const bathroom = { name: "Bathroom refit", duration_minutes: 480, price_from_pence: 20000, deposit_pence: 0 };

let n = 0;
function job(over: Partial<AdvisorBooking>): AdvisorBooking {
  n++;
  return { id: `b${n}`, starts_at: ago(5), status: "completed", source: "whatsapp", customer_id: `c${n}`, services: boiler, ...over };
}

function input(bookings: AdvisorBooking[], over: Partial<InsightInput> = {}): InsightInput {
  return {
    bookings,
    chatsLast30: 0,
    feedback: [],
    hours: [1, 2, 3, 4, 5].map((weekday) => ({ weekday, start: "09:00", end: "17:00" })),
    timeOff: [],
    bufferMinutes: 15,
    timezone: "Europe/London",
    hasReviewLink: true,
    unpricedServices: [],
    now: NOW,
    ...over,
  };
}

describe("advisor figures", () => {
  it("counts the last 30 days against the 30 before, ignoring practise bookings", () => {
    const f = computeFigures(input([job({}), job({ starts_at: ago(10) }), job({ starts_at: ago(40) }), job({ source: "test" })]));
    expect(f.last30).toEqual({ jobs: 2, pence: 16000 });
    expect(f.prev30).toEqual({ jobs: 1, pence: 8000 });
  });

  it("works out earnings per hour including the buffer, and suggests a price review", () => {
    const b = [job({}), job({}), job({ services: bathroom }), job({ services: bathroom })];
    const f = computeFigures(input(b));
    expect(f.rates.map((r) => [r.name, r.perHourPence])).toEqual([
      ["Boiler service", 6400], // £80 over 75 min
      ["Bathroom refit", 2424], // £200 over 495 min
    ]);
    const s = suggestions(f, input(b));
    const rate = s.find((x) => x.key === "rate:Bathroom refit")!;
    expect(rate.advisor).toBe("penny");
    expect(rate.why).toContain("£24 an hour");
    expect(rate.why).toContain("£64 an hour");
  });

  it("asks to chase money owed for 3 days or more, as an approve action", () => {
    const owed = job({ payment_status: "requested", amount_due_pence: 12000, payment_requested_at: ago(4) });
    const f = computeFigures(input([owed]));
    expect(f.owed).toMatchObject({ pence: 12000, jobs: 1, oldestDays: 4 });
    const s = suggestions(f, input([owed]));
    expect(s[0]).toMatchObject({ advisor: "penny", title: "Chase the £120 you're owed", action: { kind: "chase_owed" } });
  });

  it("suggests a deposit where no-shows are common", () => {
    const b = [job({ status: "no_show" }), job({ status: "no_show" }), job({}), job({}), job({})];
    const s = suggestions(computeFigures(input(b)), input(b));
    expect(s.find((x) => x.key === "deposit:Boiler service")?.why).toContain("2 of the last 5");
  });

  it("finds quiet working days, skipping weekends, time off and booked days", () => {
    const booked = job({ status: "confirmed", starts_at: "2027-01-12T10:00:00Z" }); // Tue
    const f = computeFigures(input([booked], { timeOff: [{ starts_at: "2027-01-13T00:00:00Z", ends_at: "2027-01-14T00:00:00Z" }] }));
    expect(f.quietDays[0]).toBe("Thu 14 Jan");
    expect(f.quietDays).not.toContain("Sat 16 Jan");
    expect(f.quietDays).toHaveLength(8); // 10 weekdays minus Tue 12 and Wed 13
  });

  it("a job passed to a team member doesn't fill the owner's day", () => {
    const passed = job({ status: "confirmed", starts_at: "2027-01-12T10:00:00Z", assigned_to: "u2" });
    expect(computeFigures(input([passed])).quietDays).toContain("Tue 12 Jan");
  });

  it("spots customers due their yearly job, unless they've already rebooked", () => {
    const due = job({ starts_at: ago(360), customer_id: "sam", customers: { name: "Sam" } });
    const rebooked = job({ starts_at: ago(350), customer_id: "ann", customers: { name: "Ann" } });
    const next = job({ status: "pending", starts_at: "2027-01-20T10:00:00Z", customer_id: "ann" });
    const f = computeFigures(input([due, rebooked, next]));
    expect(f.dueAgain).toEqual({ customers: 1, names: ["Sam"], service: "Boiler service" });
    expect(suggestions(f, input([])).find((s) => s.advisor === "gaffer" && s.key.startsWith("due:"))?.why).toContain("Sam had a Boiler service");
  });

  it("chat conversion and the review link nudge", () => {
    const b = [job({ created_by: "agent", created_at: ago(3) }), job({}), job({})];
    const i = input(b, { chatsLast30: 10, hasReviewLink: false });
    const f = computeFigures(i);
    expect(f.chats).toEqual({ started: 10, booked: 1, ratePct: 10 });
    const keys = suggestions(f, i).map((s) => s.key);
    expect(keys).toContain("chats:10:1");
    expect(keys).toContain("review-link");
  });
});

describe("advisor note checks", () => {
  const owed = job({ payment_status: "requested", amount_due_pence: 12000, payment_requested_at: ago(4) });
  const f = computeFigures(input([job({}), owed]));
  const facts = advisorFacts("penny", f, suggestions(f, input([owed])));

  it("allows numbers from the figures, in pounds or pence", () => {
    expect(unsupportedNumbers("You're owed £120 by 1 customer, the oldest from 4 days ago.", facts)).toEqual([]);
  });

  it("catches made-up numbers and forecasts", () => {
    expect(unsupportedNumbers("You could make £5,000 more next year, a 25% rise.", facts)).toEqual(["£5000", "25%"]);
  });

  it("blocks regulated advice", () => {
    expect(offLimits("Put the spare cash in a stocks and shares ISA.")).toBe(true);
    expect(offLimits("You could take out a loan for a new van.")).toBe(true);
    expect(offLimits("It's worth checking VAT with your accountant.")).toBe(false);
  });

  it("has a plain note when there's no AI note", () => {
    expect(plainNote("penny", f, [])).toContain("Nothing needs your attention");
    expect(plainNote("gaffer", f, [])).toMatch(/quiet working days|busy/);
  });
});
