import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import webpush from "web-push";
import { env } from "@/lib/env";

export type PushMessage = {
  title: string;
  body: string;
  /** The app screen to open when tapped. */
  url?: string;
  /** Same tag replaces an earlier notification instead of stacking. */
  tag?: string;
  /** Stays on screen until dealt with. */
  urgent?: boolean;
};

export function pushConfigured(): boolean {
  return Boolean(env.vapidPublicKey() && env.vapidPrivateKey());
}

let configured = false;
function configure() {
  if (configured) return;
  webpush.setVapidDetails(env.vapidSubject(), env.vapidPublicKey(), env.vapidPrivateKey());
  configured = true;
}

type Sub = { id: string; endpoint: string; p256dh: string; auth: string };

/**
 * Send a phone notification to every device the business's people turned
 * alerts on for. Devices that have gone away are forgotten. Returns how many
 * devices it reached.
 */
export async function pushToBusiness(db: SupabaseClient, businessId: string, msg: PushMessage, send: typeof webpush.sendNotification = webpush.sendNotification): Promise<number> {
  return pushTo(db, businessId, null, msg, send);
}

/** The same, but only to these people's devices (e.g. the owner, or whoever a job was passed to). */
export async function pushToUsers(db: SupabaseClient, businessId: string, userIds: string[], msg: PushMessage, send: typeof webpush.sendNotification = webpush.sendNotification): Promise<number> {
  if (!userIds.length) return 0;
  return pushTo(db, businessId, userIds, msg, send);
}

async function pushTo(db: SupabaseClient, businessId: string, userIds: string[] | null, msg: PushMessage, send: typeof webpush.sendNotification): Promise<number> {
  if (!pushConfigured()) return 0;
  let q = db.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("business_id", businessId);
  if (userIds) q = q.in("user_id", userIds);
  const { data } = await q;
  const subs = (data ?? []) as Sub[];
  if (!subs.length) return 0;
  configure();
  const payload = JSON.stringify({ title: msg.title, body: msg.body.slice(0, 400), url: msg.url ?? "/app", tag: msg.tag, urgent: msg.urgent });
  let reached = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        await send({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 12, urgency: msg.urgent ? "high" : "normal" });
        reached++;
        await db.from("push_subscriptions").update({ last_used_at: new Date().toISOString() }).eq("id", s.id);
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) await db.from("push_subscriptions").delete().eq("id", s.id);
        else console.error("Push failed", status, err);
      }
    }),
  );
  return reached;
}
