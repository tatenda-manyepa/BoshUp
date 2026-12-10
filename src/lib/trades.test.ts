import { describe, expect, it } from "vitest";
import { TEMPLATES } from "./templates";
import { TRADES, findTrade, searchTrades, tradeKey } from "./trades";

describe("trades", () => {
  it("every trade points at a real template, with no duplicate names", () => {
    const ids = new Set(TEMPLATES.map((t) => t.id));
    for (const t of TRADES) expect(ids.has(t.template), t.name).toBe(true);
    const keys = TRADES.map((t) => tradeKey(t.name));
    expect(new Set(keys).size).toBe(keys.length);
    expect(TRADES.length).toBeGreaterThan(200);
  });

  it("finds trades by start of name, by word and by alias", () => {
    expect(searchTrades("plu")[0].name).toBe("Plumber");
    expect(searchTrades("lash").map((t) => t.name)).toContain("Lash technician");
    expect(searchTrades("sparky").map((t) => t.name)).toContain("Electrician");
    expect(searchTrades("double glazing").map((t) => t.name)).toContain("Window fitter");
  });

  it("matches typed names regardless of case and spacing", () => {
    expect(findTrade("  dog   WALKER ")?.template).toBe("dog_walker");
    expect(findTrade("Underwater basket weaver")).toBeUndefined();
  });

  it("includes approved extra trades", () => {
    const extra = [{ name: "Bee keeper", template: "trade_general", group: "Added by tradespeople" }];
    expect(searchTrades("bee", extra)[0].name).toBe("Bee keeper");
  });
});
