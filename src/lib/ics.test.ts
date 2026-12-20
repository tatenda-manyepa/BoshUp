import { describe, expect, it } from "vitest";
import { appleMapsLink, destination, googleMapsLink } from "./directions";
import { buildIcs, fold, icsText } from "./ics";

describe("directions", () => {
  it("goes to the address and postcode", () => {
    expect(destination({ address: "12 High St, Derby", postcode: "de1 1fb" })).toBe("12 High St, Derby, DE1 1FB");
    expect(destination({ address: "12 High St, Derby DE1 1FB", postcode: "DE1 1FB" })).toBe("12 High St, Derby DE1 1FB");
    expect(destination({ postcode: "DE1 1FB" })).toBe("DE1 1FB");
    expect(destination({ lat: 52.9, lng: -1.47 })).toBe("52.9,-1.47");
    expect(destination({ address: "At Kinte Kunta" })).toBeNull();
  });
  it("opens Google Maps and Apple Maps", () => {
    expect(googleMapsLink({ postcode: "DE1 1FB" })).toBe("https://www.google.com/maps/dir/?api=1&destination=DE1%201FB&travelmode=driving");
    expect(appleMapsLink({ postcode: "DE1 1FB" })).toBe("https://maps.apple.com/?daddr=DE1%201FB&dirflg=d");
    expect(googleMapsLink({})).toBeNull();
  });
});

describe("calendar feed", () => {
  it("escapes and folds", () => {
    expect(icsText("a,b;c\nd")).toBe("a\\,b\\;c\\nd");
    const long = "DESCRIPTION:" + "x".repeat(100);
    expect(fold(long).split("\r\n ").every((l) => l.length <= 75)).toBe(true);
  });
  it("lists jobs as events", () => {
    const ics = buildIcs({
      name: "Kinte Kunta jobs",
      appUrl: "https://boshup.kai-teq.com",
      now: new Date("2026-12-20T20:00:00Z"),
      jobs: [{ id: "b1", starts_at: "2026-12-21T09:00:00Z", ends_at: "2026-12-21T10:00:00Z", status: "confirmed", service: "Boiler service", customer: "Sam Jones", phone: "+447700900123", place: "12 High St, DE1 1FB", details: null }],
    });
    expect(ics).toContain("BEGIN:VCALENDAR\r\n");
    expect(ics).toContain("UID:b1@boshup");
    expect(ics).toContain("DTSTART:20261221T090000Z");
    expect(ics).toContain("SUMMARY:Boiler service · Sam Jones");
    expect(ics).toContain("LOCATION:12 High St\\, DE1 1FB");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });
});
