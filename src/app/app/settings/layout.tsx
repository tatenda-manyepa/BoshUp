import Link from "next/link";
import { PageHeader } from "@/components/ui";

const TABS = [
  { href: "/app/settings", label: "Business" },
  { href: "/app/settings/services", label: "Services" },
  { href: "/app/settings/hours", label: "Hours & time off" },
  { href: "/app/settings/whatsapp", label: "WhatsApp" },
];

export default function SettingsLayout({ children }: LayoutProps<"/app/settings">) {
  return (
    <>
      <PageHeader title="Settings" subtitle="What BoshUp! knows about your business." />
      <nav className="mb-6 flex flex-wrap gap-2" aria-label="Settings">
        {TABS.map((t) => (
          <Link key={t.href} href={t.href} className="btn-secondary px-3 py-1.5">{t.label}</Link>
        ))}
      </nav>
      {children}
    </>
  );
}
