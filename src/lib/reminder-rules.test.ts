import { describe, expect, it } from "vitest";
import { isReminderDue, reminderParams, reminderText, whenText } from "./reminder-rules";

const TZ = "Europe/London";
const at = (iso: string) => new Date(iso);
const booking = (starts_at: string, created_at = "2027-01-01T09:00:00Z") => ({
  starts_at,
  created_at,
  customers: { name: "Sam Smith" },
  services: { name: "Boiler service" },
});

describe("reminder rules", () => {
  it("is due within 24 hours of the start, in the daytime", () => {
    const b = booking("2027-01-14T09:00:00Z");
    expect(isReminderDue(b, TZ, at("2027-01-13T10:00:00Z"))).toBe(true);
    expect(isReminderDue(b, TZ, at("2027-01-13T08:00:00Z"))).toBe(false); // 25 hours before
    expect(isReminderDue(b, TZ, at("2027-01-14T09:30:00Z"))).toBe(false); // already started
  });

  it("waits for daytime: nothing between 8pm and 8am", () => {
    const b = booking("2027-01-14T21:00:00Z");
    expect(isReminderDue(b, TZ, at("2027-01-13T21:15:00Z"))).toBe(false);
    expect(isReminderDue(b, TZ, at("2027-01-14T07:45:00Z"))).toBe(false);
    expect(isReminderDue(b, TZ, at("2027-01-14T08:00:00Z"))).toBe(true);
  });

  it("skips bookings made less than 12 hours before the start", () => {
    const b = booking("2027-01-14T15:00:00Z", "2027-01-14T06:00:00Z");
    expect(isReminderDue(b, TZ, at("2027-01-14T10:00:00Z"))).toBe(false);
  });

  it("uses local time, including summer time", () => {
    expect(whenText("2027-07-15T08:30:00Z", TZ, at("2027-07-14T12:00:00Z"))).toBe("tomorrow (Thu 15 Jul) at 9:30am");
    expect(whenText("2027-01-14T14:00:00Z", TZ, at("2027-01-14T09:00:00Z"))).toBe("today at 2pm");
  });

  it("writes a short, friendly message", () => {
    const b = booking("2027-01-14T09:00:00Z");
    const biz = { name: "Dave's Plumbing", owner_name: "Dave", timezone: TZ };
    const now = at("2027-01-13T10:00:00Z");
    expect(reminderText(b, biz, now)).toBe(
      "Hi Sam, just a reminder of your boiler service with Dave's Plumbing. It's booked for tomorrow (Thu 14 Jan) at 9am. Reply here if you need to change anything.",
    );
    expect(reminderText(b, biz, now, "Please leave the drive clear.")).toMatch(/anything\.\n\nPlease leave the drive clear\.$/);
    expect(reminderParams(b, biz, now)).toEqual(["Sam", "boiler service", "Dave's Plumbing", "tomorrow (Thu 14 Jan) at 9am"]);
  });
});
