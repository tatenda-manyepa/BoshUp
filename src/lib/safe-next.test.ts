import { describe, expect, it } from "vitest";
import { safeNext } from "./safe-next";

describe("where to go after logging in", () => {
  it("stays inside BoshUp!", () => {
    expect(safeNext("/join/abc?from=job", "/app")).toBe("/join/abc?from=job");
    for (const bad of ["//evil.com", "/\\evil.com", "/\t/evil.com", "https://evil.com", "", null, undefined]) expect(safeNext(bad, "/app")).toBe("/app");
  });
});
