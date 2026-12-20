import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureHandoffTemplate } from "./handoff-template";
import { ensureReminderTemplate } from "./reminder-template";
import { applyBranding } from "./branding";

/** Store a business's WhatsApp number and its access token (token kept server-side only). */
export async function saveConnection(
  businessId: string,
  c: { waba_id: string | null; phone_number_id: string; token: string; coexistence: boolean; display_phone_number?: string; verified_name?: string },
) {
  const db = createAdminClient();
  const { error } = await db.from("whatsapp_accounts").upsert({
    business_id: businessId,
    waba_id: c.waba_id,
    phone_number_id: c.phone_number_id,
    display_phone: c.display_phone_number ?? null,
    verified_name: c.verified_name ?? null,
    coexistence: c.coexistence,
    status: "connected",
    last_error: null,
    connected_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.code === "23505" ? "That number is already connected to another BoshUp! account." : error.message);
  await db.from("whatsapp_secrets").upsert({ business_id: businessId, access_token: c.token, updated_at: new Date().toISOString() });
  // Reminders outside WhatsApp's 24-hour window need an approved template on this account.
  await ensureReminderTemplate(db, businessId, c.waba_id, c.token);
  // Jobs passed to people outside BoshUp! go out on WhatsApp with this one.
  await ensureHandoffTemplate(db, businessId, c.waba_id, c.token);
  // Their logo as the profile photo, and on reminders/updates (if they've added one).
  await applyBranding(db, businessId);
}
