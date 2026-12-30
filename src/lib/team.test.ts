import { describe, expect, it } from "vitest";
import { canPassJobsOn, doerLabel, hasTeam, inviteState, newToken, waDigits } from "./team";

const base = { plan: "trial", created_at: new Date().toISOString(), subscription_status: null, current_period_end: null, whatsapp_off_at: null, suspended_at: null } as never;

describe("team", () => {
  it("comes with the trial and Growth only", () => {
    expect(hasTeam(base)).toBe(true);
    expect(hasTeam({ ...(base as object), plan: "growth", subscription_status: "active" } as never)).toBe(true);
    expect(hasTeam({ ...(base as object), plan: "pro", subscription_status: "active" } as never)).toBe(false);
  });
  it("passing a job to another tradesperson comes with every plan", () => {
    const on = (["trial", "starter", "pro", "growth", "cancelled"] as const).filter((plan) => canPassJobsOn({ ...(base as object), plan } as never));
    expect(on).toEqual(["trial", "starter", "pro", "growth"]);
  });
  it("knows when an invite can't be used", () => {
    const now = new Date("2027-01-20T12:00:00Z");
    expect(inviteState({ created_at: "2027-01-19T12:00:00Z", accepted_at: null, revoked_at: null }, now)).toBe("ok");
    expect(inviteState({ created_at: "2027-01-01T12:00:00Z", accepted_at: null, revoked_at: null }, now)).toBe("expired");
    expect(inviteState({ created_at: "2027-01-19T12:00:00Z", accepted_at: "x", revoked_at: null }, now)).toBe("used");
    expect(inviteState({ created_at: "2027-01-19T12:00:00Z", accepted_at: null, revoked_at: "x" }, now)).toBe("revoked");
  });
  it("makes long, URL-safe tokens", () => {
    const t = newToken();
    expect(t).toMatch(/^[A-Za-z0-9_-]{30,}$/);
    expect(newToken()).not.toBe(t);
  });
  it("turns UK mobiles into wa.me digits", () => {
    expect(waDigits("07700 900123")).toBe("447700900123");
    expect(waDigits("+447700900123")).toBe("447700900123");
    expect(waDigits("12")).toBeNull();
  });
  it("labels who's doing a job", () => {
    expect(doerLabel({ assigned_to: "u1", sub_name: null }, { u1: "Dave" })).toBe("Dave");
    expect(doerLabel({ assigned_to: null, sub_name: "Mo", handoff_status: "accepted" }, {})).toBe("Mo (accepted)");
    expect(doerLabel({ assigned_to: null, sub_name: null }, {})).toBeNull();
  });
});
