import "server-only";
import { env } from "@/lib/env";
import { safetyConfig } from "@/lib/safety/config";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendMail } from "@/lib/team-email";

const HOUR_MS = 60 * 60 * 1000;

/** The part of an error worth emailing: one line, no phone numbers or email addresses. */
export function safeDetail(err: unknown): string {
  const text = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email]")
    .replace(/\+?\d[\d\s]{8,}\d/g, "[number]")
    .replace(/\s+/g, " ")
    .slice(0, 400);
}

/**
 * Email KAI-TEQ when something in BoshUp! breaks. Each kind of problem (key)
 * emails at most once an hour, or less often if quietHours says so. Never throws, and never includes what a
 * customer wrote: look in Netlify's function log for the rest.
 */
export async function opsAlert(key: string, what: string, err: unknown, quietHours = 1): Promise<boolean> {
  try {
    const detail = safeDetail(err);
    if (!safetyConfig.resendKey()) return false;
    const db = createAdminClient();
    const id = `alert:${key}`.slice(0, 200);
    const now = new Date();
    const { data: last } = await db.from("system_status").select("at, count").eq("key", id).maybeSingle<{ at: string; count: number }>();
    if (last && now.getTime() - Date.parse(last.at) < quietHours * HOUR_MS) {
      await db.from("system_status").update({ count: last.count + 1, detail }).eq("key", id);
      return false;
    }
    await db.from("system_status").upsert({ key: id, at: now.toISOString(), count: 1, detail });
    return await sendMail({
      to: process.env.OPS_EMAIL_TO || safetyConfig.reportsEmailTo(),
      subject: `BoshUp! problem: ${what}`,
      heading: what,
      lines: [
        detail,
        ...(last && last.count > 1 ? [`It happened ${last.count} times around ${last.at.slice(0, 16).replace("T", " ")} UTC as well.`] : []),
        `You'll get at most one email ${quietHours === 1 ? "an hour" : `every ${quietHours} hours`} about this problem. The full error is in Netlify, under Logs > Functions.`,
      ],
      button: { label: "Open BoshUp! admin", url: `${env.appUrl()}/admin` },
      footer: "Sent automatically to KAI-TEQ.",
    });
  } catch (e) {
    console.error("Ops alert failed", key, e);
    return false;
  }
}
