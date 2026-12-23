import { describe, expect, it } from "vitest";
import { advisorFacts, advisorStats, computeFigures, offLimits, opening, plainNote, suggestions, unsupportedNumbers, type AdvisorBooking, type InsightInput } from "./insights";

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

describe("Penny's money figures", () => {
  it("profit per hour uses the service's usual costs", () => {
    const costly = { ...bathroom, typical_cost_pence: 8000 };
    const b = [job({}), job({}), job({ services: costly }), job({ services: costly })];
    const f = computeFigures(input(b));
    const bath = f.rates.find((r) => r.name === "Bathroom refit")!;
    expect(bath).toMatchObject({ afterCosts: true, avgProfitPence: 12000, perHourPence: 1455 }); // £120 over 495 min
    expect(f.rates.find((r) => r.name === "Boiler service")!.afterCosts).toBe(false);
  });

  it("last calendar month with profit when every job has usual costs", () => {
    const withCost = { ...boiler, typical_cost_pence: 2000 };
    const f = computeFigures(input([job({ starts_at: "2026-12-10T10:00:00Z", services: withCost }), job({ starts_at: "2026-12-20T10:00:00Z", services: withCost })]));
    expect(f.lastMonth).toMatchObject({ label: "December 2026", jobs: 2, pence: 16000, profitPence: 12000 });
  });

  it("cash flow: booked work over the next 4 weeks, less deposits paid, plus money owed", () => {
    const b = [
      job({ status: "confirmed", starts_at: "2027-01-13T10:00:00Z" }),
      job({ status: "confirmed", starts_at: "2027-01-20T10:00:00Z", deposit_status: "paid", deposit_pence: 2000 }),
      job({ status: "confirmed", starts_at: "2027-03-01T10:00:00Z" }), // too far ahead
      job({ payment_status: "requested", amount_due_pence: 5000, payment_requested_at: ago(1) }),
    ];
    const f = computeFigures(input(b));
    expect(f.cashFlow.weeks.map((w) => [w.label, w.pence])).toEqual([["w/c 11 Jan", 8000], ["w/c 18 Jan", 6000], ["w/c 25 Jan", 0], ["w/c 1 Feb", 0]]);
    expect(f.cashFlow).toMatchObject({ bookedPence: 14000, owedPence: 5000, expectedPence: 19000 });
  });

  it("VAT watch near the £90,000 threshold, unless already registered", () => {
    const big = { ...boiler, price_from_pence: 800000 };
    const b = Array.from({ length: 10 }, (_, i) => job({ starts_at: ago(20 + i * 30), services: big }));
    const f = computeFigures(input(b));
    expect(f.vat).toMatchObject({ turnover12mPence: 8000000, pct: 89 });
    expect(suggestions(f, input(b)).find((s) => s.key.startsWith("vat:"))?.title).toBe("Keep an eye on VAT");
    const registered = computeFigures(input(b, { vatRegistered: true }));
    expect(suggestions(registered, input(b)).some((s) => s.key.startsWith("vat:"))).toBe(false);
  });

  it("tax pot: asks to set one up, then says what to put aside this month", () => {
    expect(suggestions(computeFigures(input([])), input([])).some((s) => s.key === "taxpot:setup")).toBe(true);
    const paid = job({ payment_status: "paid", paid_pence: 40000, paid_at: "2027-01-05T10:00:00Z" });
    const f = computeFigures(input([paid], { taxPotPct: 25 }));
    expect(f.taxPot).toMatchObject({ pct: 25, paidInThisMonthPence: 40000, potPence: 10000, month: "January" });
    expect(suggestions(f, input([])).find((s) => s.key.startsWith("taxpot:January"))?.title).toBe("Put £100 in your tax pot");
    expect(advisorStats("penny", f)[2]).toMatchObject({ label: "Tax pot (25%)", value: "£100" });
  });
});

describe("Frank's growth figures", () => {
  it("suggests a price review when the diary is nearly full and work is growing", () => {
    // Every weekday 09:00-17:00 for the next 14 days filled with 8h jobs.
    const days = Array.from({ length: 14 }, (_, i) => new Date(NOW.getTime() + (i + 1) * DAY)).filter((d) => d.getUTCDay() >= 1 && d.getUTCDay() <= 5);
    const full = { ...boiler, duration_minutes: 465 };
    const b = [...days.map((d) => job({ status: "confirmed", starts_at: new Date(d.setUTCHours(9)).toISOString(), services: full })), ...Array.from({ length: 6 }, () => job({}))];
    const f = computeFigures(input(b));
    expect(f.bookedPct).toBe(100);
    expect(suggestions(f, input(b)).find((s) => s.key.startsWith("prices:"))?.title).toBe("Time to look at your prices");
  });
});

describe("advisor note checks", () => {
  const owed = job({ payment_status: "requested", amount_due_pence: 12000, payment_requested_at: ago(4) });
  const f = computeFigures(input([job({}), owed]));
  const facts = advisorFacts("penny", f, suggestions(f, input([owed])));

  it("allows numbers from the figures, in pounds or pence", () => {
    expect(unsupportedNumbers("You're owed £120 by 1 customer, the oldest from 4 days ago.", facts)).toEqual([]);
  });

  it("a percentage must be a real percentage, not just any number in the figures", () => {
    expect(unsupportedNumbers("Up 4%.", facts)).toEqual(["4%"]);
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

describe("what they say first", () => {
  it("Penny opens with money owed, by first name", () => {
    const f = computeFigures(input([job({ payment_status: "requested", amount_due_pence: 8000, payment_requested_at: ago(1) })]));
    expect(opening("penny", f, "Kinte Kunta")).toBe("You've got £80 still to come in, Kinte.");
    expect(opening("penny", computeFigures(input([])), null)).toBe("Your books are ready. Let's get that first job on them.");
  });
  it("Frank opens with the quiet days, and the picture agrees", () => {
    const f = computeFigures(input([]));
    expect(opening("gaffer", f, "Sam")).toBe(`${f.quietDays.length} quiet days coming up, Sam. Let's fill them.`);
    expect(f.days).toHaveLength(14);
    expect(f.days.filter((d) => d.state === "quiet")).toHaveLength(f.quietDays.length);
    expect(opening("gaffer", computeFigures(input([], { hours: [] })), null)).toContain("Set your working hours");
  });
});

describe("JobBrief", () => {
  it("sums up the week in plain words", async () => {
    const { mondayBrief } = await import("./insights");
    const b = [job({ status: "confirmed", starts_at: "2027-01-13T10:00:00Z" }), job({ payment_status: "requested", amount_due_pence: 5000, payment_requested_at: ago(2) })];
    expect(mondayBrief(computeFigures(input(b)))).toMatch(/^This week: 1 job booked, worth £80\. £50 still owed by 1 customer\. Quiet days ahead: .+\. Last 30 days: 1 job, £50\.$/);
  });
});
