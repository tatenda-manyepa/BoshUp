import { describe, expect, it } from "vitest";
import { safeDetail } from "./ops-alert";

describe("problem emails to KAI-TEQ", () => {
  it("leave out phone numbers and email addresses", () => {
    expect(safeDetail(new Error("No WhatsApp for +447700 900123 or sam@example.com"))).toBe("Error: No WhatsApp for [number] or [email]");
  });
  it("stay short", () => {
    expect(safeDetail("x".repeat(5000))).toHaveLength(400);
  });
});
