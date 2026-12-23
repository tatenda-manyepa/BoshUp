import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { access, canAnswerCustomers, hasAnyPlan, hasOwnerJo, hasPro, isSuspended, planForSubscription, planFromLookupKey, priceLookupKey, PLANS } from "./plans";
import { verifyStripeSignature } from "./stripe";

const signedUp = "2027-01-01T09:00:00Z";
const day = (n: number) => new Date(Date.parse(signedUp) + n * 86_400_000);

describe("plans", () => {
  it("are flat: £29, £59 and £99", () => {
    expect(PLANS.map((p) => [p.id, p.pence])).toEqual([
      ["starter", 2900],
      ["pro", 5900],
      ["growth", 9900],
    ]);
  });

  it("round-trips Stripe lookup keys", () => {
    expect(planFromLookupKey(priceLookupKey("pro"))).toBe("pro");
    expect(planFromLookupKey("something_else")).toBeNull();
  });
});

describe("access", () => {
  const trial = { plan: "trial" as const, created_at: signedUp };

  it("gives 7 free days from sign-up", () => {
    expect(access(trial, day(0.5))).toMatchObject({ state: "trial", daysLeft: 7 });
    expect(access(trial, day(6.5))).toMatchObject({ state: "trial", daysLeft: 1 });
  });

  it("pauses replies the moment the trial ends without a plan", () => {
    expect(access(trial, day(7))).toEqual({ state: "ended", reason: "trial_over" });
    expect(canAnswerCustomers(trial, day(7.01))).toBe(false);
  });

  it("keeps a paying business answering, even with a late payment", () => {
    expect(access({ plan: "starter", created_at: signedUp, subscription_status: "active" }, day(40))).toEqual({ state: "paid", plan: "starter", pastDue: false });
    expect(access({ plan: "pro", created_at: signedUp, subscription_status: "past_due" }, day(40))).toMatchObject({ pastDue: true });
    expect(canAnswerCustomers({ plan: "cancelled", created_at: signedUp }, day(2))).toBe(false);
  });

  it("stops answering the moment KAI-TEQ switches WhatsApp off or suspends", () => {
    const paying = { plan: "growth" as const, created_at: signedUp, subscription_status: "active" };
    expect(canAnswerCustomers(paying, day(40))).toBe(true);
    expect(canAnswerCustomers({ ...paying, whatsapp_off_at: day(39).toISOString() }, day(40))).toBe(false);
    expect(canAnswerCustomers({ ...trial, suspended_at: day(1).toISOString() }, day(2))).toBe(false);
    expect(isSuspended({ suspended_at: null })).toBe(false);
  });

  it("maps Stripe subscription states to plans", () => {
    expect(planForSubscription("active", "growth")).toBe("growth");
    expect(planForSubscription("past_due", "starter")).toBe("starter");
    expect(planForSubscription("canceled", "starter")).toBe("cancelled");
    expect(planForSubscription("unpaid", "starter")).toBe("cancelled");
    expect(planForSubscription("active", null)).toBe("cancelled");
  });
});

describe("verifyStripeSignature", () => {
  const secret = "whsec_test";
  const body = '{"id":"evt_1"}';
  const now = 1_800_000_000_000;
  const t = Math.floor(now / 1000);
  const sig = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");

  it("accepts Stripe's signature", () => expect(verifyStripeSignature(body, `t=${t},v1=${sig}`, secret, 300, now)).toBe(true));
  it("rejects a changed body", () => expect(verifyStripeSignature(body + " ", `t=${t},v1=${sig}`, secret, 300, now)).toBe(false));
  it("rejects old events", () => expect(verifyStripeSignature(body, `t=${t},v1=${sig}`, secret, 300, now + 10 * 60_000)).toBe(false));
  it("rejects a missing header", () => expect(verifyStripeSignature(body, null, secret, 300, now)).toBe(false));
});

describe("what each plan comes with", () => {
  const now = new Date("2027-01-10T12:00:00Z");
  const fresh = "2027-01-08T12:00:00Z";
  it("quotes and payments are on every plan; reminders, feedback and checklists start at Pro", () => {
    const on = (fn: typeof hasPro) => (["trial", "starter", "pro", "growth", "cancelled"] as const).filter((plan) => fn({ plan, created_at: fresh }, now));
    expect(on(hasAnyPlan)).toEqual(["trial", "starter", "pro", "growth"]);
    expect(on(hasPro)).toEqual(["trial", "pro", "growth"]);
    expect(hasAnyPlan({ plan: "growth", created_at: fresh, suspended_at: fresh }, now)).toBe(false);
  });
  it("says the same on the product site's plan cards", () => {
    const cards = readFileSync("index.html", "utf8").split('<article class="plan').slice(1);
    const site = cards.map((c) => [...c.split("</article>")[0].matchAll(/<li[^>]*>(.*?)<\/li>/g)].map((m) => m[1].replace("Everything in BoshUp!", "Everything in Starter")));
    expect(site).toEqual(PLANS.map((p) => p.features));
    const words = (c: string, name: string) => new RegExp(`<p class="${name}">(.*?)</p>`).exec(c)?.[1];
    expect(cards.map((c) => [words(c, "promise"), words(c, "blurb")])).toEqual(PLANS.map((p) => [`"${p.tagline}"`, p.blurb]));
  });
});

describe("Jo in the app", () => {
  const now = new Date("2027-01-10T12:00:00Z");
  const fresh = "2027-01-08T12:00:00Z";
  it("comes with the trial, Pro and Growth, not Starter", () => {
    expect(hasOwnerJo({ plan: "trial", created_at: fresh }, now)).toBe(true);
    expect(hasOwnerJo({ plan: "pro", created_at: fresh }, now)).toBe(true);
    expect(hasOwnerJo({ plan: "growth", created_at: fresh }, now)).toBe(true);
    expect(hasOwnerJo({ plan: "starter", created_at: fresh }, now)).toBe(false);
  });
  it("stops when the trial ends, the plan is cancelled or the account is suspended", () => {
    expect(hasOwnerJo({ plan: "trial", created_at: "2026-12-01T12:00:00Z" }, now)).toBe(false);
    expect(hasOwnerJo({ plan: "cancelled", created_at: fresh }, now)).toBe(false);
    expect(hasOwnerJo({ plan: "pro", created_at: fresh, suspended_at: fresh }, now)).toBe(false);
  });
});
