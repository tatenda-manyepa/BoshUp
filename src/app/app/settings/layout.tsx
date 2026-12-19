import { PageHeader } from "@/components/ui";
import { requireOwner } from "@/lib/auth";
import { SettingsTabs } from "./tabs";

export default async function SettingsLayout({ children }: LayoutProps<"/app/settings">) {
  // Settings are the owner's; team members go back to Today.
  const { business } = await requireOwner();
  const name = business.agent_name || "Jo";
  return (
    <>
      <PageHeader title="Settings" subtitle={`What ${name}, your assistant, knows about your business. You can rename them under Business.`} />
      <SettingsTabs assistant={name} />
      {children}
    </>
  );
}
