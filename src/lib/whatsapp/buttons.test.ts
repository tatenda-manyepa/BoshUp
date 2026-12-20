import { describe, expect, it } from "vitest";
import { interactivePayload, splitButtons, withButtons } from "./buttons";

describe("splitButtons", () => {
  it("takes the marker off the end", () => {
    const r = splitButtons("I can do these times:\n*Tue 15 Dec, 9am* or *Wed 16 Dec, 2pm*\n[buttons: Tue 9am | Wed 2pm | Another day]");
    expect(r.text).toBe("I can do these times:\n*Tue 15 Dec, 9am* or *Wed 16 Dec, 2pm*");
    expect(r.buttons).toEqual(["Tue 9am", "Wed 2pm", "Another day"]);
  });
  it("leaves plain replies alone", () => {
    expect(splitButtons("Thanks Sam.")).toEqual({ text: "Thanks Sam.", buttons: [] });
  });
  it("drops empties and repeats, keeps at most 10", () => {
    const many = Array.from({ length: 12 }, (_, i) => `Option ${i}`).join(" | ");
    expect(splitButtons(`Pick [Buttons: a | | a | b ]`).buttons).toEqual(["a", "b"]);
    expect(splitButtons(`Pick\n[buttons: ${many}]`).buttons).toHaveLength(10);
  });
  it("round-trips with withButtons", () => {
    const text = withButtons("Shall I book it?", ["Yes, book it", "Change time"]);
    expect(splitButtons(text)).toEqual({ text: "Shall I book it?", buttons: ["Yes, book it", "Change time"] });
    expect(withButtons("Hi", undefined)).toBe("Hi");
  });
});

describe("interactivePayload", () => {
  it("uses reply buttons for up to 3 short choices", () => {
    const p = interactivePayload("Shall I book it?", ["Yes, book it", "Change time"]);
    expect(p.type).toBe("button");
    expect(JSON.stringify(p)).toContain('"title":"Yes, book it"');
  });
  it("uses a list for more, or longer, choices", () => {
    const p = interactivePayload("When suits?", ["Tue 15 Dec 9am", "Tue 15 Dec 11am", "Wed 16 Dec 2pm", "Another day"]);
    expect(p.type).toBe("list");
    const long = interactivePayload("Which one?", ["Annual boiler service and safety check", "Repair"]);
    expect(long.type).toBe("list");
    const row = (long as { action: { sections: { rows: { title: string; description?: string }[] }[] } }).action.sections[0].rows[0];
    expect(row.title.length).toBeLessThanOrEqual(24);
    expect(row.description).toBeDefined();
  });
});

describe("history keeps the buttons the assistant offered", () => {
  it("adds the marker back to the assistant's turn", async () => {
    const { toClaudeMessages } = await import("@/lib/agent/history");
    const turns = toClaudeMessages([
      { direction: "in", author: "customer", body: "Can I book?" },
      { direction: "out", author: "agent", body: "", meta: { kind: "welcome_card" } },
      { direction: "out", author: "agent", body: "Shall I book Tue 9am?", meta: { buttons: ["Yes, book it", "Change it"] } },
      { direction: "in", author: "customer", body: "Yes, book it" },
    ]);
    expect(turns?.[1]).toEqual({ role: "assistant", content: "Shall I book Tue 9am?\n[buttons: Yes, book it | Change it]" });
  });
});
