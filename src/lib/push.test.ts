import { describe, expect, it, vi } from "vitest";
import webpush from "web-push";
import type { SupabaseClient } from "@supabase/supabase-js";
import { FakeDb } from "@/test/fake-db";
import { pushToBusiness } from "./push";

describe("app alerts (phone notifications)", () => {
  it("does nothing until the keys are set", async () => {
    const fake = new FakeDb();
    fake.table("push_subscriptions").push({ id: "p1", business_id: "b1", endpoint: "https://push.example/1", p256dh: "x", auth: "y" });
    const send = vi.fn();
    expect(await pushToBusiness(fake as unknown as SupabaseClient, "b1", { title: "T", body: "B" }, send)).toBe(0);
    expect(send).not.toHaveBeenCalled();
  });

  it("sends to every device and forgets ones that have gone", async () => {
    const keys = webpush.generateVAPIDKeys();
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", keys.publicKey);
    vi.stubEnv("VAPID_PRIVATE_KEY", keys.privateKey);
    const fake = new FakeDb();
    fake.table("push_subscriptions").push(
      { id: "p1", business_id: "b1", endpoint: "https://push.example/live", p256dh: "x", auth: "y" },
      { id: "p2", business_id: "b1", endpoint: "https://push.example/gone", p256dh: "x", auth: "y" },
      { id: "p3", business_id: "other", endpoint: "https://push.example/other", p256dh: "x", auth: "y" },
    );
    const sent: { endpoint: string; payload: string }[] = [];
    const send = (async (sub: { endpoint: string }, payload: string) => {
      if (sub.endpoint.endsWith("gone")) throw Object.assign(new Error("Gone"), { statusCode: 410 });
      sent.push({ endpoint: sub.endpoint, payload });
      return { statusCode: 201, body: "", headers: {} };
    }) as unknown as typeof webpush.sendNotification;
    const reached = await pushToBusiness(fake as unknown as SupabaseClient, "b1", { title: "New booking request", body: "Boiler service", url: "/app#needs-you", urgent: true }, send);
    expect(reached).toBe(1);
    expect(JSON.parse(sent[0].payload)).toMatchObject({ title: "New booking request", url: "/app#needs-you", urgent: true });
    expect(fake.table("push_subscriptions").map((s) => s.id)).toEqual(["p1", "p3"]);
    vi.unstubAllEnvs();
  });
});
