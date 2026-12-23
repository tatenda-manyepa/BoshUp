import { describe, expect, it } from "vitest";
import { captionFrom, jobForPhoto, type PhotoJob } from "./job-photo-rules";

const job = (id: string, created: string, ends: string, more: Partial<PhotoJob> = {}): PhotoJob => ({ id, created_at: `${created}:00Z`, ends_at: `${ends}:00Z`, status: "confirmed", ...more });
const sent = (at: string, path = "p.jpg") => ({ path, at: `${at}:00Z` });

describe("which job a photo belongs to", () => {
  const boiler = job("boiler", "2026-12-01T10:00", "2026-12-10T12:00");
  const tap = job("tap", "2026-12-05T10:00", "2026-12-20T12:00");

  it("goes with the booking made after it", () => {
    expect(jobForPhoto(sent("2026-12-01T09:55"), [boiler])).toBe("boiler");
    expect(jobForPhoto(sent("2026-11-20T09:00"), [boiler])).toBe("boiler");
    expect(jobForPhoto(sent("2026-08-01T09:00"), [boiler])).toBeNull();
  });
  it("goes with the job already booked", () => {
    expect(jobForPhoto(sent("2026-12-03T09:00"), [boiler])).toBe("boiler");
  });
  it("goes with a new job agreed minutes later, not the one already in the diary", () => {
    expect(jobForPhoto(sent("2026-12-05T09:50"), [tap, boiler])).toBe("tap");
    expect(jobForPhoto(sent("2026-12-04T09:50"), [tap, boiler])).toBe("boiler");
  });
  it("goes with the job its quote became, whenever that was", () => {
    expect(jobForPhoto(sent("2026-12-04T09:50", "q.jpg"), [boiler, { ...tap, photos: ["q.jpg"] }])).toBe("tap");
  });
  it("stays with a finished job for two weeks", () => {
    expect(jobForPhoto(sent("2026-12-12T09:00"), [boiler])).toBe("boiler");
    expect(jobForPhoto(sent("2026-12-30T09:00"), [boiler])).toBeNull();
  });
  it("moves on when a booking is cancelled and made again", () => {
    const again = job("again", "2026-12-06T10:00", "2026-12-15T12:00");
    expect(jobForPhoto(sent("2026-12-01T09:55"), [{ ...boiler, status: "cancelled" }, again])).toBe("again");
    expect(jobForPhoto(sent("2026-12-01T09:55"), [])).toBeNull();
  });
});

it("reads the caption the customer typed", () => {
  expect(captionFrom("[Sent a photo with the caption: the leak]")).toBe("the leak");
  expect(captionFrom("[Sent a photo]")).toBeNull();
});
