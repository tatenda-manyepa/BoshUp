import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import type { Business } from "@/lib/types";
import { e164ToWaId, sendTemplate } from "./api";

/**
 * Tell the owner something needs them (a booking to approve, a handover).
 * Everything also shows in the app; this WhatsApp alert is a bonus that needs
 * an approved utility template (WHATSAPP_OWNER_TEMPLATE) with one {{1}} body
 * variable, plus the owner's mobile and a connected number.
 */
export async function notifyOwner(db: SupabaseClient, business: Business, text: string): Promise<boolean> {
  const template = env.ownerTemplate();
  if (!template || !business.owner_mobile) return false;
  const [{ data: account }, { data: secret }] = await Promise.all([
    db.from("whatsapp_accounts").select("phone_number_id, status").eq("business_id", business.id).maybeSingle(),
    db.from("whatsapp_secrets").select("access_token").eq("business_id", business.id).maybeSingle(),
  ]);
  if (!account || account.status !== "connected" || !secret) return false;
  try {
    await sendTemplate(
      account.phone_number_id,
      secret.access_token,
      e164ToWaId(business.owner_mobile),
      template,
      env.ownerTemplateLang(),
      [text],
    );
    return true;
  } catch (err) {
    console.error("Owner alert failed", err);
    return false;
  }
}
