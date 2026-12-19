import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createTemplate, e164ToWaId, findTemplate, GraphError, sendTemplate } from "./api";

/**
 * The job-offer template, sent from the business's own WhatsApp number when a
 * job is passed to someone outside BoshUp!. Like the reminder, every account
 * gets its own copy, created when the number connects (or on first use).
 * {{1}} their name, {{2}} who's asking, {{3}} the job and time, {{4}} the link.
 */
export const HANDOFF_TEMPLATE_NAME = "job_offer";
const LANG = "en_GB";
export const HANDOFF_TEMPLATE_BODY =
  "Hi {{1}}, {{2}} would like to pass you a job: {{3}}. See the details and say yes or no here: {{4}} Thank you.";
const EXAMPLE = ["Mark", "Dave at Dave's Plumbing", "boiler service, Mon 14 Dec at 9am", "https://boshup.kai-teq.com/job/abc123"];

async function ensure(db: SupabaseClient, businessId: string, wabaId: string, token: string): Promise<string | null> {
  let status: string | null = null;
  try {
    const existing = await findTemplate(wabaId, token, HANDOFF_TEMPLATE_NAME, LANG);
    if (existing) status = existing.status ?? "PENDING";
    else status = (await createTemplate(wabaId, token, { name: HANDOFF_TEMPLATE_NAME, language: LANG, category: "UTILITY", body: HANDOFF_TEMPLATE_BODY, example: EXAMPLE })).status ?? "PENDING";
  } catch (err) {
    console.error("Job offer template set-up failed", businessId, err);
    status = err instanceof GraphError ? `ERROR: ${err.message}`.slice(0, 200) : "ERROR";
  }
  await db.from("whatsapp_accounts").update({ handoff_template_status: status }).eq("business_id", businessId);
  return status;
}

/** Create the template when a number connects. Never throws. */
export async function ensureHandoffTemplate(db: SupabaseClient, businessId: string, wabaId: string | null, token: string) {
  if (wabaId) await ensure(db, businessId, wabaId, token);
}

/**
 * Send a job offer on WhatsApp from the business's number. Returns false when
 * WhatsApp isn't connected yet or the template isn't approved, so the owner
 * can send it themselves.
 */
export async function sendJobOfferWhatsApp(db: SupabaseClient, businessId: string, phoneE164: string, params: [string, string, string, string]): Promise<boolean> {
  const [{ data: account }, { data: secret }] = await Promise.all([
    db.from("whatsapp_accounts").select("phone_number_id, waba_id, status, handoff_template_status").eq("business_id", businessId).maybeSingle(),
    db.from("whatsapp_secrets").select("access_token").eq("business_id", businessId).maybeSingle(),
  ]);
  if (!account || account.status !== "connected" || !secret) return false;
  let status = account.handoff_template_status as string | null;
  if (status !== "APPROVED" && account.waba_id) status = await ensure(db, businessId, account.waba_id, secret.access_token);
  if (status !== "APPROVED") return false;
  try {
    await sendTemplate(account.phone_number_id, secret.access_token, e164ToWaId(phoneE164), HANDOFF_TEMPLATE_NAME, LANG, params);
    return true;
  } catch (err) {
    console.error("Job offer WhatsApp failed", err);
    return false;
  }
}
