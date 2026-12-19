import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readState, signState } from "./google-calendar";

describe("google calendar state", () => {
  beforeEach(() => {
    process.env.GOOGLE_CLIENT_SECRET = "test-secret";
  });
  afterEach(() => {
    delete process.env.GOOGLE_CLIENT_SECRET;
  });
  it("round-trips a signed state", () => {
    const s = signState("b1", "u1", 1_000_000);
    expect(readState(s, 1_000_000 + 60_000)).toEqual({ b: "b1", u: "u1" });
  });
  it("rejects tampering and old states", () => {
    const s = signState("b1", "u1", 1_000_000);
    expect(readState(s.replace(/^./, "x"), 1_000_000)).toBeNull();
    expect(readState(s, 1_000_000 + 31 * 60_000)).toBeNull();
  });
});
