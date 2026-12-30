import { describe, expect, it } from "vitest";
import { JOB_SITES, jobSitesFor } from "./job-sites";
import { TRADES } from "./trades";

const ids = (trade: string | null) => jobSitesFor(trade).map((s) => s.id);

describe("job sites", () => {
  it("show every site to building trades and to trades we don't know", () => {
    expect(ids("Tiler")).toHaveLength(JOB_SITES.length);
    expect(ids("Thatcher of roofs")).toHaveLength(JOB_SITES.length);
    expect(ids(null)).toHaveLength(JOB_SITES.length);
  });
  it("leave out building sites for hair, beauty and health", () => {
    expect(ids("Barber")).toEqual(["bark"]);
    expect(ids("Personal trainer")).toEqual(["bark"]);
  });
  it("match any trade when there are several", () => {
    expect(ids("Barber & Plasterer")).toContain("mybuilder");
    expect(ids("Dog walker, Gardener")).toContain("airtasker");
  });
  it("only use trade groups that exist, and secure links", () => {
    const groups = new Set(TRADES.map((t) => t.group));
    for (const s of JOB_SITES) {
      for (const g of s.groups ?? []) expect(groups.has(g)).toBe(true);
      expect(s.url).toMatch(/^https:\/\//);
    }
  });
});
