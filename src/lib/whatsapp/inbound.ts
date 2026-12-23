import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { deliver, recordInbound, recordOutbound, respond } from "@/lib/conversations";
import { optKeyword } from "@/lib/job-message-rules";
import { handleOwnerMessage, isOwnerSender } from "@/lib/owner-whatsapp";
import { opsAlert } from "@/lib/ops-alert";
import { alertOwner } from "@/lib/owner-alert";
import { sendSms } from "@/lib/sms";
import { draftForChat } from "@/lib/quotes/prepare";
import type { Business, Conversation } from "@/lib/types";
import { MEDIA_BUCKET, mediaPath, type MediaKind, type StoredMedia } from "@/lib/media";
import { downloadMedia, markRead, sendImage, waIdToE164 } from "./api";
import { cardUrl } from "./branding";
import { NEEDS_PAYMENT_METHOD } from "./health";
import { canAnswerCustomers } from "@/lib/plans";

/** The parts of Meta's webhook payload we use. */
type WebhookPayload = {
  object?: string;
  entry?: {
    changes?: {
      field?: string;
      value?: {
        metadata?: { phone_number_id?: string; display_phone_number?: string };
        contacts?: { wa_id?: string; profile?: { name?: string } }[];
        messages?: WaMessage[];
        statuses?: WaStatus[];
      };
    }[];
  }[];
};

type WaMessage = {
  id: string;
  from: string;
  timestamp?: string;
  type: string;
  text?: { body?: string };
  button?: { text?: string };
  interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
  location?: { latitude?: number; longitude?: number; name?: string; address?: string };
  image?: WaMedia;
  audio?: WaMedia & { voice?: boolean };
  video?: WaMedia;
  document?: WaMedia & { filename?: string };
};

type WaMedia = { id?: string; mime_type?: string; caption?: string };

/** Readable text for any message type. Photos etc. are noted so BoshUp! can respond sensibly. */
export function messageText(m: WaMessage): string {
  switch (m.type) {
    case "text":
      return m.text?.body ?? "";
    case "button":
      return m.button?.text ?? "";
    case "interactive":
      return m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? "";
    case "location":
      return `[Shared a location${m.location?.address ? `: ${m.location.address}` : ""}]`;
    case "image":
      return `[Sent a photo${m.image?.caption ? ` with the caption: ${m.image.caption}` : ""}]`;
    case "audio":
      return "[Sent a voice note. It's saved for the owner to listen to, but I can't listen to it myself]";
    case "video":
      return `[Sent a video, saved for the owner${m.video?.caption ? `, with the caption: ${m.video.caption}` : ""}]`;
    case "document":
      return `[Sent a document${m.document?.filename ? ` (${m.document.filename})` : ""}, saved for the owner${m.document?.caption ? `, with the caption: ${m.document.caption}` : ""}]`;
    case "sticker":
    case "reaction":
      return "";
    default:
      return `[Sent a ${m.type} message]`;
  }
}

/** The photo, voice note, video or document attached to a message, if any. */
export function mediaOf(m: WaMessage): { kind: MediaKind; id: string; mime?: string; filename?: string; voice?: boolean } | null {
  const kinds: MediaKind[] = ["image", "audio", "video", "document"];
  if (!kinds.includes(m.type as MediaKind)) return null;
  const kind = m.type as MediaKind;
  const media = m[kind] as (WaMedia & { filename?: string; voice?: boolean }) | undefined;
  if (!media?.id) return null;
  return { kind, id: media.id, mime: media.mime_type, filename: media.filename, voice: media.voice };
}

/**
 * Save a customer's photo, voice note, video or document to storage and note
 * it on the message. A failure is logged and the chat carries on.
 */
async function saveMedia(
  db: SupabaseClient,
  token: string,
  ids: { businessId: string; conversationId: string; messageId: string; waMessageId: string },
  media: NonNullable<ReturnType<typeof mediaOf>>,
) {
  try {
    const file = await downloadMedia(media.id, token);
    const mime = media.mime ?? file.mimeType;
    const path = mediaPath(ids.businessId, ids.conversationId, ids.waMessageId, mime, media.filename);
    const { error } = await db.storage.from(MEDIA_BUCKET).upload(path, file.bytes, { contentType: mime.split(";")[0], upsert: true });
    if (error) throw new Error(error.message);
    const stored: StoredMedia = { kind: media.kind, path, mime: mime.split(";")[0], size: file.bytes.byteLength, filename: media.filename, voice: media.voice };
    const { data: row } = await db.from("messages").select("meta").eq("id", ids.messageId).maybeSingle();
    await db.from("messages").update({ meta: { ...(row?.meta ?? {}), media: stored } }).eq("id", ids.messageId);
  } catch (err) {
    console.error("Saving WhatsApp media failed", ids.waMessageId, err);
    const { data: row } = await db.from("messages").select("meta").eq("id", ids.messageId).maybeSingle();
    await db.from("messages").update({ meta: { ...(row?.meta ?? {}), media_error: String(err instanceof Error ? err.message : err).slice(0, 200) } }).eq("id", ids.messageId);
  }
}

