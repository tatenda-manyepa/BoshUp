import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import { inServiceWindow, recordOutbound } from "@/lib/conversations";
import { canAnswerCustomers, hasPro } from "@/lib/plans";
import { automationsFor } from "@/lib/trade-defaults";
import type { Business, Conversation } from "@/lib/types";
import { e164ToWaId, sendTemplate, sendText } from "@/lib/whatsapp/api";
import { checklistText, followupText, isChecklistDue, isFollowupDue, type ChecklistJob } from "./job-message-rules";
import { sendToOwner } from "./owner-channel";
import { pushToUsers } from "./push";

export type JobMessageRun = { checklists: number; followups: number; skipped: number; failed: number };

type ChecklistRow = {
  id: string;
  business_id: string;
  starts_at: string;
  postcode: string | null;
  job_details: string | null;
  assigned_to?: string | null;
  sub_name?: string | null;
  customers: { name: string | null } | null;
  services: { name: string } | null;
};

/**
 * The owner's pre-job checklist: one message per business listing the coming
 * jobs and what to bring. Pro, Growth and the trial. Called by the same
 * 15-minute job as reminders.
 */
export async function sendDueChecklists(db: SupabaseClient, now = new Date()): Promise<Pick<JobMessageRun, "checklists" | "skipped" | "failed">> {
  const run = { checklists: 0, skipped: 0, failed: 0 };
  const until = new Date(now.getTime() + 16 * 3_600_000).toISOString();
  const { data, error } = await db
    .from("bookings")
    .select("id, business_id, starts_at, postcode, job_details, assigned_to, sub_name, customers(name), services(name)")
    .eq("status", "confirmed")
    .neq("source", "test")
    .is("checklist_status", null)
    .gt("starts_at", now.toISOString())
    .lte("starts_at", until)
    .limit(500)
    .returns<ChecklistRow[]>();
  if (error) throw new Error(`Loading checklists failed: ${error.message}`);

  const byBusiness = new Map<string, ChecklistRow[]>();
  for (const row of data ?? []) byBusiness.set(row.business_id, [...(byBusiness.get(row.business_id) ?? []), row]);

  for (const [businessId, rows] of byBusiness) {
    const { data: business } = await db.from("businesses").select("*").eq("id", businessId).maybeSingle<Business>();
    if (!business) continue;
    const allDue = rows.filter((r) => isChecklistDue(r.starts_at, business.timezone, now));
    if (!allDue.length) continue;
    const a = automationsFor(business);
    const checklistOn = a.checklist.on && hasPro(business, now);
    // Jobs passed on go to whoever's doing them (team), or nobody (outside BoshUp!).
    const passed = allDue.filter((r) => r.assigned_to || r.sub_name);
    if (passed.length && canAnswerCustomers(business, now) && checklistOn) {
      await sendTeamChecklists(db, business, passed);
    }
    if (passed.length) await db.from("bookings").update({ checklist_status: "sent" }).in("id", passed.map((r) => r.id));
    const due = allDue.filter((r) => !r.assigned_to && !r.sub_name);
    if (!due.length) continue;
    const mark = (status: string) => db.from("bookings").update({ checklist_status: status }).in("id", due.map((r) => r.id));
    if (!canAnswerCustomers(business, now)) {
      run.skipped += due.length;
      continue;
    }
    if (!checklistOn) {
      await mark("off");
      run.skipped += due.length;
      continue;
    }
    const jobs: ChecklistJob[] = due.map((r) => ({
      starts_at: r.starts_at,
      service: r.services?.name ?? "Booking",
      customer: r.customers?.name ?? null,
      postcode: r.postcode,
      job_details: r.job_details,
    }));
    try {
      const first = [...jobs].sort((x, y) => Date.parse(x.starts_at) - Date.parse(y.starts_at))[0];
      const how = await sendToOwner(
        db,
        business,
        checklistText(jobs, a.checklist.items, business.timezone, now, business.agent_name || "Jo"),
        { title: `${jobs.length} job${jobs.length === 1 ? "" : "s"} coming up`, summary: `First: ${first.service}${first.postcode ? ` in ${first.postcode}` : ""}. Tap to check your kit with ${business.agent_name || "Jo"}.` },
        now,
      );
      await mark(how === "app_only" ? "app_only" : "sent");
      run.checklists++;
    } catch (err) {
      console.error("Checklist failed", businessId, err);
      await mark("failed");
      run.failed++;
    }
  }
  return run;
}

/** A phone notification for each team member with jobs coming up. */
async function sendTeamChecklists(db: SupabaseClient, business: Business, rows: ChecklistRow[]) {
  const byPerson = new Map<string, ChecklistRow[]>();
  for (const r of rows) if (r.assigned_to) byPerson.set(r.assigned_to, [...(byPerson.get(r.assigned_to) ?? []), r]);
  const items = automationsFor(business).checklist.items;
  for (const [userId, jobs] of byPerson) {
    const first = [...jobs].sort((x, y) => Date.parse(x.starts_at) - Date.parse(y.starts_at))[0];
    try {
      await pushToUsers(db, business.id, [userId], {
        title: `${jobs.length} job${jobs.length === 1 ? "" : "s"} coming up for ${business.name}`,
        body: `First: ${first.services?.name ?? "Booking"}${first.postcode ? ` in ${first.postcode}` : ""}.${items.length ? ` Bring: ${items.slice(0, 4).join(", ")}.` : ""}`,
        url: "/app/diary",
        tag: "checklist",
      });
    } catch (err) {
      console.error("Team checklist failed", business.id, err);
    }
  }
}

