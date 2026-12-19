import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { inServiceWindow } from "@/lib/conversations";
import { whatsappSwitchedOff } from "@/lib/plans";
import type { Business } from "@/lib/types";
import { e164ToWaId, sendText } from "@/lib/whatsapp/api";
import { notifyOwner } from "@/lib/whatsapp/notify";
import { oneLine } from "@/lib/job-message-rules";

/**
 * Message the owner from Jo. While the owner has messaged their business
 * number in the last 24 hours, WhatsApp allows the full text; otherwise it
 * goes as the approved owner alert template, on one line. Either way it's also
 * saved to their chat with Jo in the app.
 */
export async function sendToOwner(db: SupabaseClient, business: Business, text: string, now = new Date()): Promise<"whatsapp" | "template" | "app_only"> {
  await db.from("jo_messages").insert({ business_id: business.id, user_id: business.owner_id, role: "assistant", body: text });
  if (!business.owner_mobile || whatsappSwitchedOff(business)) return "app_only";

  if (inServiceWindow({ last_inbound_at: business.owner_wa_last_inbound_at ?? null }, now)) {
    const [{ data: account }, { data: secret }] = await Promise.all([
      db.from("whatsapp_accounts").select("phone_number_id, status").eq("business_id", business.id).maybeSingle(),
      db.from("whatsapp_secrets").select("access_token").eq("business_id", business.id).maybeSingle(),
    ]);
    if (account?.status === "connected" && secret) {
      try {
        await sendText(account.phone_number_id, secret.access_token, e164ToWaId(business.owner_mobile), text);
        return "whatsapp";
      } catch (err) {
        console.error("Owner message failed, trying the alert template", err);
      }
    }
  }
  return (await notifyOwner(db, business, oneLine(text))) ? "template" : "app_only";
}