/** More messages than this from one chat in a day isn't a booking: it's a loop, or someone playing. The owner takes over. */
const MAX_MESSAGES_A_DAY = 60;

/**
 * Handle one verified webhook delivery. Safe to call more than once for the
 * same payload. With retry, a message that was saved but never answered (the
 * first run was cut off) is answered now.
 */
export async function processWebhook(db: SupabaseClient, payload: WebhookPayload, opts: { retry?: boolean } = {}) {
  let failure: unknown = null;
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      const phoneNumberId = value?.metadata?.phone_number_id;
      if (!phoneNumberId || !(value?.messages?.length || value?.statuses?.length)) continue;

      const { data: account, error: accountError } = await db
        .from("whatsapp_accounts")
        .select("business_id, phone_number_id")
        .eq("phone_number_id", phoneNumberId)
        .maybeSingle();
      if (accountError) throw new Error(`Loading the WhatsApp account failed: ${(accountError as { message: string }).message}`);
      if (!account) {
        console.warn(`WhatsApp message for unknown number ${phoneNumberId}`);
        continue;
      }
      const { data: business } = await db.from("businesses").select("*").eq("id", account.business_id).maybeSingle<Business>();

      for (const s of value.statuses ?? []) {
        if (s.status === "failed") await recordFailedDelivery(db, business, s).catch((err) => console.error("Failed delivery not recorded", s.id, err));
      }
      if (!value.messages?.length) continue;

      const { data: secret } = await db
        .from("whatsapp_secrets")
        .select("access_token")
        .eq("business_id", account.business_id)
        .maybeSingle();
      for (const m of value.messages) {
        // One bad message must not stop the others in the same delivery.
        try {
          const profileName = value.contacts?.find((c) => c.wa_id === m.from)?.profile?.name ?? null;
          await handleMessage(db, { businessId: account.business_id, business, phoneNumberId, token: secret?.access_token ?? null, profileName, retry: Boolean(opts.retry) }, m);
        } catch (err) {
          console.error("WhatsApp message failed", m.id, err);
          failure ??= err;
        }
      }
    }
  }
  if (failure) throw failure;
}

type Inbound = { businessId: string; business: Business | null; phoneNumberId: string; token: string | null; profileName: string | null; retry: boolean };

async function handleMessage(db: SupabaseClient, ctx: Inbound, m: WaMessage) {
  const { business, phoneNumberId, token } = ctx;
  // The owner texting their own business number: Jo answers them as their assistant.
  if (business?.owner_whatsapp_chat && token && isOwnerSender(business, m.from)) {
    const media = mediaOf(m);
    await markRead(phoneNumberId, token, m.id);
    await handleOwnerMessage(db, {
      business,
      phoneNumberId,
      token,
      waId: m.from,
      waMessageId: m.id,
      text: media ? (m[media.kind] as WaMedia | undefined)?.caption ?? "" : messageText(m),
      isMedia: Boolean(media),
    });
    return;
  }
  const body = messageText(m);
  if (!body) return;
  const opt = m.type === "text" ? optKeyword(body) : null;
  const stored = await recordInbound(db, {
    businessId: ctx.businessId,
    channel: "whatsapp",
    externalId: m.from,
    phone: waIdToE164(m.from),
    profileName: ctx.profileName,
    body,
    waMessageId: m.id,
    meta: { type: m.type },
  });
  if (!stored) {
    // Already saved. Usually Meta sending it twice; on a retry, answer it if nobody has.
    if (!ctx.retry || opt) return;
    const { data: saved } = await db.from("messages").select("conversation_id").eq("wa_message_id", m.id).maybeSingle<{ conversation_id: string }>();
    if (!saved) return;
    const { data: conversation } = await db.from("conversations").select("*").eq("id", saved.conversation_id).maybeSingle<Conversation>();
    if (conversation) await answer(db, business, conversation, null);
    return;
  }
  if (token) await markRead(phoneNumberId, token, m.id);
  const media = mediaOf(m);
  if (media && token) {
    await saveMedia(db, token, { businessId: ctx.businessId, conversationId: stored.conversation.id, messageId: stored.messageId, waMessageId: m.id }, media);
  }
  // STOP / START: no more reminders or follow-ups, or back on.
  if (opt) {
    await db.from("customers").update({ opted_out_at: opt === "stop" ? new Date().toISOString() : null }).eq("id", stored.customer.id);
    const name = business?.name ?? "us";
    await deliver(
      db,
      stored.conversation,
      "agent",
      opt === "stop"
        ? `Done. You won't get reminders or follow-up messages from ${name}. You can still message here any time to book. Reply START to turn them back on.`
        : `You're back on. You'll get reminders and follow-ups from ${name} again. Reply STOP any time to stop them.`,
    );
    return;
  }
  if (business && token) await sendWelcomeCard(db, business, phoneNumberId, token, stored.conversation, m.from);
  await answer(db, business, stored.conversation, stored.customer.name);
}

