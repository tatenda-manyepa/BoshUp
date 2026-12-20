"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/safety/admin";

const Switch = z.object({
  business_id: z.string().uuid(),
  action: z.enum(["whatsapp_off", "whatsapp_on", "suspend", "reinstate"]),
  reason: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 500) : null), z.string().nullable()),
  report_id: z.preprocess((v) => (typeof v === "string" && v ? v : null), z.string().uuid().nullable()),
});

/**
 * KAI-TEQ's switches. Takes effect on the next WhatsApp message: BoshUp! stops
 * replying, owner replies through BoshUp! are refused, and reminders are held.
 */
export async function flipSwitch(form: FormData) {
  const { db, email } = await requireAdmin();
  const input = Switch.parse(Object.fromEntries(form));
  const now = new Date().toISOString();
  const changes = {
    whatsapp_off: { whatsapp_off_at: now, whatsapp_off_reason: input.reason },
    whatsapp_on: { whatsapp_off_at: null, whatsapp_off_reason: null },
    suspend: { suspended_at: now, suspended_reason: input.reason, whatsapp_off_at: now, whatsapp_off_reason: input.reason },
    reinstate: { suspended_at: null, suspended_reason: null, whatsapp_off_at: null, whatsapp_off_reason: null },
  }[input.action];

  const { error } = await db.from("businesses").update(changes).eq("id", input.business_id);
  if (error) throw new Error(`Couldn't update the business: ${error.message}`);
  await db.from("business_admin_actions").insert({ business_id: input.business_id, action: input.action, reason: input.reason, report_id: input.report_id, actor: email });
  if (input.report_id && (input.action === "whatsapp_off" || input.action === "suspend")) {
    await db.from("business_reports").update({ status: "actioned", updated_at: now }).eq("id", input.report_id);
  }
  revalidatePath("/admin");
}

const ReportUpdate = z.object({
  report_id: z.string().uuid(),
  status: z.enum(["new", "reviewing", "actioned", "closed"]),
  admin_notes: z.preprocess((v) => (typeof v === "string" ? v.trim().slice(0, 5000) || null : null), z.string().nullable()),
  business_id: z.preprocess((v) => (typeof v === "string" && v ? v : null), z.string().uuid().nullable()),
});

/** Move a report along, add notes, or link it to the right business. */
export async function updateReport(form: FormData) {
  const { db } = await requireAdmin();
  const input = ReportUpdate.parse(Object.fromEntries(form));
  const { error } = await db
    .from("business_reports")
    .update({ status: input.status, admin_notes: input.admin_notes, business_id: input.business_id, updated_at: new Date().toISOString() })
    .eq("id", input.report_id);
  if (error) throw new Error(`Couldn't update the report: ${error.message}`);
  revalidatePath("/admin");
}

const FlagReview = z.object({
  flag_id: z.string().uuid(),
  status: z.enum(["new", "fixed", "dismissed"]),
});

/** An AI answer that was flagged: mark it fixed (instructions improved) or dismissed. */
export async function reviewFlag(form: FormData) {
  const { db } = await requireAdmin();
  const input = FlagReview.parse(Object.fromEntries(form));
  const { error } = await db
    .from("ai_flags")
    .update({ status: input.status, reviewed_at: input.status === "new" ? null : new Date().toISOString() })
    .eq("id", input.flag_id);
  if (error) throw new Error(`Couldn't update the flag: ${error.message}`);
  revalidatePath("/admin");
}
