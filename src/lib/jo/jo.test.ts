import { describe, expect, it } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { FakeDb } from "@/test/fake-db";
import { buildJoPrompt, featureTips } from "./prompt";
import { runJo } from "./run";

const BIZ = "b0000000-0000-0000-0000-000000000001";
const SERVICE = "s0000000-0000-0000-0000-000000000001";
const NOW = new Date("2027-01-11T08:00:00Z"); // Monday 8am

function seed() {
  const fake = new FakeDb();
  fake.table("businesses").push({
    id: BIZ, name: "Dave's Plumbing", business_type: "plumber", trade: "Plumber", work_mode: "mobile", owner_name: "Dave",
    timezone: "Europe/London", home_postcode: "M1 1AE", home_lat: 53.48, home_lng: -2.24, travel_radius_miles: 10,
    booking_mode: "approve", agent_enabled: true, agent_name: "Jo", faqs: null, plan: "pro", created_at: "2027-01-01T00:00:00Z",
    job_checklist: ["Check you have the parts for the job"],
  });
  fake.table("services").push({ id: SERVICE, business_id: BIZ, name: "Boiler service", duration_minutes: 60, price_from_pence: 8000, price_to_pence: null, price_note: null, deposit_pence: 0, questions: ["Boiler make"], active: true, sort: 0 });
  fake.table("customers").push({ id: "c1", business_id: BIZ, name: "Sam" });
  fake.table("bookings").push({
    id: "bk1", business_id: BIZ, customer_id: "c1", service_id: SERVICE, status: "confirmed", source: "whatsapp",
    starts_at: "2027-01-11T10:00:00Z", ends_at: "2027-01-11T11:00:00Z", postcode: "M14 5RT", address: "1 Test Road", job_details: "Worcester Bosch combi",
  });
  return fake;
}

describe("Jo in the app", () => {
  it("knows the business, sticks to its job and won't invent shops", () => {
    const fake = seed();
    const prompt = buildJoPrompt(
      { business: fake.table("businesses")[0] as never, services: fake.table("services") as never, hours: [] },
      { whatsappConnected: false, planLabel: "Pro" },
    );
    expect(prompt).toContain("You are Jo, Dave's assistant inside the BoshUp! app");
    expect(prompt).toContain("Boiler service: 60 min");
    expect(prompt).toContain("Check you have the parts for the job");
    expect(prompt).toContain("only help with their jobs, their business and BoshUp!");
    expect(prompt).toContain("Never invent shops");
    expect(prompt).toContain("WhatsApp not connected yet");
  });

  it("on Starter keeps to the diary: no checklist, and no tips for Pro features", () => {
    const ctx = { business: { ...seed().table("businesses")[0], plan: "starter" } as never, services: [], hours: [] };
    const facts = { whatsappConnected: true, planLabel: "Starter", channel: "whatsapp", scope: "diary" } as const;
    const prompt = buildJoPrompt(ctx, { ...facts, tips: featureTips(ctx, facts) });
    expect(prompt).not.toContain("Check you have the parts for the job");
    expect(prompt).not.toContain("# Getting ready for a job");
    expect(prompt).not.toContain("Add their Google review link");
    expect(prompt).toContain("comes with the Pro plan");
    expect(featureTips(ctx, { whatsappConnected: true }).join()).toContain("Google review link");
  });

  it("looks up today's jobs to prep the owner", async () => {
    const fake = seed();
    const calls: Anthropic.MessageCreateParamsNonStreaming[] = [];
    let jobs: Record<string, unknown> = {};
    const steps = [
      (): Anthropic.ContentBlock[] => [{ type: "tool_use", id: "t1", name: "get_jobs", input: { range: "today" } } as Anthropic.ContentBlock],
      (msgs: Anthropic.MessageParam[]): Anthropic.ContentBlock[] => {
        const block = (msgs.at(-1)!.content as Anthropic.ToolResultBlockParam[])[0];
        jobs = JSON.parse(String(block.content));
        return [{ type: "text", text: "You've got Sam's boiler service at 10am. Got a flue analyser?", citations: null } as Anthropic.ContentBlock];
      },
    ];
    let i = 0;
    const create = async (params: Anthropic.MessageCreateParamsNonStreaming) => {
      calls.push(structuredClone(params));
      const content = steps[i++](params.messages);
      return { content, stop_reason: content.some((c) => c.type === "tool_use") ? "tool_use" : "end_turn" } as unknown as Anthropic.Message;
    };
    const reply = await runJo(fake as unknown as SupabaseClient, {
      businessId: BIZ,
      history: [{ role: "assistant", body: "old greeting" }, { role: "user", body: "Prep me for today" }],
      facts: { whatsappConnected: true, planLabel: "Pro" },
      now: NOW,
      createMessage: create,
    });
    expect(reply).toContain("flue analyser");
    expect(calls[0].messages[0]).toMatchObject({ role: "user", content: "Prep me for today" });
    expect(jobs).toMatchObject({ ok: true, range: "today", jobs: [{ service: "Boiler service", customer: "Sam", postcode: "M14 5RT", job_details: "Worcester Bosch combi" }] });
  });
});
