import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import { inServiceWindow, recordOutbound } from "@/lib/conversations";
import { alertOwner } from "@/lib/owner-alert";
import { sendSms } from "@/lib/sms";
import { sendMail } from "@/lib/team-email";
import type { Business, Conversation } from "@/lib/types";
import { e164ToWaId, sendTemplate, sendText } from "@/lib/whatsapp/api";
import { logoVersion } from "@/lib/whatsapp/branding";
import { businessWhatsApp, sendJobTemplate } from "@/lib/whatsapp/handoff-template";
import { customerUpdateText, isSubReminderDue } from "./job-message-rules";
import { whenText } from "./reminder-rules";

type SubRow = {
  id: string;
  business_id: string;
  starts_at: string;
  postcode: string | null;
  sub_name: string;
  sub_phone: string | null;
  sub_email: string | null;
  handoff_via: string | null;
  handoff_token: string | null;
  handoff_at: string | null;
  services: { name: string } | null;
};

/**
 * The day before a job passed to someone outside BoshUp!, remind them the way
 * the owner chose (WhatsApp, then text, then email as fall-backs). If none of
 * those can go, nudge the owner to remind them. Runs on the 15-minute job.
 */
export async function sendDueSubReminders(db: SupabaseClient, now = new Date()): Promise<{ reminded: number; owner: number }> {
  const run = { reminded: 0, owner: 0 };
  const until = new Date(now.getTime() + 16 * 3_600_000).toISOString();
  const { data, error } = await db
    .from("bookings")
    .select("id, business_id, starts_at, postcode, sub_name, sub_phone, sub_email, handoff_via, handoff_token, handoff_at, services(name)")
    .in("status", ["pending", "confirmed"])
    .eq("handoff_status", "accepted")
    .not("sub_name", "is", null)
    .is("sub_reminded_at", null)
    .gt("starts_at", now.toISOString())
    .lte("starts_at", until)
    .limit(300)
    .returns<SubRow[]>();
  if (error) throw new Error(`Loading job reminders failed: ${error.message}`);

  const businesses = new Map<string, Business | null>();
  for (const b of data ?? []) {
    if (!businesses.has(b.business_id)) {
      const { data: biz } = await db.from("businesses").select("*").eq("id", b.business_id).maybeSingle<Business>();
      businesses.set(b.business_id, biz ?? null);
    }
    const biz = businesses.get(b.business_id);
    if (!biz || !isSubReminderDue(b.starts_at, b.handoff_at, biz.timezone, now)) continue;
    const job = b.services?.name ?? "Job";
    const when = whenText(b.starts_at, biz.timezone, now);
    const link = `${env.appUrl()}/job/${b.handoff_token}`;
    const order = [b.handoff_via ?? "whatsapp", "whatsapp", "text", "email"].filter((v, i, a) => a.indexOf(v) === i);
    let how: string | null = null;
    for (const via of order) {
      if (via === "whatsapp" && b.sub_phone && (await sendJobTemplate(db, biz.id, b.sub_phone, "job_reminder", [b.sub_name, biz.name, `${job}, ${when}`, link]))) how = "whatsapp";
      else if (via === "text" && b.sub_phone && (await sendSms(b.sub_phone, `Hi ${b.sub_name}, a reminder of the job you're doing for ${biz.name}: ${job}, ${when}. Details: ${link}`))) how = "text";
      else if (
        via === "email" &&
        b.sub_email &&
        (await sendMail({
          to: b.sub_email,
          fromName: biz.owner_name || biz.name,
          subject: `Reminder: ${job}, ${when}`,
          heading: `Hi ${b.sub_name}, a reminder of your job`,
          lines: [`You're doing a job for ${biz.name}: ${job}, ${when}${b.postcode ? ` in ${b.postcode}` : ""}.`],
          button: { label: "See the job", url: link },
          footer: "You can reply to this email to reach them.",
        }))
      )
        how = "email";
      if (how) break;
    }
    if (!how) {
      await alertOwner(db, biz, {
        title: `Remind ${b.sub_name} about tomorrow`,
        body: `${b.sub_name} is doing ${job}, ${when}. We couldn't message them, so give them a nudge.`,
        url: "/app/diary",
        tag: `sub-reminder-${b.id}`,
      }).catch((err) => console.error("Sub reminder owner alert failed", err));
      run.owner++;
    } else run.reminded++;
    await db.from("bookings").update({ sub_reminded_at: new Date().toISOString() }).eq("id", b.id);
  }
  return run;
}

