import { describe, expect, it } from "vitest";
import { launchProblem } from "./launch-check";

describe("launching on the wrong Stripe keys", () => {
  it("says nothing until a launch date is set", () => expect(launchProblem("", "sk_test_1")).toBeNull());
  it("says nothing once the live key is in", () => {
    expect(launchProblem("2027-02-01", "sk_live_1")).toBeNull();
    expect(launchProblem("2027-02-01", " rk_live_1 ")).toBeNull();
  });
  it("warns on the sandbox key, a missing key or the wrong kind of key", () => {
    expect(launchProblem("2027-02-01", "sk_test_1")).toContain("sandbox");
    expect(launchProblem("2027-02-01", undefined)).toContain("no Stripe key");
    expect(launchProblem("2027-02-01", "pk_live_1")).toContain("doesn't look like a live");
  });
  it("never repeats the key", () => expect(launchProblem("2027-02-01", "sk_test_secret")).not.toContain("secret"));
  it("warns when the date can't be read, since the card offer wouldn't start", () => expect(launchProblem("1st Feb 2027", "sk_live_1")).toContain("can't be read"));
});