const answering = (business: Business | null, conversation: { agent_paused?: boolean }): business is Business =>
  Boolean(business && business.agent_enabled && !conversation.agent_paused && canAnswerCustomers(business));

/** Reply to the customer. If that fails for any reason, they're told the owner will reply, and the owner is told to. */
async function answer(db: SupabaseClient, business: Business | null, conversation: Conversation, customerName: string | null) {
  if (answering(business, conversation) && (await tooManyMessages(db, conversation.id))) {
    await db.from("conversations").update({ agent_paused: true }).eq("id", conversation.id);
    await passToOwner(db, business, conversation, customerName, "busy_chat", `This chat has had more than ${MAX_MESSAGES_A_DAY} messages today, so ${business.agent_name || "Jo"} has stopped replying. Have a look and reply yourself if it's a real customer.`);
    return;
  }
  try {
    await respond(db, conversation.id);
    // A quote asked for in this chat is drafted for the owner once the customer has their reply.
    await draftForChat(db, conversation.id);
  } catch (err) {
    console.error("Assistant couldn't answer", conversation.id, err);
    if (answering(business, conversation)) {
      await passToOwner(db, business, conversation, customerName, "no_reply", `${business.agent_name || "Jo"} couldn't answer this chat because of a technical problem. Please reply to the customer.`);
    }
    await opsAlert("assistant", "the assistant couldn't answer a customer", err);
  }
}

async function tooManyMessages(db: SupabaseClient, conversationId: string): Promise<boolean> {
  const { data } = await db
    .from("messages")
    .select("id")
    .eq("conversation_id", conversationId)
    .eq("direction", "in")
    .gte("created_at", new Date(Date.now() - 86_400_000).toISOString())
    .limit(MAX_MESSAGES_A_DAY + 1);
  return (data?.length ?? 0) > MAX_MESSAGES_A_DAY;
}

/** Tell the customer (once) that a person will reply, put the chat under "Needs you", and alert the owner. */
async function passToOwner(db: SupabaseClient, business: Business, conversation: Conversation, customerName: string | null, reason: "no_reply" | "busy_chat", summary: string) {
  const { data: open } = await db.from("handovers").select("id").eq("conversation_id", conversation.id).is("resolved_at", null).eq("reason", reason).gte("created_at", new Date(Date.now() - 2 * 3_600_000).toISOString()).limit(1).maybeSingle();
  if (open) return; // told in the last two hours: the owner knows, and so does the customer
  await db.from("handovers").insert({ business_id: business.id, conversation_id: conversation.id, reason, summary, urgent: false });
  await db.from("conversations").update({ status: "needs_owner" }).eq("id", conversation.id);
  await deliver(db, conversation, "agent", `Thanks for your message. I can't answer that just now, so I've passed it to ${business.owner_name || "the owner"}, who'll reply to you personally.`);
  await alertOwner(db, business, {
    title: `${customerName || "A customer"} needs a reply from you`,
    body: summary,
    url: `/app/inbox/${conversation.id}`,
    tag: `handover-${conversation.id}`,
  }).catch((err) => console.error("Owner alert failed", err));
}

type WaStatus = { id?: string; status?: string; errors?: { code?: number; title?: string; message?: string; error_data?: { details?: string } }[] };

