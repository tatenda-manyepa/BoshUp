import { calendarFeed } from "@/lib/calendar-feed";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** A person's private calendar link: their BoshUp! jobs for Apple Calendar, Outlook and others. */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token.replace(/\.ics$/i, "");
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return new Response("Not found", { status: 404 });
  const ics = await calendarFeed(createAdminClient(), token).catch((err) => {
    console.error("Calendar feed failed", err);
    return null;
  });
  if (!ics) return new Response("Not found", { status: 404 });
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="boshup-jobs.ics"',
      "Cache-Control": "private, max-age=300",
    },
  });
}
