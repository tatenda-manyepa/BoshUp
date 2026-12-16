import { describe, expect, it } from "vitest";
import { TEMPLATES } from "./templates";
import { automationsFor, TEMPLATES_WITH_DEFAULTS, tradeDefaults } from "./trade-defaults";

describe("trade defaults", () => {
  it("has words ready for every starter template", () => {
    for (const t of TEMPLATES) expect(TEMPLATES_WITH_DEFAULTS).toContain(t.id);
  });

  it("switches everything on, with the trade's words, for a new business", () => {
    const a = automationsFor({ business_type: "plumber" });
    expect([a.reminders.on, a.checklist.on, a.feedback.on, a.aftercare.on]).toEqual([true, true, true, true]);
    expect(a.checklist.items).toEqual(tradeDefaults("plumber").checklist);
    expect(a.feedback.questions[0]).toMatch(/1 to 5/);
  });

  it("keeps the owner's own edits, including an emptied note", () => {
    const a = automationsFor({ business_type: "plumber", reminder_note: "", job_checklist: ["Van keys"], aftercare_enabled: false });
    expect(a.reminders.note).toBe("");
    expect(a.checklist.items).toEqual(["Van keys"]);
    expect(a.aftercare.on).toBe(false);
  });

  it("falls back for unknown templates", () => {
    expect(tradeDefaults("spaceship")).toEqual(tradeDefaults("other"));
  });
});
