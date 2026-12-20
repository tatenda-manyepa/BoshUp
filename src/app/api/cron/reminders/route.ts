import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { syncCalendars } from "@/lib/google-calendar";
import { sendDueChecklists, sendDueFollowups } from "@/lib/job-messages";
import { sendDuePaymentReminders } from "@/lib/job-payments";
import { sendDueReminders } from "@/lib/reminders";
import { sendMondayReports } from "@/lib/advisors/run";
import { keepTemplatesReady } from "@/lib/whatsapp/handoff-template";
import { sendDueSubReminders } from "@/lib/handoff-messages";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * Called every 15 minutes by the Supabase scheduled job (see migration 0004):
 * day-before reminders, the owner's pre-job checklist, after-job follow-ups
 * Google Calendar sync, reminders for unpaid jobs, the advisors' Monday report, and (hourly) WhatsApp templates kept ready.
 */
export async function POST(request: Request) {
  const secret = env.cronSecret();
  if (!secret || request.headers.get("x-cron-secret") !== secret) {
    return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  }
  const db = createAdminClient();
  const settle = async <T,>(name: string, job: () => Promise<T>) => {
    try {
      return await job();
    } catch (err) {
      console.error(`Cron ${name} failed`, err);
      return { error: String(err instanceof Error ? err.message : err) };
    }
  };
  const [reminders, checklists, followups, jobReminders, calendars, payments, advisors, templates] = await Promise.all([
    settle("reminders", () => sendDueReminders(db)),
    settle("checklists", () => sendDueChecklists(db)),
    settle("followups", () => sendDueFollowups(db)),
    settle("job_reminders", () => sendDueSubReminders(db)),
    settle("calendars", () => syncCalendars(db)),
    settle("payments", () => sendDuePaymentReminders(db)),
    settle("advisors", () => sendMondayReports(db)),
    settle("templates", () => keepTemplatesReady(db)),
  ]);
  return NextResponse.json({ reminders, checklists, followups, jobReminders, calendars, payments, advisors, templates });
}
