import { describe, expect, it } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { FakeDb } from "@/test/fake-db";
import type { Business } from "@/lib/types";
import { computeFigures, suggestions } from "./insights";

const { writeNote } = await import("./run");

const business = { id: "b1", name: "Dave's Plumbing", business_type: "plumber", trade: "Plumber", owner_name: "Dave" } as Business;
const figures = computeFigures({
  bookings: [{ id: "j1", starts_at: new Date(Date.now() - 5 * 86_400_000).toISOString(), status: "completed", source: "whatsapp", customer_id: "c1", services: { name: "Boiler service", duration_minutes: 60, price_from_pence: 8000 } }],
  chatsLast30: 0, feedback: [], hours: [], timeOff: [], bufferMinutes: 15, timezone: "Europe/London", hasReviewLink: true, unpricedServices: [],
});
const insights = { figures, suggestions: suggestions(figures, { hasReviewLink: true, unpricedServices: [] }) };

function scripted(replies: string[]) {
  const calls: Anthropic.MessageCreateParamsNonStreaming[] = [];
  const create = async (p: Anthropic.MessageCreateParamsNonStreaming) => {
    calls.push(structuredClone(p));
    return { content: [{ type: "text", text: replies[calls.length - 1] }], stop_reason: "end_turn" } as unknown as Anthropic.Message;
  };
  return { create, calls };
}

describe("advisor notes", () => {
  it("keeps a note that only uses the figures, and stores it with them", async () => {
    const fake = new FakeDb();
    const c = scripted(["Your finished jobs in the last 30 days are worth £80. A steady start, Dave."]);
    const note = await writeNote(fake as unknown as SupabaseClient, business, "penny", insights, c.create);
    expect(note).toMatchObject({ advisor: "penny", by_ai: true });
    expect(fake.table("advisor_notes")[0]).toMatchObject({ by_ai: true, check_note: null });
    expect(String(c.calls[0].system)).toContain("Never advise on investments");
  });

  it("sends a made-up number back once, then falls back to the plain note", async () => {
    const fake = new FakeDb();
    const c = scripted(["You'll make £2,400 next month.", "Expect £2,400 soon."]);
    const note = await writeNote(fake as unknown as SupabaseClient, business, "penny", insights, c.create);
    expect(c.calls).toHaveLength(2);
    expect(note.by_ai).toBe(false);
    expect(note.body).toContain("£80");
    expect(fake.table("advisor_notes")[0].check_note).toContain("£2400");
  });

  it("sends an essay back: the card only has room for what a person would say", async () => {
    const fake = new FakeDb();
    const c = scripted(["Steady going. ".repeat(20), "A steady start. Worth filling next week."]);
    const note = await writeNote(fake as unknown as SupabaseClient, business, "gaffer", insights, c.create);
    expect(note).toMatchObject({ by_ai: true, body: "A steady start. Worth filling next week." });
  });

  it("never shows investment or loan advice", async () => {
    const fake = new FakeDb();
    const c = scripted(["Put your £80 into an ISA.", "Your jobs are worth £80 this month. Nice work."]);
    const note = await writeNote(fake as unknown as SupabaseClient, business, "penny", insights, c.create);
    expect(note).toMatchObject({ by_ai: true, body: "Your jobs are worth £80 this month. Nice work." });
  });
});
