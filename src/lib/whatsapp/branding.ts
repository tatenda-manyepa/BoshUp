import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import type { Business } from "@/lib/types";
import { createTemplate, findTemplate, GraphError, setProfilePhoto, uploadForHandle } from "./api";
import { JOB_TEMPLATES } from "./handoff-template";
import { REMINDER_TEMPLATE_BODY, REMINDER_TEMPLATE_EXAMPLE, reminderTemplateName } from "./reminder-template";

export const LOGO_BUCKET = "business-logos";

type Branded = Pick<Business, "id" | "name" | "logo_path" | "logo_updated_at"> & Partial<Pick<Business, "trade" | "agent_name">>;

/** Public link to the business logo (WhatsApp fetches it), or null. */
export function logoUrl(b: Pick<Business, "logo_path">): string | null {
  if (!b.logo_path) return null;
  return `${env.supabaseUrl()}/storage/v1/object/public/${LOGO_BUCKET}/${b.logo_path}`;
}

/** Small, stable fingerprint so WhatsApp fetches a new card when the details change. */
function version(parts: (string | null | undefined)[]): string {
  let h = 0;
  for (const ch of parts.join("|")) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return (h >>> 0).toString(36);
}

/** The branded welcome card (a PNG made by /api/whatsapp/card/[id]). */
export function cardUrl(b: Branded): string {
  return `${env.appUrl()}/api/whatsapp/card/${b.id}?v=${version([b.name, b.trade, b.agent_name, b.logo_path])}`;
}

/** Copies of the customer-facing templates with the logo as a picture header. */
type LogoBase = "reminder" | "job_update";
function logoTemplate(base: LogoBase) {
  return base === "reminder"
    ? { name: `${reminderTemplateName()}_logo`, language: env.reminderTemplateLang(), body: REMINDER_TEMPLATE_BODY, example: [...REMINDER_TEMPLATE_EXAMPLE] }
    : { name: "job_update_logo", language: "en_GB", body: JOB_TEMPLATES.job_update.body, example: [...JOB_TEMPLATES.job_update.example] };
}

async function connected(db: SupabaseClient, businessId: string) {
  const [{ data: account }, { data: secret }] = await Promise.all([
    db.from("whatsapp_accounts").select("phone_number_id, waba_id, status, template_statuses").eq("business_id", businessId).maybeSingle<{ phone_number_id: string; waba_id: string | null; status: string; template_statuses: Record<string, string> | null }>(),
    db.from("whatsapp_secrets").select("access_token").eq("business_id", businessId).maybeSingle<{ access_token: string }>(),
  ]);
  if (!account || account.status !== "connected" || !secret) return null;
  return { account, token: secret.access_token };
}

const errorText = (err: unknown) => (err instanceof GraphError ? `ERROR: ${err.message}` : "ERROR").slice(0, 200);

/**
 * Put the business logo on its WhatsApp: the profile photo customers see, and
 * the picture-header copies of the reminder and update templates (Meta reviews
 * those, usually within minutes). Runs when the logo changes and when a number
 * connects. Never throws; returns what happened to the profile photo.
 */
export async function applyBranding(db: SupabaseClient, businessId: string): Promise<string | null> {
  const { data: business } = await db.from("businesses").select("id, logo_path").eq("id", businessId).maybeSingle<Pick<Business, "id" | "logo_path">>();
  if (!business?.logo_path) return null;
  const wa = await connected(db, businessId);
  if (!wa) return null;

  let photo: string;
  let handle: string | null = null;
  try {
    const { data: file, error } = await db.storage.from(LOGO_BUCKET).download(business.logo_path);
    if (error || !file) throw new Error(error?.message ?? "Logo not found");
    const type = file.type === "image/png" ? "image/png" : "image/jpeg";
    handle = await uploadForHandle(await file.arrayBuffer(), type, business.logo_path.split("/").pop() ?? "logo.jpg", wa.token);
    await setProfilePhoto(wa.account.phone_number_id, wa.token, handle);
    photo = "SET";
  } catch (err) {
    console.error("WhatsApp profile photo failed", businessId, err);
    photo = err instanceof GraphError ? errorText(err) : `ERROR: ${err instanceof Error ? err.message : "upload failed"}`.slice(0, 200);
  }
  await db.from("whatsapp_accounts").update({ profile_photo_status: photo }).eq("business_id", businessId);

  // Templates with the logo: created once per account (later logos are sent by link, so no re-review).
  if (handle && wa.account.waba_id) {
    const known = { ...(wa.account.template_statuses ?? {}) };
    for (const base of ["reminder", "job_update"] as LogoBase[]) {
      const t = logoTemplate(base);
      if (known[t.name] && !known[t.name].startsWith("ERROR")) continue;
      try {
        const existing = await findTemplate(wa.account.waba_id, wa.token, t.name, t.language);
        known[t.name] = existing
          ? existing.status ?? "PENDING"
          : (await createTemplate(wa.account.waba_id, wa.token, { name: t.name, language: t.language, category: "UTILITY", body: t.body, example: t.example, headerImageHandle: handle })).status ?? "PENDING";
      } catch (err) {
        console.error("Logo template set-up failed", t.name, businessId, err);
        known[t.name] = errorText(err);
      }
    }
    await db.from("whatsapp_accounts").update({ template_statuses: known }).eq("business_id", businessId);
  }
  return photo;
}

/**
 * The logo version of a template, when the business has a logo and Meta has
 * approved it on their account: { name, language, link }. Otherwise null, and
 * the caller sends the plain one.
 */
export async function logoVersion(db: SupabaseClient, businessId: string, base: LogoBase): Promise<{ name: string; language: string; link: string } | null> {
  try {
    const { data: business } = await db.from("businesses").select("logo_path").eq("id", businessId).maybeSingle<Pick<Business, "logo_path">>();
    const link = business ? logoUrl(business) : null;
    if (!link) return null;
    const wa = await connected(db, businessId);
    if (!wa) return null;
    const t = logoTemplate(base);
    const known = { ...(wa.account.template_statuses ?? {}) };
    let status = known[t.name];
    if (status && status !== "APPROVED" && !status.startsWith("ERROR") && status !== "REJECTED" && wa.account.waba_id) {
      const found = await findTemplate(wa.account.waba_id, wa.token, t.name, t.language);
      status = found?.status ?? status;
      if (status !== known[t.name]) {
        known[t.name] = status;
        await db.from("whatsapp_accounts").update({ template_statuses: known }).eq("business_id", businessId);
      }
    }
    return status === "APPROVED" ? { name: t.name, language: t.language, link } : null;
  } catch (err) {
    console.error("Logo template check failed", businessId, err);
    return null;
  }
}
