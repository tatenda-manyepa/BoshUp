import { describe, expect, it } from "vitest";
import type { Business } from "@/lib/types";
import { cardEarned, cardIncluded, offerEnds, cleanPhone, dialable, fileName, initials, plainText, startingCard, vCard, type CardDetails } from "./rules";

const signedUp = "2027-01-01T09:00:00Z";
const b = (plan: Business["plan"], extra: Partial<Business> = {}) => ({ plan, created_at: signedUp, ...extra });
const day = (n: number) => new Date(Date.parse(signedUp) + n * 86_400_000);

describe("who gets the free card", () => {
  it("needs a plan and the 7-day trial to be over", () => {
    expect(cardEarned(b("trial"), null, day(3))).toBe(false);
    expect(cardEarned(b("trial"), null, day(9))).toBe(false);
    expect(cardEarned(b("starter"), null, day(2))).toBe(false);
    expect(cardEarned(b("starter"), null, day(7))).toBe(true);
    expect(cardEarned(b("growth"), null, day(10))).toBe(true);
    expect(cardEarned(b("cancelled"), null, day(30))).toBe(false);
  });
  it("never while KAI-TEQ has suspended the account", () => {
    expect(cardEarned(b("pro", { suspended_at: signedUp }), null, day(20))).toBe(false);
  });
});

describe("the 6-month offer", () => {
  const ends = offerEnds("2027-01-15");
  const joined = (plan: Business["plan"], first_subscribed_at: string | null) => b(plan, { first_subscribed_at });
  const later = new Date("2028-01-01T12:00:00Z");
  it("closes 6 months after launch, at midnight UK time", () => {
    expect(ends?.toISOString()).toBe("2027-07-14T23:00:00.000Z"); // British Summer Time
    expect(offerEnds("")).toBeNull();
    expect(offerEnds("15/01/2027")).toBeNull();
  });
  it("gives the card on any plan to those who subscribed in time, for good", () => {
    expect(cardIncluded(joined("starter", "2027-07-14T22:59:00Z"), ends, later)).toBe(true);
    expect(cardEarned(joined("starter", "2027-07-14T22:59:00Z"), ends, later)).toBe(true);
  });
  it("needs Pro or Growth afterwards", () => {
    expect(cardIncluded(joined("starter", "2027-07-15T00:00:00Z"), ends, later)).toBe(false);
    expect(cardIncluded(joined("pro", "2027-07-15T00:00:00Z"), ends, later)).toBe(true);
    expect(cardIncluded(joined("growth", "2027-07-15T00:00:00Z"), ends, later)).toBe(true);
    expect(cardIncluded(joined("trial", null), ends, later)).toBe(false);
  });
  it("still waits for the trial to end when they subscribe on the last day", () => {
    const late = { ...joined("starter", "2027-07-14T12:00:00Z"), created_at: "2027-07-12T12:00:00Z" };
    expect(cardEarned(late, ends, new Date("2027-07-16T12:00:00Z"))).toBe(false);
    expect(cardEarned(late, ends, new Date("2027-07-19T12:00:00Z"))).toBe(true);
  });
  it("is open to every plan until a launch day is set", () => {
    expect(cardIncluded(joined("starter", null), null, later)).toBe(true);
  });
});

const card: CardDetails = { name: "Sam Hartley", role: "Owner", business_name: "Hartley, Sons & Co", tagline: null, phone: "07700 900123", email: "sam@example.com", picture: "initials" };

describe("the card's details", () => {
  it("makes initials", () => {
    expect(initials("Sam Hartley")).toBe("SH");
    expect(initials("mary jane o'neill")).toBe("MO");
    expect(initials("Élodie")).toBe("É");
    expect(initials("  ")).toBe("B!");
  });
  it("reads phone numbers", () => {
    expect(dialable("07700 900123")).toBe("+447700900123");
    expect(dialable("+44 (0)20 7946 0000")).toBe("+442079460000");
    expect(dialable("0044 7700 900123")).toBe("00447700900123");
    expect(cleanPhone("call me")).toBeNull();
  });
  it("makes a contact file phones can open", () => {
    const v = vCard(card, "https://boshup.kai-teq.com/c/abc");
    expect(v).toContain("N:Hartley;Sam;;;\r\n");
    expect(v).toContain("ORG:Hartley\\, Sons & Co\r\n");
    expect(v).toContain("TEL;TYPE=WORK,VOICE:+447700900123\r\n");
    expect(v.endsWith("END:VCARD\r\n")).toBe(true);
  });
  it("doesn't let a name add its own lines, and folds long ones", () => {
    const v = vCard({ ...card, name: "Sam\r\nTEL:999", role: "é".repeat(80) }, "https://x");
    expect(v).not.toMatch(/^TEL:999/m);
    for (const line of v.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });
  it("drops what the picture's fonts can't draw", () => {
    expect(plainText("Łukasz Żółć 🔧 · Siân Ŵyn")).toBe("Łukasz Żółć · Siân Ŵyn");
  });
  it("names the download safely", () => {
    expect(fileName('Zoë "Z" O\'Neil')).toBe("zoe-z-o-neil");
    expect(fileName("李")).toBe("business-card");
  });
  it("starts from what BoshUp! knows, preferring the business number to the owner's own mobile", () => {
    const start = startingCard({ name: "Hartley Plumbing", owner_name: "Sam", owner_mobile: "+447700900999", trade: "Plumber", home_postcode: "DE1 1FB", logo_path: null } as Business, { email: "sam@example.com", whatsapp: "+44 7700 900123" });
    expect(start).toMatchObject({ phone: "07700 900123", tagline: "Plumber · Covering DE1 and nearby", picture: "initials" });
  });
});