type FollowupRow = {
  id: string;
  business_id: string;
  customer_id: string | null;
  conversation_id: string | null;
  ends_at: string;
  customers: { name: string | null; phone: string | null; wa_id: string | null; opted_out_at: string | null } | null;
};

/**
 * After each job (Pro, Growth and the trial): aftercare advice and the first
 * feedback question, as one WhatsApp message. Jo carries on with the other
 * questions when the customer replies. Free text needs the customer to have
 * messaged in the last 24 hours; otherwise the optional feedback template is
 * used, or it's skipped.
 */
export async function sendDueFollowups(db: SupabaseClient, now = new Date()): Promise<Pick<JobMessageRun, "followups" | "skipped" | "failed">> {
  const run = { followups: 0, skipped: 0, failed: 0 };
  const since = new Date(now.getTime() - 49 * 3_600_000).toISOString();
  const { data, error } = await db
    .from("bookings")
    .select("id, business_id, customer_id, conversation_id, ends_at, customers(name, phone, wa_id, opted_out_at)")
    .in("status", ["confirmed", "completed"])
    .neq("source", "test")
    .is("followup_status", null)
    .gte("ends_at", since)
    .lte("ends_at", now.toISOString())
    .limit(300)
    .returns<FollowupRow[]>();
  if (error) throw new Error(`Loading follow-ups failed: ${error.message}`);

  const businesses = new Map<string, Business | null>();
  for (const b of data ?? []) {
    if (!businesses.has(b.business_id)) {
      const { data: biz } = await db.from("businesses").select("*").eq("id", b.business_id).maybeSingle<Business>();
      businesses.set(b.business_id, biz ?? null);
    }
    const biz = businesses.get(b.business_id);
    if (!biz || !isFollowupDue(b.ends_at, biz.timezone, now)) continue;
    if (!canAnswerCustomers(biz, now)) {
      run.skipped++;
      continue;
    }
    const mark = (status: string) => db.from("bookings").update({ followup_status: status, followup_sent_at: new Date().toISOString() }).eq("id", b.id);
    const a = automationsFor(biz);
    const pro = hasPro(biz, now);
    const aftercare = pro && a.aftercare.on ? a.aftercare.message : null;
    const question = pro && a.feedback.on ? a.feedback.questions[0] : null;
    if (!aftercare && !question) {
      await mark("off");
      run.skipped++;
      continue;
    }
    if (b.customers?.opted_out_at) {
      await mark("opted_out");
      run.skipped++;
      continue;
    }
    const waId = b.customers?.wa_id || (b.customers?.phone ? e164ToWaId(b.customers.phone) : null);
    const [{ data: account }, { data: secret }] = await Promise.all([
      db.from("whatsapp_accounts").select("phone_number_id, status").eq("business_id", b.business_id).maybeSingle(),
      db.from("whatsapp_secrets").select("access_token").eq("business_id", b.business_id).maybeSingle(),
    ]);
    if (!waId || account?.status !== "connected" || !secret) {
      await mark(waId ? "not_connected" : "no_number");
      run.skipped++;
      continue;
    }
    const conversation = await customerConversation(db, b, waId);
    const text = followupText({ customerName: b.customers?.name ?? null, businessName: biz.name, aftercare, firstQuestion: question });
    try {
      let messageId: string | null;
      let sentText = text;
      if (conversation && inServiceWindow(conversation, now)) {
        messageId = await sendText(account.phone_number_id, secret.access_token, waId, text);
      } else if (env.feedbackTemplate()) {
        const name = b.customers?.name?.split(" ")[0] || "there";
        messageId = await sendTemplate(account.phone_number_id, secret.access_token, waId, env.feedbackTemplate(), env.feedbackTemplateLang(), [name, biz.name]);
        sentText = `Hi ${name}, thanks for choosing ${biz.name}. How would you rate the job, from 1 to 5? Just reply here.`;
      } else {
        await mark("no_window");
        run.skipped++;
        continue;
      }
      if (conversation) await recordOutbound(db, conversation, "agent", sentText, { waMessageId: messageId, meta: { kind: "followup", booking_id: b.id } });
      await mark("sent");
      run.followups++;
    } catch (err) {
      console.error("Follow-up failed", b.id, err);
      await mark("failed");
      run.failed++;
    }
  }
  return run;
}

async function customerConversation(db: SupabaseClient, b: FollowupRow, waId: string): Promise<Conversation | null> {
  if (b.conversation_id) {
    const { data } = await db.from("conversations").select("*").eq("id", b.conversation_id).maybeSingle<Conversation>();
    if (data && data.channel === "whatsapp") return data;
  }
  const { data: found } = await db.from("conversations").select("*").eq("business_id", b.business_id).eq("channel", "whatsapp").eq("external_id", waId).maybeSingle<Conversation>();
  if (found) return found;
  const { data: created } = await db
    .from("conversations")
    .insert({ business_id: b.business_id, customer_id: b.customer_id, channel: "whatsapp", external_id: waId })
    .select("*")
    .single<Conversation>();
  return created ?? null;
}
