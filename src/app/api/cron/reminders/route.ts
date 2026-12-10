import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { sendDueReminders } from "@/lib/reminders";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** Called every 15 minutes by the Supabase scheduled job (see migration 0004). */
export async function POST(request: Request) {
  const secret = env.cronSecret();
  if (!secret || request.headers.get("x-cron-secret") !== secret) {
    return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  }
  const run = await sendDueReminders(createAdminClient());
  return NextResponse.json(run);
}
