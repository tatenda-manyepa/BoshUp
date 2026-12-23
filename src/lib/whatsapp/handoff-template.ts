import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createTemplate, e164ToWaId, findTemplate, GraphError, sendTemplate } from "./api";
import { ensureReminderTemplate } from "./reminder-template";

/**
 * Templates for jobs passed on, sent from the business's own WhatsApp number.
 * Like the reminder, every account gets its own copy, created when the number
 * connects (or on first use), and approved by Meta, usually within minutes.
 */
export const JOB_TEMPLATES = {
  /** To someone outside BoshUp!: {{1}} their name, {{2}} who's asking, {{3}} the job and time, {{4}} the link. */
  job_offer: {
    body: "Hi {{1}}, {{2}} would like to pass you a job: {{3}}. See the details and say yes or no here: {{4}} Thank you.",
    example: ["Mark", "Dave at Dave's Plumbing", "boiler service, Mon 14 Dec at 9am", "https://boshup.kai-teq.com/job/abc123"],
  },
  /** The day before, to whoever's doing it: {{1}} their name, {{2}} who for, {{3}} the job and time, {{4}} the link. */
  job_reminder: {
    body: "Hi {{1}}, a reminder of the job you're doing for {{2}}: {{3}}. The details are here: {{4}} Thank you.",
    example: ["Mark", "Dave's Plumbing", "boiler service, tomorrow (Mon 14 Dec) at 9am", "https://boshup.kai-teq.com/job/abc123"],
  },
  /** To the customer: {{1}} their name, {{2}} the service, {{3}} the business, {{4}} the update. */
  job_update: {
    body: "Hi {{1}}, an update about your {{2}} with {{3}}: {{4}} Reply here if you have any questions.",
    example: ["Sam", "boiler service", "Dave's Plumbing", "Mark from our team will be doing the job on Mon 14 Dec at 9am."],
  },
  /** After the job, to the customer: {{1}} their name, {{2}} the business, {{3}} the job and amount, {{4}} the payment link. */
  payment_request: {
    body: "Hi {{1}}, thank you for choosing {{2}} for your {{3}}. You can pay securely by card, Apple Pay or Google Pay here: {{4}} Reply here if you have any questions.",
    example: ["Sam", "Dave's Plumbing", "boiler service (£100.00 to pay)", "https://boshup.kai-teq.com/pay/abc123"],
  },
  /** An approved quote, to the customer: {{1}} their name, {{2}} the business, {{3}} the job, total and last day, {{4}} the link. */
  quote_ready: {
    body: "Hi {{1}}, the quote you asked {{2}} for is ready: {{3}}. See what's included and reply to it here: {{4}} Reply here if you have any questions.",
    example: ["Sam", "Dave's Plumbing", "Replace bathroom tap, £145.00 in total, valid until Thursday 21 January", "https://boshup.kai-teq.com/quote/abc123"],
  },
  /** After a phone call, answered or missed, to the caller: {{1}} their name, {{2}} the business, {{3}} what happens now, {{4}} what they can reply with. */
  call_followup: {
    body: "Hi {{1}}, thank you for calling {{2}}. {{3}} Reply here to {{4}}.",
    example: ["Sam", "Dave's Plumbing", "Sorry we missed you.", "book or ask a question"],
  },
} as const;
export type JobTemplate = keyof typeof JOB_TEMPLATES;
const LANG = "en_GB";

type Account = { phone_number_id: string; waba_id: string | null; status: string; template_statuses: Record<string, string> | null };

async function ensure(db: SupabaseClient, businessId: string, wabaId: string, token: string, name: JobTemplate, known: Record<string, string>): Promise<string> {
  let status: string;
  try {
    const existing = await findTemplate(wabaId, token, name, LANG);
    if (existing) status = existing.status ?? "PENDING";
    else status = (await createTemplate(wabaId, token, { name, language: LANG, category: "UTILITY", body: JOB_TEMPLATES[name].body, example: [...JOB_TEMPLATES[name].example] })).status ?? "PENDING";
  } catch (err) {
    console.error("Template set-up failed", name, businessId, err);
    status = err instanceof GraphError ? `ERROR: ${err.message}`.slice(0, 200) : "ERROR";
  }
  known[name] = status;
  await db.from("whatsapp_accounts").update({ template_statuses: known }).eq("business_id", businessId);
  return status;
}

