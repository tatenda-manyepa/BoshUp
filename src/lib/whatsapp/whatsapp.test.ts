import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { toClaudeMessages } from "@/lib/agent/history";
import { messageText } from "./inbound";
import { verifySignature } from "./signature";

describe("verifySignature", () => {
  const secret = "app-secret";
  const body = '{"object":"whatsapp_business_account"}';
  const good = `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;

  it("accepts Meta's signature", () => expect(verifySignature(body, good, secret)).toBe(true));
  it("rejects a tampered body", () => expect(verifySignature(body + " ", good, secret)).toBe(false));
  it("rejects a missing header", () => expect(verifySignature(body, null, secret)).toBe(false));
  it("rejects the wrong secret", () => expect(verifySignature(body, good, "other")).toBe(false));
});

describe("messageText", () => {
  it("reads text, buttons and photos", () => {
    expect(messageText({ id: "1", from: "44", type: "text", text: { body: "Hi" } })).toBe("Hi");
    expect(messageText({ id: "1", from: "44", type: "interactive", interactive: { button_reply: { title: "Yes" } } })).toBe("Yes");
    expect(messageText({ id: "1", from: "44", type: "image", image: { caption: "the leak" } })).toBe("[Sent a photo with the caption: the leak]");
    expect(messageText({ id: "1", from: "44", type: "reaction" })).toBe("");
  });
});

describe("toClaudeMessages", () => {
  it("merges turns, labels the owner and starts with the customer", () => {
    const out = toClaudeMessages([
      { direction: "out", author: "agent", body: "Earlier template" },
      { direction: "in", author: "customer", body: "Hi" },
      { direction: "in", author: "customer", body: "Boiler service?" },
      { direction: "out", author: "agent", body: "Sure, postcode?" },
      { direction: "out", author: "owner", body: "Dave here, I can do Friday" },
      { direction: "out", author: "system", body: "Not delivered" },
      { direction: "in", author: "customer", body: "Friday works" },
    ]);
    expect(out).toEqual([
      { role: "user", content: "Hi\nBoiler service?" },
      { role: "assistant", content: "Sure, postcode?\n(Message sent personally by the owner) Dave here, I can do Friday" },
      { role: "user", content: "Friday works" },
    ]);
  });

  it("returns null when there's nothing to answer", () => {
    expect(toClaudeMessages([{ direction: "in", author: "customer", body: "Hi" }, { direction: "out", author: "agent", body: "Hello!" }])).toBeNull();
  });
});
