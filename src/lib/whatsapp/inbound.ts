import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { recordInbound, respond } from "@/lib/conversations";
import { markRead, waIdToE164 } from "./api";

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
  image?: { caption?: string };
};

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
      return "[Sent a voice note, which I can't listen to yet]";
    case "video":
      return "[Sent a video]";
    case "document":
      return "[Sent a document]";
    case "sticker":
    case "reaction":
      return "";
    default:
      return `[Sent a ${m.type} message]`;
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

      for (const m of value.messages) {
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
        await respond(db, stored.conversation.id);
      }
    }
  }
}
