import type { Metadata } from "next";
import { DateTime } from "luxon";
import { PageHeader } from "@/components/ui";
import { requireBusiness } from "@/lib/auth";
import { initials } from "@/lib/format";
import { cardUrl, logoUrl } from "@/lib/whatsapp/branding";
import { SettingsTabs } from "../settings/tabs";
import { TestChat } from "./test-chat";

export const metadata: Metadata = { title: "Practise" };

export default async function TryPage() {
  const { supabase, business, userId, isOwner } = await requireBusiness();
  const sessionId = `test-${userId.slice(0, 8)}-${business.id.slice(0, 8)}`;
  const { data: conversation } = await supabase
    .from("conversations")
    .select("id")
    .eq("business_id", business.id)
    .eq("channel", "test")
    .eq("external_id", sessionId)
    .maybeSingle();
  const { data: messages } = conversation
    ? await supabase.from("messages").select("id, direction, body, author, meta, created_at").eq("conversation_id", conversation.id).order("created_at")
    : { data: [] };

  // What a real customer sees at the top of the chat: the name WhatsApp has approved, or the business name until then.
  const { data: account } = await supabase.from("whatsapp_accounts").select("verified_name").eq("business_id", business.id).maybeSingle<{ verified_name: string | null }>();
  const assistant = business.agent_name || "Jo";

  return (
    <>
      <PageHeader
        eyebrow="Settings"
        title={`Practise with ${assistant}`}
        subtitle={`Chat as a customer would, before you connect WhatsApp. ${assistant} uses your real services, hours and diary. Test bookings are marked Test and cleared when you start again.`}
      />
      <SettingsTabs assistant={assistant} />
      <TestChat
        assistant={assistant}
        sessionId={sessionId}
        messages={(messages ?? []).map((m) => ({ ...m, time: DateTime.fromISO(m.created_at, { zone: business.timezone }).toFormat("HH:mm") }))}
        name={account?.verified_name || business.name}
        logo={logoUrl(business)}
        card={business.wa_welcome_card === false ? null : cardUrl(business).replace(/^https?:\/\/[^/]+/, "")}
        initials={initials(account?.verified_name || business.name)}
        isOwner={isOwner}
      />
    </>
  );
}
