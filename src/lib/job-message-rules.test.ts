import { describe, expect, it } from "vitest";
import { checklistText, followupText, isChecklistDue, isFollowupDue, oneLine, optKeyword, parseRating } from "./job-message-rules";

const TZ = "Europe/London";

describe("pre-job checklist", () => {
  it("goes out the evening before a morning job, not in the small hours", () => {
    const job = "2027-01-12T09:00:00Z";
    expect(isChecklistDue(job, TZ, new Date("2027-01-11T17:00:00Z"))).toBe(false); // 16h before
    expect(isChecklistDue(job, TZ, new Date("2027-01-11T18:30:00Z"))).toBe(true);
    expect(isChecklistDue(job, TZ, new Date("2027-01-12T02:00:00Z"))).toBe(false); // 2am
    expect(isChecklistDue(job, TZ, new Date("2027-01-12T07:00:00Z"))).toBe(true); // booked late: morning of
    expect(isChecklistDue(job, TZ, new Date("2027-01-12T08:45:00Z"))).toBe(false); // too late to help
  });

  it("lists the jobs and the kit, and fits on one line for templates", () => {
    const now = new Date("2027-01-11T18:30:00Z");
    const text = checklistText(
      [
        { starts_at: "2027-01-12T13:00:00Z", service: "Leak repair", customer: "Ann Lee", postcode: "M14 5RT", job_details: null },
        { starts_at: "2027-01-12T09:00:00Z", service: "Boiler service", customer: "Sam Jones", postcode: null, job_details: "Worcester combi" },
      ],
      ["Fittings", "Gas Safe ID card"],
      TZ,
      now,
    );
    expect(text.indexOf("Boiler service")).toBeLessThan(text.indexOf("Leak repair"));
    expect(text).toContain("tomorrow (Tue 12 Jan) at 9am: Boiler service for Sam (Worcester combi)");
    expect(text).toContain("- Gas Safe ID card");
    expect(oneLine(text)).not.toContain("\n");
    expect(oneLine(text)).toContain(" · Gas Safe ID card");
  });
});

describe("after the job", () => {
  it("follows up from an hour after the job, in daytime, for two days", () => {
    const end = "2027-01-12T10:00:00Z";
    expect(isFollowupDue(end, TZ, new Date("2027-01-12T10:30:00Z"))).toBe(false);
    expect(isFollowupDue(end, TZ, new Date("2027-01-12T11:15:00Z"))).toBe(true);
    expect(isFollowupDue(end, TZ, new Date("2027-01-12T21:00:00Z"))).toBe(false);
    expect(isFollowupDue(end, TZ, new Date("2027-01-15T11:00:00Z"))).toBe(false);
  });

  it("puts aftercare first, then the first question", () => {
    const text = followupText({ customerName: "Sam Jones", businessName: "Dave's Plumbing", aftercare: "Watch the joints.", firstQuestion: "How would you rate the job, from 1 to 5?" });
    expect(text).toBe("Hi Sam, thanks for choosing Dave's Plumbing.\n\nWatch the joints.\n\nHow would you rate the job, from 1 to 5? Just reply here.");
    expect(followupText({ customerName: null, businessName: "X", firstQuestion: "Q?" })).toBe("Hi, thanks for choosing X.\n\nQ? Just reply here.");
  });

  it("reads ratings from short replies", () => {
    expect(parseRating("5")).toBe(5);
    expect(parseRating("4/5 great job")).toBe(4);
    expect(parseRating("a three I'd say")).toBe(3);
    expect(parseRating("10")).toBeNull();
    expect(parseRating("thanks!")).toBeNull();
  });

  it("spots STOP and START", () => {
    expect(optKeyword("STOP")).toBe("stop");
    expect(optKeyword(" Unsubscribe. ")).toBe("stop");
    expect(optKeyword("start")).toBe("start");
    expect(optKeyword("please stop by at 3")).toBeNull();
  });
});

describe("passed-on job messages", async () => {
  const { isSubReminderDue, customerUpdateText } = await import("./job-message-rules");
  const tz = "Europe/London";
  const now = new Date("2026-12-19T18:00:00Z"); // 6pm Saturday
  const tomorrow9 = "2026-12-20T09:00:00Z";

  it("reminds the evening before, but not straight after they said yes", () => {
    expect(isSubReminderDue(tomorrow9, "2026-12-19T10:00:00Z", tz, now)).toBe(true);
    expect(isSubReminderDue(tomorrow9, "2026-12-19T17:30:00Z", tz, now)).toBe(false);
    expect(isSubReminderDue("2026-12-22T09:00:00Z", null, tz, now)).toBe(false);
  });

  it("tells the customer who's coming and when", () => {
    expect(customerUpdateText("Vee", tomorrow9, tz, now)).toBe("Vee will be doing the job tomorrow (Sun 20 Dec) at 9am.");
  });
});
