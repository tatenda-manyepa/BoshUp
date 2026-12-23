import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { runAgent } from "@/lib/agent/run";
import type { Channel, Conversation, Customer } from "@/lib/types";
import { GraphError, sendInteractive, sendText } from "@/lib/whatsapp/api";
import { interactivePayload, splitButtons } from "@/lib/whatsapp/buttons";
import { whatsappSwitchedOff } from "@/lib/plans";
import { noteSendFailure } from "@/lib/whatsapp/health";

export type InboundInput = {
  businessId: string;
  channel: Channel;
  externalId: string;
  phone?: string | null;
  profileName?: string | null;
  body: string;
  waMessageId?: string | null;
  meta?: Record<string, unknown>;
};

/**
 * Store a customer's message, creating the customer and conversation if new.
 * Returns null if this exact WhatsApp message was already stored (Meta retries).
 */
export async function recordInbound(db: SupabaseClient, input: InboundInput) {
  let customer: Customer | null = null;
  const { data: existingConv } = await db
    .from("conversations")
    .select("customer_id")
    .eq("business_id", input.businessId)
    .eq("channel", input.channel)
    .eq("external_id", input.externalId)
    .maybeSingle();
  if (existingConv?.customer_id) {
    const { data } = await db.from("customers").select("*").eq("id", existingConv.customer_id).maybeSingle<Customer>();
    customer = data;
  }
  if (!customer && input.phone) {
    const { data } = await db
      .from("customers")
      .select("*")
      .eq("business_id", input.businessId)
      .eq("phone", input.phone)
      .maybeSingle<Customer>();
    customer = data;
  }
  if (!customer) {
    const { data, error } = await db
      .from("customers")
      .insert({
        business_id: input.businessId,
        phone: input.phone ?? null,
        wa_id: input.channel === "whatsapp" ? input.externalId : null,
        name: input.profileName ?? null,
      })
      .select("*")
      .single<Customer>();
    if (error?.code === "23505" && input.phone) {
      // Two first messages arrived together and the other one just saved this customer.
      const { data: theirs } = await db.from("customers").select("*").eq("business_id", input.businessId).eq("phone", input.phone).maybeSingle<Customer>();
      customer = theirs;
    } else if (error) throw new Error(`Customer insert failed: ${error.message}`);
    else customer = data;
    if (!customer) throw new Error("Customer not found after saving");
  }

  const now = new Date().toISOString();
  const { data: conversation, error: convErr } = await db
    .from("conversations")
    .upsert(
      {
        business_id: input.businessId,
        channel: input.channel,
        external_id: input.externalId,
        customer_id: customer.id,
        last_message_at: now,
        last_inbound_at: now,
      },
      { onConflict: "business_id,channel,external_id" },
    )
    .select("*")
    .single<Conversation>();
  if (convErr || !conversation) throw new Error(`Conversation upsert failed: ${convErr?.message}`);

  const { data: message, error: msgErr } = await db
    .from("messages")
    .insert({
      business_id: input.businessId,
      conversation_id: conversation.id,
      direction: "in",
      author: "customer",
      body: input.body,
      wa_message_id: input.waMessageId ?? null,
      meta: input.meta ?? {},
    })
    .select("id")
    .single();
  if (msgErr) {
    if (msgErr.code === "23505") return null; // duplicate delivery
    throw new Error(`Message insert failed: ${msgErr.message}`);
  }
  return { conversation, customer, messageId: message.id as string };
}

export async function recordOutbound(
  db: SupabaseClient,
  conversation: Pick<Conversation, "id" | "business_id">,
  author: "agent" | "owner" | "system",
  body: string,
  extra: { waMessageId?: string | null; meta?: Record<string, unknown> } = {},
) {
  await db.from("messages").insert({
    business_id: conversation.business_id,
    conversation_id: conversation.id,
    direction: "out",
    author,
    body,
    wa_message_id: extra.waMessageId ?? null,
    meta: extra.meta ?? {},
  });
  await db.from("conversations").update({ last_message_at: new Date().toISOString() }).eq("id", conversation.id);
}