type CustomerRow = {
  id: string;
  business_id: string;
  customer_id: string | null;
  conversation_id: string | null;
  starts_at: string;
  customer_told: string | null;
  customers: { name: string | null; phone: string | null; wa_id: string | null; opted_out_at: string | null } | null;
  services: { name: string } | null;
};

/**
 * Tell the customer who's coming, on WhatsApp from the business's number:
 * a normal message if they've written in the last 24 hours, otherwise the
 * job_update template. Without a connected number it's left for the owner
 * ("manual"), and the diary offers a ready-made message.
 */
export async function tellCustomer(db: SupabaseClient, business: Business, bookingId: string, doer: string, now = new Date()): Promise<"sent" | "manual" | "off"> {
  const { data: b } = await db
    .from("bookings")
    .select("id, business_id, customer_id, conversation_id, starts_at, customer_told, customers(name, phone, wa_id, opted_out_at), services(name)")
    .eq("id", bookingId)
    .maybeSingle<CustomerRow>();
  if (!b || b.customer_told === "off") return "off";
  const mark = async (s: "sent" | "manual") => {
    await db.from("bookings").update({ customer_told: s }).eq("id", b.id);
    return s;
  };
  const waId = b.customers?.wa_id || (b.customers?.phone ? e164ToWaId(b.customers.phone) : null);
  if (!waId || b.customers?.opted_out_at) return mark("manual");
  const wa = await businessWhatsApp(db, business.id);
  if (!wa) return mark("manual");
  const update = customerUpdateText(doer, b.starts_at, business.timezone, now);
  const service = b.services?.name?.toLowerCase() ?? "booking";
  const name = b.customers?.name?.split(" ")[0] || "there";
  const text = `Hi ${name}, an update about your ${service} with ${business.name}: ${update} Reply here if you have any questions.`;
  try {
    let conversation: Conversation | null = null;
    if (b.conversation_id) {
      const { data } = await db.from("conversations").select("*").eq("id", b.conversation_id).maybeSingle<Conversation>();
      conversation = data ?? null;
    }
    let messageId: string | null;
    if (conversation && inServiceWindow(conversation, now)) messageId = await sendText(wa.account.phone_number_id, wa.token, waId, text);
    else {
      const params: [string, string, string, string] = [name, service, business.name, update];
      // With the business logo on top once Meta has approved that version, else the plain one.
      const logo = await logoVersion(db, business.id, "job_update");
      messageId = logo
        ? await sendTemplate(wa.account.phone_number_id, wa.token, waId, logo.name, logo.language, params, logo.link).catch(() => null)
        : null;
      if (!messageId) messageId = await sendJobTemplate(db, business.id, `+${waId}`, "job_update", params);
    }
    if (!messageId) return mark("manual");
    if (conversation) await recordOutbound(db, conversation, "system", text, { waMessageId: messageId === "sent" ? null : messageId, meta: { kind: "job_update", booking_id: b.id } });
    return mark("sent");
  } catch (err) {
    console.error("Customer update failed", b.id, err);
    return mark("manual");
  }
}

/** The ready-made WhatsApp message for the owner to send themselves. */
export function customerUpdateLink(phone: string | null, customerName: string | null, service: string, businessName: string, doer: string, startsAt: string, tz: string, now = new Date()): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (!digits) return null;
  const name = customerName?.split(" ")[0] || "there";
  const text = `Hi ${name}, an update about your ${service.toLowerCase()} with ${businessName}: ${customerUpdateText(doer, startsAt, tz, now)} Any questions, just reply.`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
