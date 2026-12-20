import { describe, expect, it } from "vitest";
import { dayDatesIn, factCheck, moneyIn, timesIn } from "./fact-check";

const NOW = new Date("2026-12-20T20:00:00Z");

describe("fact check", () => {
  it("reads prices and times the way people write them", () => {
    expect(moneyIn("from £80 to £1,250.5, deposit £20")).toEqual([8000, 125050, 2000]);
    expect(timesIn("9am, 2:30pm, 14:30 or 12pm. Call 0800 111 999 within 24 hours")).toEqual([540, 870, 720, 870]);
    expect(dayDatesIn("Tue 22 Dec or Wednesday 23rd December")).toHaveLength(2);
  });

  it("passes a reply that only uses real prices and offered times", () => {
    const sources = ["- Boiler service | 60 min | from £80", '{"slots":[{"label":"Mon 21 Dec, 9am"},{"label":"Mon 21 Dec, 2:30pm"}]}'];
    expect(factCheck("The boiler service is from £80. I can do *Mon 21 Dec, 9am* or 2:30pm.", sources, NOW)).toEqual([]);
  });

  it("catches a made-up price, a made-up time and a wrong weekday", () => {
    const sources = ["- Boiler service | from £80", '{"slots":[{"label":"Mon 21 Dec, 9am"}]}'];
    const problems = factCheck("It's £65 and I can do Tue 21 Dec at 11am.", sources, NOW);
    expect(problems).toHaveLength(3);
    expect(problems.join(" ")).toContain("£65");
    expect(problems.join(" ")).toContain("11:00");
    expect(problems.join(" ")).toContain("Tue 21 Dec");
  });

  it("allows what the customer said and prices stored in pence", () => {
    expect(factCheck("After 3pm works, and the deposit is £20.", ["Customer: anything after 3pm?", '{"deposit_pence":2000}'], NOW)).toEqual([]);
  });

  it("knows next year's dates near new year", () => {
    expect(factCheck("How about Mon 4 Jan?", [], NOW)).toEqual([]);
  });
});
