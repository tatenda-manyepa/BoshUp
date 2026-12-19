import { describe, expect, it } from "vitest";
import { checkSlot, describeHours, findSlots, preferNearby, type AvailabilityInput } from "./availability";
import { normalisePostcode, travelMinutes } from "./geo";

// Monday 11 Jan 2027, 08:00 London (GMT, so UTC = local)
const NOW = new Date("2027-01-11T08:00:00Z");

const base: AvailabilityInput = {
  timezone: "Europe/London",
  now: NOW,
  hours: [
    { weekday: 1, start: "09:00", end: "17:00" },
    { weekday: 2, start: "09:00", end: "12:00" },
  ],
  busy: [],
  durationMinutes: 60,
  bufferMinutes: 0,
  stepMinutes: 60,
  minNoticeHours: 0,
  maxDaysAhead: 14,
  limit: 50,
  perDay: 50,
};

describe("findSlots", () => {
  it("returns hourly slots inside working hours", () => {
    const slots = findSlots({ ...base, to: "2027-01-11" });
    expect(slots.map((s) => s.start)).toEqual([
      "2027-01-11T09:00:00.000Z",
      "2027-01-11T10:00:00.000Z",
      "2027-01-11T11:00:00.000Z",
      "2027-01-11T12:00:00.000Z",
      "2027-01-11T13:00:00.000Z",
      "2027-01-11T14:00:00.000Z",
      "2027-01-11T15:00:00.000Z",
      "2027-01-11T16:00:00.000Z",
    ]);
    expect(slots[0].label).toBe("Mon 11 Jan, 9am");
  });

  it("respects minimum notice", () => {
    const slots = findSlots({ ...base, to: "2027-01-11", minNoticeHours: 4 });
    expect(slots[0].start).toBe("2027-01-11T12:00:00.000Z");
  });

  it("skips existing bookings and the buffer around them", () => {
    const slots = findSlots({
      ...base,
      to: "2027-01-11",
      bufferMinutes: 30,
      stepMinutes: 30,
      busy: [{ start: "2027-01-11T11:00:00Z", end: "2027-01-11T12:00:00Z" }],
    });
    const starts = slots.map((s) => s.start.slice(11, 16));
    expect(starts).toContain("09:30"); // ends 10:30, 30 min before the 11:00 job
    expect(starts).not.toContain("10:00"); // would end at 11:00 with no buffer
    expect(starts).not.toContain("12:00"); // starts right after the job
    expect(starts).toContain("12:30");
  });

  it("adds travel time between jobs that are far apart", () => {
    const london = { lat: 51.5074, lng: -0.1278 };
    const reading = { lat: 51.4543, lng: -0.9781 }; // ~60 km away
    const gap = travelMinutes(london, reading);
    expect(gap).toBeGreaterThan(120);
    const slots = findSlots({
      ...base,
      to: "2027-01-11",
      stepMinutes: 30,
      location: reading,
      busy: [{ start: "2027-01-11T09:00:00Z", end: "2027-01-11T10:00:00Z", location: london }],
    });
    const firstStart = Date.parse(slots[0].start);
    expect(firstStart).toBeGreaterThanOrEqual(Date.parse("2027-01-11T10:00:00Z") + gap * 60_000);
  });

  it("spreads options across days", () => {
    const slots = findSlots({ ...base, limit: 4, perDay: 2 });
    expect(slots.map((s) => s.start.slice(0, 10))).toEqual([
      "2027-01-11",
      "2027-01-11",
      "2027-01-12",
      "2027-01-12",
    ]);
  });

  it("handles British Summer Time", () => {
    const summerNow = new Date("2027-06-14T06:00:00Z"); // Monday, 07:00 BST
    const slots = findSlots({ ...base, now: summerNow, to: "2027-06-14", limit: 1 });
    expect(slots[0].start).toBe("2027-06-14T08:00:00.000Z"); // 09:00 BST
    expect(slots[0].label).toBe("Mon 14 Jun, 9am");
  });

  it("supports split shifts", () => {
    const slots = findSlots({
      ...base,
      to: "2027-01-11",
      hours: [
        { weekday: 1, start: "07:00", end: "08:00" },
        { weekday: 1, start: "18:00", end: "20:00" },
      ],
      now: new Date("2027-01-11T06:00:00Z"),
    });
    expect(slots.map((s) => s.start.slice(11, 16))).toEqual(["07:00", "18:00", "19:00"]);
  });
});

describe("checkSlot", () => {
  it("accepts a free time inside hours", () => {
    expect(checkSlot(base, "2027-01-11T10:00:00Z")).toEqual({ ok: true });
  });
  it("rejects outside hours", () => {
    expect(checkSlot(base, "2027-01-11T16:30:00Z").ok).toBe(false);
  });
  it("rejects a clash", () => {
    const res = checkSlot(
      { ...base, busy: [{ start: "2027-01-11T10:30:00Z", end: "2027-01-11T11:30:00Z" }] },
      "2027-01-11T10:00:00Z",
    );
    expect(res.ok).toBe(false);
  });
  it("rejects beyond the booking horizon", () => {
    expect(checkSlot({ ...base, maxDaysAhead: 3 }, "2027-01-18T10:00:00Z").ok).toBe(false);
  });
});

describe("helpers", () => {
  it("describes hours", () => {
    expect(describeHours(base.hours)).toBe(
      "Mon: 09:00-17:00; Tue: 09:00-12:00; Wed: closed; Thu: closed; Fri: closed; Sat: closed; Sun: closed",
    );
  });
  it("normalises postcodes", () => {
    expect(normalisePostcode("sw1a1aa")).toBe("SW1A 1AA");
    expect(normalisePostcode(" m1 1ae ")).toBe("M1 1AE");
    expect(normalisePostcode("hello")).toBeNull();
  });
});

describe("route-smart slots", () => {
  const tz = "Europe/London";
  const slot = (iso: string) => ({ start: iso, end: iso, label: iso });
  it("offers days already working nearby first, then the earliest others", () => {
    const here = { lat: 53.4466, lng: -2.2186 }; // M14
    const busy = [
      { start: "2027-01-14T09:00:00Z", end: "2027-01-14T10:00:00Z", location: { lat: 53.45, lng: -2.22 } }, // Thu, round the corner
      { start: "2027-01-12T09:00:00Z", end: "2027-01-12T10:00:00Z", location: { lat: 53.8, lng: -1.55 } }, // Tue, Leeds
    ];
    const slots = ["2027-01-11T10:00:00Z", "2027-01-11T11:00:00Z", "2027-01-12T13:00:00Z", "2027-01-13T10:00:00Z", "2027-01-14T12:00:00Z", "2027-01-14T13:00:00Z", "2027-01-14T14:00:00Z"].map(slot);
    const picked = preferNearby({ timezone: tz, busy, location: here }, slots, 4);
    expect(picked.map((s) => s.start)).toEqual(["2027-01-11T10:00:00Z", "2027-01-11T11:00:00Z", "2027-01-14T12:00:00Z", "2027-01-14T13:00:00Z"]);
    expect(picked.filter((s) => s.nearby).length).toBe(2);
  });
  it("leaves the list alone without a job location", () => {
    const slots = ["2027-01-11T10:00:00Z", "2027-01-11T11:00:00Z"].map(slot);
    expect(preferNearby({ timezone: tz, busy: [], location: null }, slots, 1)).toEqual([slots[0]]);
  });
});
