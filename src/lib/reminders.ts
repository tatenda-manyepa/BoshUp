import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { e164ToWaId, sendTemplate, sendText } from "@/lib/whatsapp/api";
import { reminderTemplateName, reminderTemplateReady } from "@/lib/whatsapp/reminder-template";
import { logoVersion } from "@/lib/whatsapp/branding";
import { env } from "@/lib/env";
import { inServiceWindow, recordOutbound } from "@/lib/conversations";
import { canAnswerCustomers } from "@/lib/plans";
import { automationsFor } from "@/lib/trade-defaults";
import { alertOwner } from "@/lib/owner-alert";
import type { Business, Conversation, Plan } from "@/lib/types";
import { isTemporary, noteSendFailure } from "@/lib/whatsapp/health";
import { reminderParams, reminderText, isReminderDue, type ReminderBooking } from "./reminder-rules";

type Row = ReminderBooking & {
  id: string;
  business_id: string;
  customer_id: string | null;
  conversation_id: string | null;
  customers: { name: string | null; phone: string | null; wa_id: string | null; opted_out_at?: string | null } | null;
  services: { name: string } | null;
  businesses: { id: string; owner_id: string; owner_mobile: string | null; name: string; owner_name: string | null; timezone: string; business_type: string; reminders_enabled: boolean; reminder_note: string | null; plan: Plan; created_at: string; subscription_status: string | null; whatsapp_off_at: string | null; suspended_at: string | null } | null;
};

export type ReminderRun = { checked: number; sent: number; skipped: number; failed: number };

/**
 * Send the day-before reminder for every confirmed booking that's due one.
 * Called every 15 minutes by the Supabase scheduled job. Each booking is
 * reminded at most once: reminder_status records what happened.
 */
export async function sendDueReminders(db: SupabaseClient, now = new Date()): Promise<ReminderRun> {
  const run: ReminderRun = { checked: 0, sent: 0, skipped: 0, failed: 0 };
  const until = new Date(now.getTime() + 25 * 3_600_000).toISOString();
  const { data, error } = await db
    .from("bookings")
    .select(
      "id, business_id, customer_id, conversation_id, starts_at, created_at, status, source, reminder_status, customers(name, phone, wa_id, opted_out_at), services(name), businesses(id, owner_id, owner_mobile, name, owner_name, timezone, business_type, reminders_enabled, reminder_note, plan, created_at, subscription_status, whatsapp_off_at, suspended_at)",
    )
    .eq("status", "confirmed")
    .neq("source", "test")
    .is("reminder_status", null)
    .gt("starts_at", now.toISOString())
    .lte("starts_at", until)
    .limit(200)
    .returns<Row[]>();
  if (error) throw new Error(`Loading reminders failed: ${error.message}`);

  // Ask Meta about each account's template at most once per run.
  const ready = new Map<string, Promise<boolean>>();
  const templateReady = (businessId: string, check: () => Promise<boolean>) => {
    if (!ready.has(businessId)) ready.set(businessId, check().catch(() => false));
    return ready.get(businessId)!;
  };

  for (const b of data ?? []) {
    run.checked++;
    const biz = b.businesses;
    if (!biz || !isReminderDue(b, biz.timezone, now)) continue;
    // No plan, or switched off by KAI-TEQ: hold the reminder (not marked) in case they pick one before it's too late.
    if (!canAnswerCustomers(biz, now)) {
      run.skipped++;
      continue;
    }
    const mark = (status: string) => db.from("bookings").update({ reminder_status: status, reminder_sent_at: new Date().toISOString() }).eq("id", b.id);
    if (!biz.reminders_enabled) {
      await mark("off");
      run.skipped++;
      continue;
    }
    if (b.customers?.opted_out_at) {
      await mark("opted_out");
      run.skipped++;
      continue;
    }
    const waId = b.customers?.wa_id || (b.customers?.phone ? e164ToWaId(b.customers.phone) : null);
    if (!waId) {
      await mark("no_number");
      run.skipped++;
      continue;
    }
    const [{ data: account }, { data: secret }] = await Promise.all([
      db.from("whatsapp_accounts").select("business_id, waba_id, phone_number_id, status, reminder_template_status").eq("business_id", b.business_id).maybeSingle(),
      db.from("whatsapp_secrets").select("access_token").eq("business_id", b.business_id).maybeSingle(),
    ]);
    if (!account || account.status !== "connected" || !secret) {
      await mark("not_connected");
      run.skipped++;
      continue;
    }

    const conversation = await findOrCreateConversation(db, b, waId);
    let text = reminderText(b, biz, now);
    try {
      let messageId: string | null;
      if (conversation && inServiceWindow(conversation, now)) {
        text = reminderText(b, biz, now, automationsFor(biz).reminders.note);
        messageId = await sendText(account.phone_number_id, secret.access_token, waId, text);
      } else if (await templateReady(b.business_id, () => reminderTemplateReady(db, account, secret.access_token))) {
        // With the business logo on top once Meta has approved that version, else the plain one.
        const logo = await logoVersion(db, b.business_id, "reminder");
        messageId = logo
          ? await sendTemplate(account.phone_number_id, secret.access_token, waId, logo.name, logo.language, reminderParams(b, biz, now), logo.link).catch(() => null)
          : null;
        if (!messageId) messageId = await sendTemplate(account.phone_number_id, secret.access_token, waId, reminderTemplateName(), env.reminderTemplateLang(), reminderParams(b, biz, now));
      } else {
        // Template not approved on their account yet: try again next run.
        run.skipped++;
        continue;
      }
      if (conversation) await recordOutbound(db, conversation, "agent", text, { waMessageId: messageId, meta: { kind: "reminder", booking_id: b.id } });
      await mark("sent");
      run.sent++;
    } catch (err) {
      console.error("Reminder failed", b.id, err);
      run.failed++;
      // Meta is busy or down: leave it, and the next run tries again.
      if (isTemporary(err)) continue;
      await mark("failed");
      await noteSendFailure(db, b.business_id, err);
      await alertOwner(db, biz as unknown as Business, {
        title: "A reminder didn't go",
        body: `WhatsApp wouldn't send ${b.customers?.name || "a customer"} the reminder for their ${b.services?.name ?? "booking"}. Give them a quick call or text.`,
        url: "/app/diary",
        tag: `reminder-${b.id}`,
      }).catch((e) => console.error("Reminder alert failed", e));
    }
  }
  return run;
}

/** The customer's WhatsApp chat, so the reminder (and any reply) shows in the Inbox. */
async function findOrCreateConversation(db: SupabaseClient, b: Row, waId: string): Promise<Conversation | null> {
  if (b.conversation_id) {
    const { data } = await db.from("conversations").select("*").eq("id", b.conversation_id).maybeSingle<Conversation>();
    if (data && data.channel === "whatsapp") return data;
  }
  const { data: found } = await db
    .from("conversations")
    .select("*")
    .eq("business_id", b.business_id)
    .eq("channel", "whatsapp")
    .eq("external_id", waId)
    .maybeSingle<Conversation>();
  if (found) return found;
  const { data: created } = await db
    .from("conversations")
    .insert({ business_id: b.business_id, customer_id: b.customer_id, channel: "whatsapp", external_id: waId })
    .select("*")
    .single<Conversation>();
  return created ?? null;
}
