import { describe, expect, it } from "vitest";
import { normalisePhone, ReportForm } from "./reports";

describe("report form", () => {
  const base = { reason: "deposit", details: "Paid a £50 deposit for Saturday and they never came or replied." };

  it("needs the business's name or number", () => {
    expect(ReportForm.safeParse(base).success).toBe(false);
    expect(ReportForm.safeParse({ ...base, business_phone: "07700 900123" }).success).toBe(true);
    expect(ReportForm.safeParse({ ...base, business_name: "Ace Plumbing" }).success).toBe(true);
  });

  it("needs a real reason and enough detail", () => {
    expect(ReportForm.safeParse({ ...base, business_name: "X", reason: "nope" }).success).toBe(false);
    expect(ReportForm.safeParse({ ...base, business_name: "X", details: "bad" }).success).toBe(false);
  });

  it("treats blank optional fields as missing", () => {
    const r = ReportForm.parse({ ...base, business_name: "Ace", reporter_name: "  ", business_id: "" });
    expect(r.reporter_name).toBeUndefined();
    expect(r.business_id).toBeUndefined();
  });
});

describe("normalisePhone", () => {
  it("matches UK numbers however they're typed", () => {
    expect(normalisePhone("07700 900123")).toBe("447700900123");
    expect(normalisePhone("+44 7700 900123")).toBe("447700900123");
    expect(normalisePhone("0044 7700 900123")).toBe("447700900123");
    expect(normalisePhone("123")).toBeNull();
  });
});
