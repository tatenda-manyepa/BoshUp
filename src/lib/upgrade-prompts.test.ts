import { describe, expect, it } from "vitest";
import { moneyPrompt, todayPrompt } from "./upgrade-prompts";

const jobs = (...statuses: string[]) => statuses.map((status) => ({ status }));

describe("upgrade prompts", () => {
  it("offer Pro on Starter when money is owed, and only then", () => {
    expect(moneyPrompt("starter", 1)).toMatchObject({ plan: "Pro" });
    expect(moneyPrompt("starter", 0)).toBeNull();
    for (const plan of ["trial", "pro", "growth"] as const) expect(moneyPrompt(plan, 3)).toBeNull();
  });
  it("on Today, match what's happening", () => {
    expect(todayPrompt("starter", jobs("confirmed"))?.title).toContain("Got everything");
    expect(todayPrompt("starter", jobs("confirmed", "completed"))?.text).toContain("Google review");
    expect(todayPrompt("starter", jobs("no_show"))).toBeNull();
    expect(todayPrompt("pro", jobs("confirmed", "confirmed", "confirmed"))).toBeNull();
    expect(todayPrompt("pro", jobs("confirmed", "confirmed", "confirmed", "confirmed"))).toMatchObject({ plan: "Growth" });
    for (const plan of ["trial", "growth"] as const) expect(todayPrompt(plan, jobs("confirmed", "confirmed", "confirmed", "confirmed", "completed"))).toBeNull();
  });
});
