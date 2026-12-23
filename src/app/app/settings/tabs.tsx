"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/app/settings", label: "Business" },
  { href: "/app/settings/services", label: "Services" },
  { href: "/app/settings/quotes", label: "Quotes" },
  { href: "/app/settings/hours", label: "Hours & time off" },
  { href: "/app/settings/automations", label: "Automations" },
  { href: "/app/settings/team", label: "Team" },
  { href: "/app/settings/whatsapp", label: "WhatsApp" },
  { href: "/app/settings/calls", label: "Calls" },
  { href: "/app/settings/card", label: "Business card" },
  { href: "/app/settings/billing", label: "Plan & billing" },
  { href: "/app/try", label: "Practise with {name}" },
];

export function SettingsTabs({ assistant = "Jo" }: { assistant?: string }) {
  const path = usePathname();
  return (
    <nav className="mb-6 flex flex-wrap gap-2" aria-label="Settings">
      {TABS.map((t) => {
        const on = t.href === "/app/settings" ? path === t.href : path.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={on ? "page" : undefined}
            className={on ? "btn-navy px-3 py-1.5" : "btn-secondary px-3 py-1.5"}
          >
            {t.label.replace("{name}", assistant)}
          </Link>
        );
      })}
    </nav>
  );
}
