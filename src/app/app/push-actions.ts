"use server";
import { z } from "zod";
import { requireBusiness } from "@/lib/auth";
import { pushToUsers } from "@/lib/push";
import { createAdminClient } from "@/lib/supabase/admin";

const Subscription = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(8).max(100) }),
  device: z.string().max(120).optional(),
});

/** Remember this phone (or computer) for alerts. */
export async function savePushSubscription(input: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  const { userId, business } = await requireBusiness();
  const parsed = Subscription.safeParse(input);
  if (!parsed.success) return { ok: false, error: "This browser sent something we didn't expect. Try again." };
  const s = parsed.data;
  const { error } = await createAdminClient()
    .from("push_subscriptions")
    .upsert(
      { business_id: business.id, user_id: userId, endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth, device: s.device ?? null },
      { onConflict: "endpoint" },
    );
  if (error) return { ok: false, error: "Couldn't save alerts for this phone. Try again." };
  return { ok: true };
}

export async function removePushSubscription(endpoint: string): Promise<void> {
  const { userId } = await requireBusiness();
  await createAdminClient().from("push_subscriptions").delete().eq("endpoint", endpoint).eq("user_id", userId);
}

export async function sendTestAlert(): Promise<{ ok: true; reached: number } | { ok: false; error: string }> {
  const { business, userId } = await requireBusiness();
  const reached = await pushToUsers(createAdminClient(), business.id, [userId], {
    title: "Alerts are on",
    body: `This is how ${business.agent_name || "Jo"} will tell you about new bookings and anything that needs you.`,
    url: "/app",
    tag: "test",
  });
  return reached ? { ok: true, reached } : { ok: false, error: "That didn't reach any device. Turn alerts off and on again." };
}
