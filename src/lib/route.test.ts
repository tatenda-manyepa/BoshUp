import { describe, expect, it } from "vitest";
import { dayRoute, postcodeArea } from "./route";

describe("diary by area", () => {
  it("reads the postcode district", () => {
    expect(postcodeArea("m14 5rt")).toBe("M14");
    expect(postcodeArea("SW1A 1AA")).toBe("SW1A");
    expect(postcodeArea("M14")).toBeNull();
  });
  it("groups a day's jobs by area and spots back-and-forth days", () => {
    const r = dayRoute([
      { starts_at: "2027-01-12T09:00:00Z", postcode: "M14 5RT", lat: 53.4466, lng: -2.2186 },
      { starts_at: "2027-01-12T11:00:00Z", postcode: "M20 2AB", lat: 53.42, lng: -2.23 },
      { starts_at: "2027-01-12T13:00:00Z", postcode: "M14 6AA", lat: 53.447, lng: -2.219 },
    ]);
    expect(r.areas).toEqual([{ area: "M14", jobs: 2 }, { area: "M20", jobs: 1 }]);
    expect(r.zigzag).toBe(true);
    expect(r.driveMinutes).toBeGreaterThan(0);
  });
});
