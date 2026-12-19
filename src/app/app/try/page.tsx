import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { requireBusiness } from "@/lib/auth";
import { SettingsTabs } from "../settings/tabs";
import { TestChat } from "./test-chat";

export const metadata: Metadata = { title: "Practise with Jo" };

export default async function TryPage() {
  const { supabase, business, userId } = await requireBusiness();
  const sessionId = `test-${userId.slice(0, 8)}-${business.id.slice(0, 8)}`;
  const { data: conversation } = await supabase
    .from("conversations")
    .select("id")
    .eq("business_id", business.id)
    .eq("channel", "test")
    .eq("external_id", sessionId)
    .maybeSingle();
  const { data: messages } = conversation
    ? await supabase.from("messages").select("id, direction, body, author").eq("conversation_id", conversation.id).order("created_at")
    : { data: [] };

  return (
    <>
      <PageHeader
        eyebrow="Settings"
        title={`Practise with ${business.agent_name || "Jo"}`}
        subtitle={`Chat as a customer would, before you connect WhatsApp. ${business.agent_name || "Jo"} uses your real services, hours and diary. Test bookings are marked Test and cleared when you start again.`}
      />
      <SettingsTabs />
      <TestChat assistant={business.agent_name || "Jo"} sessionId={sessionId} messages={(messages ?? []) as never} businessName={business.name} />
    </>
  );
}
