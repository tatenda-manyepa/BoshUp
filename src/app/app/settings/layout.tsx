import { PageHeader } from "@/components/ui";
import { requireBusiness } from "@/lib/auth";
import { SettingsTabs } from "./tabs";

export default async function SettingsLayout({ children }: LayoutProps<"/app/settings">) {
  const { business } = await requireBusiness();
  const name = business.agent_name || "Jo";
  return (
    <>
      <PageHeader title="Settings" subtitle={`What ${name}, your assistant, knows about your business. You can rename them under Business.`} />
      <SettingsTabs assistant={name} />
      {children}
    </>
  );
}
