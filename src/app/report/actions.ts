"use server";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { emailNewReport } from "@/lib/safety/notify";
import { normalisePhone, ReportForm, REPORTS_PER_HOUR } from "@/lib/safety/reports";

export type ReportState = { ok?: boolean; error?: string; field?: string };

/** Which BoshUp! business the report is about, if we can tell. */
async function matchBusiness(db: SupabaseClient, input: { business_id?: string; business_phone?: string; business_name?: string }) {
  if (input.business_id) {
    const { data } = await db.from("businesses").select("id, name").eq("id", input.business_id).maybeSingle();
    if (data) return data as { id: string; name: string };
  }
  const phone = normalisePhone(input.business_phone);
  if (phone) {
    const { data } = await db.from("whatsapp_accounts").select("business_id, display_phone").limit(5000);
    const hit = (data ?? []).find((a) => normalisePhone(a.display_phone) === phone);
    if (hit) {
      const { data: b } = await db.from("businesses").select("id, name").eq("id", hit.business_id).maybeSingle();
      if (b) return b as { id: string; name: string };
    }
  }
  if (input.business_name) {
    const { data } = await db.from("businesses").select("id, name").ilike("name", input.business_name.replace(/[%_]/g, "")).limit(2);
    if (data?.length === 1) return data[0] as { id: string; name: string };
  }
  return null;
}

export async function submitReport(_prev: ReportState, form: FormData): Promise<ReportState> {
  // Bots fill in every field; people can't see this one.
  if (form.get("website")) return { ok: true };

  const parsed = ReportForm.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { error: issue.message, field: String(issue.path[0] ?? "") };
  }
  const input = parsed.data;
  const db = createAdminClient();

  const h = await headers();
  const ip = h.get("x-nf-client-connection-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const ipHash = createHash("sha256").update(`boshup-report:${ip}`).digest("hex").slice(0, 32);
  const { count } = await db
    .from("business_reports")
    .select("id", { count: "exact", head: true })
    .eq("ip_hash", ipHash)
    .gte("created_at", new Date(Date.now() - 3_600_000).toISOString());
  if ((count ?? 0) >= REPORTS_PER_HOUR) {
    return { error: "We've had several reports from you in the last hour. Please email hello@kai-teq.com instead." };
  }

  const match = await matchBusiness(db, input);
  const { data: row, error } = await db
    .from("business_reports")
    .insert({
      business_id: match?.id ?? null,
      business_name: input.business_name ?? null,
      business_phone: input.business_phone ?? null,
      reason: input.reason,
      details: input.details,
      reporter_name: input.reporter_name ?? null,
      reporter_contact: input.reporter_contact ?? null,
      ip_hash: ipHash,
    })
    .select("id")
    .single();
  if (error || !row) {
    console.error("Saving report failed", error);
    return { error: "We couldn't save your report just now. Please try again, or email hello@kai-teq.com." };
  }

  await emailNewReport({ ...input, id: row.id, matchedBusiness: match?.name ?? null }, `${env.appUrl()}/admin?report=${row.id}`);
  return { ok: true };
}
