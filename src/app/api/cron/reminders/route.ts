import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { launchProblem } from "@/lib/launch-check";
import { opsAlert } from "@/lib/ops-alert";
import { recoverMissedMessages } from "@/lib/whatsapp/inbound";
import { syncCalendars } from "@/lib/google-calendar";
import { sendDueChecklists, sendDueFollowups } from "@/lib/job-messages";
import { sendDuePaymentReminders } from "@/lib/job-payments";
import { sendDueReminders } from "@/lib/reminders";
import { sendMondayReports } from "@/lib/advisors/run";
import { keepTemplatesReady } from "@/lib/whatsapp/handoff-template";
import { keepQuotesMoving } from "@/lib/quotes/prepare";
import { sendDueSubReminders } from "@/lib/handoff-messages";
import { keepCallsTidy } from "@/lib/voice/calls";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** WhatsApp deliveries are only kept to retry and debug; the chat itself is in messages. */
const KEEP_DELIVERIES_DAYS = 30;

/**
 * Called every 15 minutes by the Supabase scheduled job (see migration 0004):
 * day-before reminders, the owner's pre-job checklist, after-job follow-ups
 * Google Calendar sync, reminders for unpaid jobs, the advisors' Monday report, and (hourly) WhatsApp templates
 * kept ready, and quotes waiting to be drafted or approved, and phone calls that never finished. It also answers any customer message that was cut off, and
 * clears old WhatsApp delivery records, and warns KAI-TEQ once a day if the launch date is set without live payments.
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
      await opsAlert(`cron:${name}`, `the scheduled job "${name}" failed`, err);
      return { error: String(err instanceof Error ? err.message : err) };
    }
  };
  const [missed, reminders, checklists, followups, jobReminders, calendars, payments, advisors, templates, quotes, calls, tidied, launch] = await Promise.all([
    settle("missed_messages", () => recoverMissedMessages(db)),
    settle("reminders", () => sendDueReminders(db)),
    settle("checklists", () => sendDueChecklists(db)),
    settle("followups", () => sendDueFollowups(db)),
    settle("job_reminders", () => sendDueSubReminders(db)),
    settle("calendars", () => syncCalendars(db)),
    settle("payments", () => sendDuePaymentReminders(db)),
    settle("advisors", () => sendMondayReports(db)),
    settle("templates", () => keepTemplatesReady(db)),
    settle("quotes", () => keepQuotesMoving(db)),
    settle("calls", () => keepCallsTidy(db)),
    settle("tidy", async () => {
      const { error } = await db.from("webhook_events").delete().lt("received_at", new Date(Date.now() - KEEP_DELIVERIES_DAYS * 86_400_000).toISOString());
      if (error) throw new Error(error.message);
      return { ok: true };
    }),
    settle("launch", async () => {
      const problem = launchProblem(env.launchDate(), process.env.STRIPE_SECRET_KEY);
      if (problem) await opsAlert("launch-payments", "the launch settings aren't ready", problem, 24);
      return { ok: !problem };
    }),
  ]);
  // /api/health watches this, so KAI-TEQ finds out if the job ever stops.
  const { error: beat } = await db.from("system_status").upsert({ key: "cron", at: new Date().toISOString() });
  if (beat) console.error("Saving the last run time failed", beat.message);
  return NextResponse.json({ missed, tidied, reminders, checklists, followups, jobReminders, calendars, payments, advisors, templates, quotes, calls, launch });
}
