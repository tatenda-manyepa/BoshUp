import { describe, expect, it } from "vitest";
import { companyCanTrade, normaliseCompanyNumber } from "./companies-house";

describe("Companies House helpers", () => {
  it("tidies company numbers", () => {
    expect(normaliseCompanyNumber("17601437")).toBe("17601437");
    expect(normaliseCompanyNumber("1234")).toBe("00001234");
    expect(normaliseCompanyNumber(" sc 123456 ")).toBe("SC123456");
    expect(normaliseCompanyNumber("KAI-TEQ Ltd")).toBeNull();
  });
  it("only lets live companies through", () => {
    expect(companyCanTrade("active")).toBe(true);
    expect(companyCanTrade("dissolved")).toBe(false);
    expect(companyCanTrade("liquidation")).toBe(false);
  });
});