/** Meta accepted a message but then couldn't deliver it: show that in the chat and tell the owner. */
async function recordFailedDelivery(db: SupabaseClient, business: Business | null, s: WaStatus) {
  if (!s.id || !business) return;
  const { data: m } = await db
    .from("messages")
    .select("id, conversation_id, business_id, meta")
    .eq("wa_message_id", s.id)
    .eq("business_id", business.id)
    .maybeSingle<{ id: string; conversation_id: string; business_id: string; meta: Record<string, unknown> | null }>();
  if (!m || m.meta?.failed) return; // not one we keep, or already recorded
  const e = s.errors?.[0];
  const why = e?.error_data?.details || e?.message || e?.title || "WhatsApp couldn't deliver it";
  await db.from("messages").update({ meta: { ...(m.meta ?? {}), failed: why.slice(0, 300) } }).eq("id", m.id);
  // Someone who rang may not have WhatsApp: text them instead.
  const instead = m.meta?.sms_instead as { to?: string; text?: string } | undefined;
  if (instead?.to && instead.text && (await sendSms(instead.to, instead.text))) {
    await recordOutbound(db, { id: m.conversation_id, business_id: m.business_id }, "system", "WhatsApp couldn't reach them, so this went by text message instead.");
    if (typeof m.meta?.call_id === "string") await db.from("voice_calls").update({ followup: "sms" }).eq("id", m.meta.call_id);
    return;
  }
  await recordOutbound(db, { id: m.conversation_id, business_id: m.business_id }, "system", `Not delivered: ${why.slice(0, 300)}`);
  if (m.meta?.kind === "reminder" && typeof m.meta.booking_id === "string") {
    await db.from("bookings").update({ reminder_status: "failed" }).eq("id", m.meta.booking_id).eq("business_id", business.id);
  }
  const billing = e?.code === NEEDS_PAYMENT_METHOD;
  await alertOwner(
    db,
    business,
    billing
      ? { title: "WhatsApp needs a payment method", body: "Meta won't send your reminders until you add a card to your WhatsApp account, in WhatsApp Manager under Payment settings.", url: "/app/settings/whatsapp", tag: "whatsapp-billing", urgent: true }
      : { title: "A message didn't get through", body: "WhatsApp couldn't deliver a message to a customer. Tap to see it, and call them if it matters.", url: `/app/inbox/${m.conversation_id}`, tag: `undelivered-${m.conversation_id}` },
  ).catch((err) => console.error("Undelivered alert failed", err));
}

/**
 * Runs on the 15-minute job: WhatsApp deliveries that were saved but never
 * finished (the server was cut off, or the database blinked) get one more go.
 */
export async function recoverMissedMessages(db: SupabaseClient, now = new Date()): Promise<{ recovered: number; failed: number }> {
  const run = { recovered: 0, failed: 0 };
  const { data, error } = await db
    .from("webhook_events")
    .select("id, payload")
    .eq("provider", "whatsapp")
    .is("processed_at", null)
    .gte("received_at", new Date(now.getTime() - 2 * 3_600_000).toISOString())
    .lte("received_at", new Date(now.getTime() - 4 * 60_000).toISOString())
    .order("received_at")
    .limit(10);
  if (error) throw new Error(`Loading missed messages failed: ${(error as { message: string }).message}`);
  for (const e of (data ?? []) as { id: number; payload: WebhookPayload }[]) {
    // Marked first, so each one is only ever retried once.
    await db.from("webhook_events").update({ processed_at: now.toISOString() }).eq("id", e.id);
    try {
      await processWebhook(db, e.payload, { retry: true });
      run.recovered++;
    } catch (err) {
      run.failed++;
      console.error("Retrying a WhatsApp delivery failed", e.id, err);
      await db.from("webhook_events").update({ error: `Retry failed: ${String(err)}`.slice(0, 1000) }).eq("id", e.id);
      await opsAlert("webhook-retry", "a customer's WhatsApp message was lost", err);
    }
  }
  return run;
}

/**
 * A customer's very first message gets the business's welcome card (logo,
 * name, trade) just before the assistant's first reply. Never blocks the reply.
 */
async function sendWelcomeCard(
  db: SupabaseClient,
  business: Business,
  phoneNumberId: string,
  token: string,
  conversation: { id: string; business_id: string; agent_paused?: boolean },
  waId: string,
) {
  try {
    if (business.wa_welcome_card === false || !business.agent_enabled || conversation.agent_paused || !canAnswerCustomers(business)) return;
    const { count } = await db.from("messages").select("id", { count: "exact", head: true }).eq("conversation_id", conversation.id);
    if (count !== 1) return; // not their first message
    const link = cardUrl(business);
    const waMessageId = await sendImage(phoneNumberId, token, waId, link);
    await recordOutbound(db, conversation, "agent", "", { waMessageId, meta: { kind: "welcome_card", card: link } });
  } catch (err) {
    console.warn("Welcome card not sent", business.id, err);
  }
}