/** Create all the job templates when a number connects. Never throws. */
export async function ensureHandoffTemplate(db: SupabaseClient, businessId: string, wabaId: string | null, token: string) {
  if (!wabaId) return;
  const known: Record<string, string> = {};
  for (const name of Object.keys(JOB_TEMPLATES) as JobTemplate[]) await ensure(db, businessId, wabaId, token, name, known);
}

/** The business's connected number and token, or null. */
export async function businessWhatsApp(db: SupabaseClient, businessId: string) {
  const [{ data: account }, { data: secret }] = await Promise.all([
    db.from("whatsapp_accounts").select("phone_number_id, waba_id, status, template_statuses").eq("business_id", businessId).maybeSingle<Account>(),
    db.from("whatsapp_secrets").select("access_token").eq("business_id", businessId).maybeSingle<{ access_token: string }>(),
  ]);
  if (!account || account.status !== "connected" || !secret) return null;
  return { account, token: secret.access_token };
}

/**
 * Send one of the job templates from the business's number. Returns the
 * message id, or null when WhatsApp isn't connected or the template isn't
 * approved yet (so the caller can fall back to text, email or the owner).
 */
export async function sendJobTemplate(db: SupabaseClient, businessId: string, to: string, name: JobTemplate, params: [string, string, string, string]): Promise<string | null> {
  const wa = await businessWhatsApp(db, businessId);
  if (!wa) return null;
  const known = { ...(wa.account.template_statuses ?? {}) };
  let status = known[name];
  if (status !== "APPROVED" && wa.account.waba_id) status = await ensure(db, businessId, wa.account.waba_id, wa.token, name, known);
  if (status !== "APPROVED") return null;
  try {
    return (await sendTemplate(wa.account.phone_number_id, wa.token, e164ToWaId(to), name, LANG, params)) ?? "sent";
  } catch (err) {
    console.error("Job template failed", name, err);
    return null;
  }
}

/** A job offer on WhatsApp to someone outside BoshUp!. */
export async function sendJobOfferWhatsApp(db: SupabaseClient, businessId: string, phoneE164: string, params: [string, string, string, string]): Promise<boolean> {
  return Boolean(await sendJobTemplate(db, businessId, phoneE164, "job_offer", params));
}

/**
 * Hourly: make sure every connected number has every template, approved. Creates any
 * that are missing (a number connected before a template existed, or a failed attempt)
 * and refreshes the ones Meta is still reviewing, so the first "Job done" never waits.
 */
export async function keepTemplatesReady(db: SupabaseClient, now = new Date(), force = false): Promise<{ checked: number; created: number }> {
  if (!force && now.getUTCMinutes() >= 15) return { checked: 0, created: 0 }; // once an hour on the 15-minute job
  const { data } = await db.from("whatsapp_accounts").select("business_id, waba_id, status, template_statuses, reminder_template_status").eq("status", "connected").limit(500);
  const accounts = (data ?? []) as { business_id: string; waba_id: string | null; template_statuses: Record<string, string> | null; reminder_template_status: string | null }[];
  let checked = 0;
  let created = 0;
  for (const a of accounts) {
    if (!a.waba_id) continue;
    const known = { ...(a.template_statuses ?? {}) };
    const todo = (Object.keys(JOB_TEMPLATES) as JobTemplate[]).filter((n) => known[n] !== "APPROVED");
    const reminderTodo = a.reminder_template_status !== "APPROVED";
    if (!todo.length && !reminderTodo) continue;
    const { data: secret } = await db.from("whatsapp_secrets").select("access_token").eq("business_id", a.business_id).maybeSingle<{ access_token: string }>();
    if (!secret) continue;
    checked++;
    for (const name of todo) {
      const before = known[name];
      await ensure(db, a.business_id, a.waba_id, secret.access_token, name, known);
      if (!before) created++;
    }
    if (reminderTodo) await ensureReminderTemplate(db, a.business_id, a.waba_id, secret.access_token);
  }
  return { checked, created };
}
