import { describe, expect, it } from "vitest";
import { bookOnWhatsApp, outwardCode, pageUrl, productDescription, slugify } from "./business-page";

describe("business page", () => {
  it("makes the same slugs as the database", () => {
    expect(slugify("Kinte Kunta")).toBe("kinte-kunta");
    expect(slugify("Dave's Plumbing & Heating")).toBe("daves-plumbing-heating");
    expect(slugify("!!!")).toBe("business");
  });
  it("builds the address", () => {
    expect(pageUrl("https://boshup.kai-teq.com/", "kinte-kunta")).toBe("https://boshup.kai-teq.com/b/kinte-kunta");
  });
  it("shows only the area of a postcode", () => {
    expect(outwardCode("de1 1fb")).toBe("DE1");
    expect(outwardCode("SW1A 1AA")).toBe("SW1A");
    expect(outwardCode(null)).toBeNull();
  });
  it("opens WhatsApp with a message ready", () => {
    expect(bookOnWhatsApp("+1 555-647-5175", "Kinte Kunta", "Boiler service")).toBe("https://wa.me/15556475175?text=Hi%20Kinte%20Kunta%2C%20I'd%20like%20to%20book%20a%20boiler%20service.");
    expect(bookOnWhatsApp(null, "X")).toBeNull();
  });
  it("describes the business for Stripe", () => {
    expect(productDescription({ name: "K", trade: "Plumber", work_mode: "mobile", home_postcode: "DE1 1FB" })).toMatch(/^Plumber at customers' homes around DE1/);
  });
});
