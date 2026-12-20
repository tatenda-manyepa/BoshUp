import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { deliver, recordInbound, recordOutbound, respond } from "@/lib/conversations";
import { optKeyword } from "@/lib/job-message-rules";
import { handleOwnerMessage, isOwnerSender } from "@/lib/owner-whatsapp";
import type { Business } from "@/lib/types";
import { MEDIA_BUCKET, mediaPath, type MediaKind, type StoredMedia } from "@/lib/media";
import { downloadMedia, markRead, sendImage, waIdToE164 } from "./api";
import { cardUrl } from "./branding";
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
        statuses?: unknown[];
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

/** Handle one verified webhook delivery. Safe to call more than once for the same payload. */
export async function processWebhook(db: SupabaseClient, payload: WebhookPayload) {
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      const phoneNumberId = value?.metadata?.phone_number_id;
      if (!value?.messages?.length || !phoneNumberId) continue;

      const { data: account } = await db
        .from("whatsapp_accounts")
        .select("business_id, phone_number_id")
        .eq("phone_number_id", phoneNumberId)
        .maybeSingle();
      if (!account) {
        console.warn(`WhatsApp message for unknown number ${phoneNumberId}`);
        continue;
      }
      const { data: secret } = await db
        .from("whatsapp_secrets")
        .select("access_token")
        .eq("business_id", account.business_id)
        .maybeSingle();
      const { data: business } = await db.from("businesses").select("*").eq("id", account.business_id).maybeSingle<Business>();

      for (const m of value.messages) {
        // The owner texting their own business number: Jo answers them as their assistant.
        if (business?.owner_whatsapp_chat && secret && isOwnerSender(business, m.from)) {
          const media = mediaOf(m);
          await markRead(phoneNumberId, secret.access_token, m.id);
          await handleOwnerMessage(db, {
            business,
            phoneNumberId,
            token: secret.access_token,
            waId: m.from,
            waMessageId: m.id,
            text: media ? (m[media.kind] as WaMedia | undefined)?.caption ?? "" : messageText(m),
            isMedia: Boolean(media),
          });
          continue;
        }
        const body = messageText(m);
        if (!body) continue;
        const profileName = value.contacts?.find((c) => c.wa_id === m.from)?.profile?.name ?? null;
        const stored = await recordInbound(db, {
          businessId: account.business_id,
          channel: "whatsapp",
          externalId: m.from,
          phone: waIdToE164(m.from),
          profileName,
          body,
          waMessageId: m.id,
          meta: { type: m.type },
        });
        if (!stored) continue; // already handled
        if (secret) await markRead(phoneNumberId, secret.access_token, m.id);
        const media = mediaOf(m);
        if (media && secret) {
          await saveMedia(db, secret.access_token, { businessId: account.business_id, conversationId: stored.conversation.id, messageId: stored.messageId, waMessageId: m.id }, media);
        }
        // STOP / START: no more reminders or follow-ups, or back on.
        const opt = m.type === "text" ? optKeyword(body) : null;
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
          continue;
        }
        if (business && secret) await sendWelcomeCard(db, business, phoneNumberId, secret.access_token, stored.conversation, m.from);
        await respond(db, stored.conversation.id);
      }
    }
  }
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
