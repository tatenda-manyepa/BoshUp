import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** The 15-minute job should have run in the last 40 minutes. */
const LATE_MS = 40 * 60 * 1000;

/**
 * For an uptime monitor: 200 when the database answers and the 15-minute job
 * (reminders and follow-ups) is running, 503 when either isn't.
 */
export async function GET() {
  try {
    const { data, error } = await createAdminClient().from("system_status").select("at").eq("key", "cron").maybeSingle<{ at: string }>();
    if (error) return Response.json({ ok: false, database: false }, { status: 503 });
    const jobs = Boolean(data) && Date.now() - Date.parse(data!.at) < LATE_MS;
    return Response.json({ ok: jobs, database: true, scheduled_jobs: jobs }, { status: jobs ? 200 : 503 });
  } catch {
    return Response.json({ ok: false, database: false }, { status: 503 });
  }
}
