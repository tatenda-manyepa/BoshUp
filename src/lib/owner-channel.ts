import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { inServiceWindow } from "@/lib/conversations";
import { whatsappSwitchedOff } from "@/lib/plans";
import type { Business } from "@/lib/types";
import { e164ToWaId, sendText } from "@/lib/whatsapp/api";
import { notifyOwner } from "@/lib/whatsapp/notify";
import { oneLine } from "@/lib/job-message-rules";
import { pushToUsers } from "./push";

/**
 * A longer message for the owner from Jo (e.g. the pre-job checklist). It's
 * saved to their chat with Jo in the app, and a phone notification opens it.
 * WhatsApp is only used if the owner switched on texting their business
 * number (and texted it in the last 24 hours), or as the alert template when
 * no phone has app alerts on.
 */
export async function sendToOwner(
  db: SupabaseClient,
  business: Business,
  text: string,
  opts: { title: string; summary: string },
  now = new Date(),
): Promise<"push" | "whatsapp" | "template" | "app_only"> {
  await db.from("jo_messages").insert({ business_id: business.id, user_id: business.owner_id, role: "assistant", body: text });

  if (business.owner_whatsapp_chat && business.owner_mobile && !whatsappSwitchedOff(business) && inServiceWindow({ last_inbound_at: business.owner_wa_last_inbound_at ?? null }, now)) {
    const [{ data: account }, { data: secret }] = await Promise.all([
      db.from("whatsapp_accounts").select("phone_number_id, status").eq("business_id", business.id).maybeSingle(),
      db.from("whatsapp_secrets").select("access_token").eq("business_id", business.id).maybeSingle(),
    ]);
    if (account?.status === "connected" && secret) {
      try {
        await sendText(account.phone_number_id, secret.access_token, e164ToWaId(business.owner_mobile), text);
        return "whatsapp";
      } catch (err) {
        console.error("Owner WhatsApp message failed", err);
      }
    }
  }

  if ((await pushToUsers(db, business.id, [business.owner_id], { title: opts.title, body: opts.summary, url: "/app?jo=open", tag: "checklist" })) > 0) return "push";
  if (whatsappSwitchedOff(business)) return "app_only";
  return (await notifyOwner(db, business, oneLine(text))) ? "template" : "app_only";
}
