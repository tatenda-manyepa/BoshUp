import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import { createTemplate, findTemplate, GraphError } from "./api";

/**
 * The day-before reminder template. Templates belong to one WhatsApp Business
 * Account, so every business that connects its own number gets its own copy,
 * created at connect time and approved by Meta (usually within minutes).
 * Wording agreed with the Meta set-up (10 Dec 2026); same 4 variables as
 * reminderParams(): name, service, business, when.
 */
export const REMINDER_TEMPLATE_BODY =
  "Hi {{1}}, just a reminder of your {{2}} with {{3}}. It's booked for {{4}}. Reply here if you need to change anything.";
export const REMINDER_TEMPLATE_EXAMPLE = ["Sam", "boiler service", "Dave's Plumbing", "tomorrow (Thu 14 Jan) at 9am"];

export const reminderTemplateName = () => env.reminderTemplate() || "booking_reminder";

/** Create the template on this account (or find the one already there) and store its status. */
export async function ensureReminderTemplate(db: SupabaseClient, businessId: string, wabaId: string | null, token: string): Promise<string | null> {
  if (!wabaId) return null;
  const name = reminderTemplateName();
  const language = env.reminderTemplateLang();
  let status: string | null = null;
  try {
    const existing = await findTemplate(wabaId, token, name, language);
    if (existing) status = existing.status ?? "PENDING";
    else {
      const created = await createTemplate(wabaId, token, { name, language, category: "UTILITY", body: REMINDER_TEMPLATE_BODY, example: REMINDER_TEMPLATE_EXAMPLE });
      status = created.status ?? "PENDING";
    }
  } catch (err) {
    console.error("Reminder template set-up failed", businessId, err);
    status = err instanceof GraphError ? `ERROR: ${err.message}`.slice(0, 200) : "ERROR";
  }
  await db.from("whatsapp_accounts").update({ reminder_template_status: status }).eq("business_id", businessId);
  return status;
}

/**
 * Is the template approved on this account? Checks Meta again while it's
 * still pending, and creates it if an earlier attempt failed.
 */
export async function reminderTemplateReady(
  db: SupabaseClient,
  account: { business_id: string; waba_id: string | null; reminder_template_status?: string | null },
  token: string,
): Promise<boolean> {
  if (account.reminder_template_status === "APPROVED") return true;
  if (!account.waba_id) return false;
  const status = await ensureReminderTemplate(db, account.business_id, account.waba_id, token);
  return status === "APPROVED";
}
