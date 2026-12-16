import { PageHeader } from "@/components/ui";
import { SettingsTabs } from "./tabs";

export default function SettingsLayout({ children }: LayoutProps<"/app/settings">) {
  return (
    <>
      <PageHeader title="Settings" subtitle="What BoshUp! knows about your business." />
      <SettingsTabs />
      {children}
    </>
  );
}
