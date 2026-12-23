import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "@/test/fake-db";

/** Saving Settings > Automations: Starter doesn't see the Pro parts, so saving must leave them alone. */

let fake: FakeDb;
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/auth", () => ({ requireOwner: async () => ({ supabase: fake, business: fake.table("businesses")[0] }) }));

const { saveAutomations, resetAutomationWords } = await import("@/app/app/settings/actions");

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};
const pro = { checklist_enabled: true, feedback_enabled: true, aftercare_enabled: true, job_checklist: ["Pipe cutter"], feedback_questions: ["How was it?"], aftercare_message: "Keep it dry.", google_review_url: "https://g.page/r/x/review" };

beforeEach(() => {
  fake = new FakeDb();
  fake.table("businesses").push({ id: "biz", plan: "starter", subscription_status: "active", created_at: "2026-12-01T00:00:00Z", reminders_enabled: true, reminder_note: "Old", ...pro });
});

describe("saving automations", () => {
  it("on Starter changes only the reminder and keeps everything set up for Pro", async () => {
    expect(await saveAutomations(null, form({ reminder_note: "New" }))).toMatchObject({ ok: true });
    expect(fake.table("businesses")[0]).toMatchObject({ reminders_enabled: false, reminder_note: "New", ...pro });
    await resetAutomationWords();
    expect(fake.table("businesses")[0]).toMatchObject({ reminder_note: null, ...pro });
  });
  it("on Pro saves the lot", async () => {
    fake.table("businesses")[0].plan = "pro";
    expect(await saveAutomations(null, form({ reminders_enabled: "on", feedback_enabled: "on", feedback_questions: "Happy?", job_checklist: "Van keys" }))).toMatchObject({ ok: true });
    expect(fake.table("businesses")[0]).toMatchObject({ checklist_enabled: false, feedback_enabled: true, feedback_questions: ["Happy?"], job_checklist: ["Van keys"], google_review_url: null });
  });
});
