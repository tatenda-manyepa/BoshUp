"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner } from "@/lib/auth";
import { isAvatarId } from "@/lib/avatars";
import { RESERVED_SLUGS, SLUG_RE } from "@/lib/business-page";
import { checkPostcode, normalisePostcode } from "@/lib/geo";
import { hasPro } from "@/lib/plans";
import { createAdminClient } from "@/lib/supabase/admin";
import { saveConnection } from "@/lib/whatsapp/connection";
import { getNumberInfo, subscribeApp } from "@/lib/whatsapp/api";
import { applyBranding, LOGO_BUCKET } from "@/lib/whatsapp/branding";
import type { ActionResult } from "../actions";

const num = (min: number, max: number) => z.coerce.number().int().min(min).max(max);

const General = z.object({
  name: z.string().trim().min(2).max(80),
  owner_name: z.string().trim().max(60).optional(),
  agent_name: z.string().trim().min(2, "Give your assistant a name (2 to 20 letters).").max(20).regex(/^[\p{L}\p{N} .'!-]+$/u, "Keep your assistant's name to letters and numbers.").optional(),
  agent_avatar: z.string().refine(isAvatarId, "Pick one of the faces.").optional(),
  owner_mobile: z.string().trim().max(20).optional(),
  home_postcode: z.string().trim().max(10).optional(),
  trade: z.string().trim().max(200).optional(),
  work_mode: z.enum(["mobile", "premises", "both"]),
  travel_radius_miles: num(0, 200),
  buffer_minutes: num(0, 240),
  min_notice_hours: num(0, 336),
  max_days_ahead: num(1, 365),
  slot_step_minutes: z.coerce.number().refine((v) => [15, 30, 60].includes(v)),
  booking_mode: z.enum(["approve", "auto"]),
  agent_enabled: z.preprocess((v) => v === "on", z.boolean()),
  owner_whatsapp_chat: z.preprocess((v) => v === "on", z.boolean()),
  faqs: z.string().max(4000).optional(),
  cancellation_policy: z.string().max(1000).optional(),
});

export async function saveGeneral(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase, business } = await requireOwner();
  const parsed = General.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const g = parsed.data;

  let mobile: string | null = null;
  if (g.owner_mobile) {
    const d = g.owner_mobile.replace(/[^\d+]/g, "");
    mobile = d.startsWith("+") ? d : d.startsWith("07") && d.length === 11 ? `+44${d.slice(1)}` : null;
    if (!mobile) return { ok: false, error: "Mobile should look like 07… or +44…" };
  }

  const update: Record<string, unknown> = {
    name: g.name,
    owner_name: g.owner_name || null,
    ...(g.agent_name ? { agent_name: g.agent_name } : {}),
    ...(g.agent_avatar ? { agent_avatar: g.agent_avatar } : {}),
    owner_mobile: mobile,
    trade: g.trade || null,
    work_mode: g.work_mode,
    travel_radius_miles: g.work_mode === "premises" ? 0 : g.travel_radius_miles,
    buffer_minutes: g.buffer_minutes,
    min_notice_hours: g.min_notice_hours,
    max_days_ahead: g.max_days_ahead,
    slot_step_minutes: g.slot_step_minutes,
    booking_mode: g.booking_mode,
    agent_enabled: g.agent_enabled,
    owner_whatsapp_chat: g.owner_whatsapp_chat,
    faqs: g.faqs || null,
    cancellation_policy: g.cancellation_policy || null,
  };
  if (g.home_postcode) {
    const pc = normalisePostcode(g.home_postcode);
    if (!pc) return { ok: false, error: "That postcode doesn't look right." };
    if (pc !== business.home_postcode || business.home_lat == null) {
      const found = await checkPostcode(pc);
      if (found.status === "not_found") return { ok: false, error: `We can't find ${pc}. Check your postcode and try again.` };
      const ok = found.status === "found";
      Object.assign(update, { home_postcode: ok ? found.postcode : pc, home_lat: ok ? found.lat : null, home_lng: ok ? found.lng : null });
    }
  } else {
    return { ok: false, error: g.work_mode !== "premises" ? `Add your base postcode so ${business.agent_name || "Jo"} knows which areas you cover.` : "Add your business postcode." };
  }
  if (g.work_mode !== "premises" && g.travel_radius_miles < 1) return { ok: false, error: "Set how far you'll travel (at least 1 mile)." };
  const { error } = await supabase.from("businesses").update(update).eq("id", business.id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/app", "layout");
  return { ok: true, message: "Saved." };
}

const lines = (v: string | undefined, max: number) =>
  (v ?? "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, max);

const Automations = z.object({
  reminders_enabled: z.preprocess((v) => v === "on", z.boolean()),
  checklist_enabled: z.preprocess((v) => v === "on", z.boolean()),
  feedback_enabled: z.preprocess((v) => v === "on", z.boolean()),
  aftercare_enabled: z.preprocess((v) => v === "on", z.boolean()),
  reminder_note: z.string().max(300).optional(),
  job_checklist: z.string().max(2000).optional(),
  feedback_questions: z.string().max(600).optional(),
  aftercare_message: z.string().max(1000).optional(),
  google_review_url: z.union([z.literal(""), z.string().trim().url("That review link doesn't look right. It should start with https://").max(300)]).optional(),
});

/** Settings > Automations: what BoshUp! sends, and the words it uses. */
export async function saveAutomations(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase, business } = await requireOwner();
  const parsed = Automations.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const a = parsed.data;
  // Starter only sees reminders here: save just those, so the words and switches for the Pro ones are kept.
  if (!hasPro(business)) {
    const { error } = await supabase
      .from("businesses")
      .update({ reminders_enabled: a.reminders_enabled, reminder_note: (a.reminder_note ?? "").trim() })
      .eq("id", business.id);
    if (error) return { ok: false, error: error.message };
    revalidatePath("/app/settings/automations");
    return { ok: true, message: "Saved." };
  }
  const feedback = lines(a.feedback_questions, 3);
  if (a.feedback_enabled && !feedback.length) return { ok: false, error: "Add at least one feedback question, or switch feedback off." };
  const { error } = await supabase
    .from("businesses")
    .update({
      reminders_enabled: a.reminders_enabled,
      checklist_enabled: a.checklist_enabled,
      feedback_enabled: a.feedback_enabled,
      aftercare_enabled: a.aftercare_enabled,
      reminder_note: (a.reminder_note ?? "").trim(),
      job_checklist: lines(a.job_checklist, 20),
      feedback_questions: feedback,
      aftercare_message: (a.aftercare_message ?? "").trim(),
      google_review_url: a.google_review_url?.startsWith("https://") ? a.google_review_url : null,
    })
    .eq("id", business.id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/app/settings/automations");
  return { ok: true, message: "Saved." };
}

/** Put all the words back to the trade's defaults (switches stay as they are). */
export async function resetAutomationWords(): Promise<ActionResult> {
  const { supabase, business } = await requireOwner();
  const { error } = await supabase
    .from("businesses")
    .update(hasPro(business) ? { reminder_note: null, job_checklist: null, feedback_questions: null, aftercare_message: null } : { reminder_note: null })
    .eq("id", business.id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/app/settings/automations");
  return { ok: true, message: "Back to the words for your trade." };
}

const ServiceForm = z.object({
  id: z.string().uuid().optional().or(z.literal("")),
  name: z.string().trim().min(1, "Name the service.").max(80),
  description: z.string().trim().max(500).optional(),
  duration_minutes: num(5, 1440),
  price_from: z.string().optional(),
  price_to: z.string().optional(),
  price_note: z.string().trim().max(60).optional(),
  deposit: z.string().optional(),
  upfront: z.enum(["none", "deposit", "full"]).optional(),
  questions: z.string().max(1000).optional(),
  location: z.enum(["any", "customer", "business"]).optional().default("any"),
  trade: z.string().trim().max(60).optional(),
  typical_cost: z.string().optional(),
});

const pence = (v?: string) => (v == null || v.trim() === "" ? null : Math.round(Number(v) * 100));

export async function saveService(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase, business } = await requireOwner();
  const parsed = ServiceForm.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const s = parsed.data;
  const row = {
    business_id: business.id,
    name: s.name,
    description: s.description || null,
    duration_minutes: s.duration_minutes,
    price_from_pence: pence(s.price_from),
    price_to_pence: pence(s.price_to),
    price_note: s.price_note || null,
    deposit_pence: 0,
    pay_in_full: false,
    questions: (s.questions ?? "").split("\n").map((q) => q.trim()).filter(Boolean),
    location: s.location,
    trade: s.trade || null,
    typical_cost_pence: pence(s.typical_cost),
  };
  // Payment when booking: nothing, a deposit, or the whole (fixed) price. Older forms only send "deposit".
  const upfront = s.upfront ?? ((pence(s.deposit) ?? 0) > 0 ? "deposit" : "none");
  if (upfront === "deposit") row.deposit_pence = pence(s.deposit) ?? 0;
  if (upfront === "full") {
    if (!row.price_from_pence || (row.price_to_pence != null && row.price_to_pence !== row.price_from_pence)) {
      return { ok: false, error: "To take the full price when booking, set one fixed price (leave \"up to\" empty)." };
    }
    row.deposit_pence = row.price_from_pence;
    row.pay_in_full = true;
  }
  if ([row.price_from_pence, row.price_to_pence, row.deposit_pence, row.typical_cost_pence].some((v) => v != null && (Number.isNaN(v) || v < 0))) {
    return { ok: false, error: "Prices must be numbers." };
  }
  if (upfront === "deposit" && row.deposit_pence < 30) return { ok: false, error: "A deposit needs to be at least 30p." };
  const { error } = s.id
    ? await supabase.from("services").update(row).eq("id", s.id)
    : await supabase.from("services").insert({ ...row, sort: 999 });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/app/settings/services");
  return { ok: true, message: s.id ? "Service updated." : "Service added." };
}

export async function archiveService(id: string): Promise<ActionResult> {
  const { supabase } = await requireOwner();
  await supabase.from("services").update({ active: false }).eq("id", id);
  revalidatePath("/app/settings/services");
  return { ok: true };
}

const HoursForm = z.array(
  z.object({ weekday: z.number().int().min(1).max(7), start: z.string().regex(/^\d{2}:\d{2}/), end: z.string().regex(/^\d{2}:\d{2}/) }),
);

export async function saveHours(rows: z.input<typeof HoursForm>): Promise<ActionResult> {
  const { supabase, business } = await requireOwner();
  const parsed = HoursForm.safeParse(rows);
  if (!parsed.success) return { ok: false, error: "Check the times." };
  if (parsed.data.some((r) => r.end.slice(0, 5) <= r.start.slice(0, 5))) return { ok: false, error: "Each finish time must be after its start time." };
  const del = await supabase.from("working_hours").delete().eq("business_id", business.id);
  if (del.error) return { ok: false, error: del.error.message };
  if (parsed.data.length) {
    const { error } = await supabase
      .from("working_hours")
      .insert(parsed.data.map((r) => ({ business_id: business.id, weekday: r.weekday, start_time: r.start, end_time: r.end })));
    if (error) return { ok: false, error: error.message };
  }
  revalidatePath("/app/settings/hours");
  return { ok: true, message: "Hours saved." };
}

export async function addTimeOff(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase, business } = await requireOwner();
  const from = String(form.get("from") ?? "");
  const to = String(form.get("to") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from) return { ok: false, error: "Pick a start and end date." };
  const { DateTime } = await import("luxon");
  const starts = DateTime.fromISO(from, { zone: business.timezone }).startOf("day");
  const ends = DateTime.fromISO(to, { zone: business.timezone }).endOf("day");
  const { error } = await supabase.from("time_off").insert({
    business_id: business.id,
    starts_at: starts.toUTC().toISO(),
    ends_at: ends.toUTC().toISO(),
    reason: String(form.get("reason") ?? "") || null,
  });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/app/settings/hours");
  return { ok: true, message: `Time off added. ${business.agent_name || "Jo"} won't offer those days.` };
}

export async function removeTimeOff(id: string): Promise<ActionResult> {
  const { supabase } = await requireOwner();
  await supabase.from("time_off").delete().eq("id", id);
  revalidatePath("/app/settings/hours");
  return { ok: true };
}

/** Developer/test route: connect a number using IDs and a token from Meta's dashboard. */
export async function connectManually(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { business } = await requireOwner();
  const phoneNumberId = String(form.get("phone_number_id") ?? "").trim();
  const wabaId = String(form.get("waba_id") ?? "").trim();
  const token = String(form.get("token") ?? "").trim();
  if (!/^\d+$/.test(phoneNumberId) || !/^\d+$/.test(wabaId) || token.length < 20) {
    return { ok: false, error: "Add the phone number ID, WhatsApp Business Account ID and an access token." };
  }
  try {
    await subscribeApp(wabaId, token);
    const info = await getNumberInfo(phoneNumberId, token);
    await saveConnection(business.id, { waba_id: wabaId, phone_number_id: phoneNumberId, token, coexistence: false, ...info });
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Couldn't connect." };
  }
  revalidatePath("/app", "layout");
  return { ok: true, message: "Connected." };
}

export async function disconnectWhatsApp(): Promise<ActionResult> {
  const { business } = await requireOwner();
  const db = createAdminClient();
  await db.from("whatsapp_secrets").delete().eq("business_id", business.id);
  await db.from("whatsapp_accounts").delete().eq("business_id", business.id);
  revalidatePath("/app", "layout");
  return { ok: true };
}

// ---- The business's look on WhatsApp (logo, welcome card) ------------------

const LOGO_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png" };

/**
 * Save the business logo (the page squares and shrinks it first) and put it
 * on WhatsApp: profile photo now, and on reminders once Meta approves.
 */
export async function uploadLogo(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { business } = await requireOwner();
  const file = form.get("logo");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a picture of your logo." };
  const ext = LOGO_TYPES[file.type];
  if (!ext) return { ok: false, error: "Use a JPG or PNG picture." };
  if (file.size > 5 * 1024 * 1024) return { ok: false, error: "That picture is too big (5 MB at most)." };

  const db = createAdminClient();
  const path = `${business.id}/logo-${Date.now()}.${ext}`;
  const { error } = await db.storage.from(LOGO_BUCKET).upload(path, await file.arrayBuffer(), { contentType: file.type, upsert: false });
  if (error) return { ok: false, error: `Couldn't save the logo: ${error.message}` };
  const old = business.logo_path;
  await db.from("businesses").update({ logo_path: path, logo_updated_at: new Date().toISOString() }).eq("id", business.id);
  if (old && old !== path) await db.storage.from(LOGO_BUCKET).remove([old]);

  const photo = await applyBranding(db, business.id);
  revalidatePath("/app/settings/whatsapp");
  if (photo === "SET") return { ok: true, message: "Logo saved. It's now your WhatsApp profile photo." };
  if (photo) return { ok: true, message: "Logo saved. WhatsApp didn't take it as the profile photo yet; see below." };
  return { ok: true, message: "Logo saved. It goes on your WhatsApp once your number is connected." };
}

export async function removeLogo(): Promise<ActionResult> {
  const { business } = await requireOwner();
  const db = createAdminClient();
  if (business.logo_path) await db.storage.from(LOGO_BUCKET).remove([business.logo_path]);
  await db.from("businesses").update({ logo_path: null, logo_updated_at: new Date().toISOString() }).eq("id", business.id);
  revalidatePath("/app/settings/whatsapp");
  return { ok: true, message: "Logo removed. Your WhatsApp profile photo stays as it is until you add a new one." };
}

export async function setWelcomeCard(on: boolean): Promise<ActionResult> {
  const { supabase, business } = await requireOwner();
  const { error } = await supabase.from("businesses").update({ wa_welcome_card: on }).eq("id", business.id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/app/settings/whatsapp");
  return { ok: true };
}

const PageForm = z.object({
  slug: z.string().trim().toLowerCase().min(3, "Use at least 3 letters for your page address.").max(50, "Keep the address under 50 characters.").regex(SLUG_RE, "Use only letters, numbers and single dashes, e.g. daves-plumbing."),
  page_intro: z.string().trim().max(400, "Keep the intro under 400 characters.").optional(),
  page_enabled: z.string().optional(),
});

/** The business's public page: its address, a short intro, and on or off. */
export async function savePage(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase, business } = await requireOwner();
  const parsed = PageForm.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const p = parsed.data;
  if (RESERVED_SLUGS.has(p.slug)) return { ok: false, error: "That address is reserved. Try another." };
  const { error } = await supabase
    .from("businesses")
    .update({ slug: p.slug, page_intro: p.page_intro || null, page_enabled: p.page_enabled === "on" })
    .eq("id", business.id);
  if (error) return { ok: false, error: error.code === "23505" ? "Another business already has that address. Try another." : error.message };
  revalidatePath("/app/settings");
  revalidatePath(`/b/${p.slug}`);
  return { ok: true, message: "Your booking page is saved." };
}