/** This customer's WhatsApp chat, started (empty) if they've only phoned so far. Null without a number to message. */
export async function whatsappConversation(db: SupabaseClient, businessId: string, customer: Pick<Customer, "id" | "phone" | "wa_id">): Promise<Conversation | null> {
  const waId = customer.wa_id || customer.phone?.replace(/\D/g, "");
  if (!waId) return null;
  const find = () => db.from("conversations").select("*").eq("business_id", businessId).eq("channel", "whatsapp").eq("external_id", waId).maybeSingle<Conversation>();
  const { data: found } = await find();
  if (found) return found;
  const { data: made } = await db.from("conversations").insert({ business_id: businessId, customer_id: customer.id, channel: "whatsapp", external_id: waId }).select("*").maybeSingle<Conversation>();
  // Someone else may have just started it.
  return made ?? (await find()).data ?? null;
}

/** True while WhatsApp still allows free-form replies (24 hours after the customer's last message). */
export function inServiceWindow(conversation: Pick<Conversation, "last_inbound_at">, now = new Date()): boolean {
  if (!conversation.last_inbound_at) return false;
  return now.getTime() - Date.parse(conversation.last_inbound_at) < 24 * 3_600_000 - 60_000;
}

/** Send a message to the customer on their channel and store it. */
export async function deliver(
  db: SupabaseClient,
  conversation: Conversation,
  author: "agent" | "owner",
  reply: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  // The assistant can end with [buttons: A | B]: sent as tap-to-reply choices, stored as plain text + meta.
  const { text: body, buttons } = author === "agent" ? splitButtons(reply) : { text: reply, buttons: [] as string[] };
  const meta = buttons.length ? { buttons } : undefined;
  if (conversation.channel === "whatsapp") {
    if (!inServiceWindow(conversation)) {
      return { ok: false, error: "More than 24 hours since the customer's last message, so WhatsApp only allows approved templates." };
    }
    const [{ data: account }, { data: secret }, { data: business }] = await Promise.all([
      db.from("whatsapp_accounts").select("phone_number_id").eq("business_id", conversation.business_id).maybeSingle(),
      db.from("whatsapp_secrets").select("access_token").eq("business_id", conversation.business_id).maybeSingle(),
      db.from("businesses").select("whatsapp_off_at, suspended_at").eq("id", conversation.business_id).maybeSingle(),
    ]);
    // KAI-TEQ's switch: nothing goes out on this number until it's switched back on.
    if (business && whatsappSwitchedOff(business)) {
      return { ok: false, error: "BoshUp! is switched off on this WhatsApp number. Email hello@kai-teq.com for help." };
    }
    if (!account || !secret) return { ok: false, error: "WhatsApp isn't connected." };
    try {
      let waId: string | null;
      try {
        waId = buttons.length
          ? await sendInteractive(account.phone_number_id, secret.access_token, conversation.external_id, interactivePayload(body, buttons))
          : await sendText(account.phone_number_id, secret.access_token, conversation.external_id, body);
      } catch (err) {
        // Buttons refused for any reason: the words still go, with the choices as text.
        if (!buttons.length) throw err;
        console.warn("Buttons not sent, falling back to text", err);
        waId = await sendText(account.phone_number_id, secret.access_token, conversation.external_id, `${body}\n\n${buttons.join(" · ")}`);
      }
      await recordOutbound(db, conversation, author, body, { waMessageId: waId, meta });
      return { ok: true };
    } catch (err) {
      const message = err instanceof GraphError ? err.message : "Sending failed";
      await noteSendFailure(db, conversation.business_id, err);
      await recordOutbound(db, conversation, "system", `Not delivered: ${message}`, { meta: { failed_body: body } });
      return { ok: false, error: message };
    }
  }
  if (conversation.channel === "voice") return { ok: false, error: "This was a phone call, so there's no chat to reply in. Ring them back instead." };
  // Practise chat: just store it.
  await recordOutbound(db, conversation, author, body, { meta });
  return { ok: true };
}

/** Let BoshUp! answer the latest customer message, and deliver the reply. Throws if there was a reply and it couldn't be sent. */
export async function respond(db: SupabaseClient, conversationId: string, options: Omit<Parameters<typeof runAgent>[1], "conversationId"> = {}) {
  const result = await runAgent(db, { conversationId, ...options });
  if (!result.reply) return result;
  const { data: conversation } = await db.from("conversations").select("*").eq("id", conversationId).single<Conversation>();
  if (conversation) {
    const sent = await deliver(db, conversation, "agent", result.reply);
    if (!sent.ok) throw new Error(`Reply not delivered: ${sent.error}`);
  }
  return result;
}
