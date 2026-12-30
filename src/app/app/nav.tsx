"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

/** Four screens, never more. Settings sits behind the gear; features live inside these screens. */
const LINKS = [
  { href: "/app", label: "Today", icon: "M3 12l9-8 9 8M5 10v10h14V10", also: [] as string[] },
  { href: "/app/inbox", label: "Inbox", icon: "M4 5h16v11H8l-4 4z", also: ["/app/customers", "/app/quotes", "/app/find-work"] },
  { href: "/app/diary", label: "Diary", icon: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4", also: [] },
  { href: "/app/money", label: "Money", icon: "M3 7h18v10H3zM12 15a3 3 0 100-6 3 3 0 000 6zM6 10v.01M18 14v.01", also: [] },
];

const GEAR =
  "M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z";

function Icon({ d, className = "h-5 w-5" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

export function Nav({ needsYou, staff = false }: { needsYou: number; staff?: boolean }) {
  const path = usePathname();
  // Team members don't see Money (the owner's takings).
  const links = staff ? LINKS.filter((l) => l.href !== "/app/money") : LINKS;
  const active = (l: (typeof LINKS)[number]) => (l.href === "/app" ? path === "/app" : [l.href, ...l.also].some((h) => path.startsWith(h)));
  return (
    <>
      <nav className="hidden flex-col gap-1 md:flex" aria-label="Main">
        {links.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active(l) ? "page" : undefined}
            className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition duration-300 ${active(l) ? "bg-sun-500 text-ink shadow-[0_10px_24px_-12px_rgba(255,212,59,0.8)]" : "text-white/70 hover:translate-x-0.5 hover:bg-white/10 hover:text-white"}`}
          >
            <Icon d={l.icon} />
            {l.label}
            {l.href === "/app" && needsYou > 0 && <span className="ml-auto rounded-full bg-red-500 px-2 text-xs font-bold text-white">{needsYou}</span>}
          </Link>
        ))}
      </nav>
      <nav className={`fixed inset-x-3 bottom-3 z-20 grid ${staff ? "grid-cols-3" : "grid-cols-4"} rounded-[20px] bg-brand-700/95 p-1 shadow-[0_20px_40px_-16px_rgba(6,15,31,0.6)] backdrop-blur md:hidden`} aria-label="Main">
        {links.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active(l) ? "page" : undefined}
            className={`relative flex flex-col items-center gap-0.5 rounded-2xl py-2 text-[11px] font-semibold transition duration-300 ${active(l) ? "bg-sun-500 text-ink" : "text-white/65"}`}
          >
            <Icon d={l.icon} />
            {l.label}
            {l.href === "/app" && needsYou > 0 && <span className="absolute right-5 top-1 h-2 w-2 rounded-full bg-red-500" />}
          </Link>
        ))}
      </nav>
    </>
  );
}

/** Settings, behind a gear. Try BoshUp! lives in Settings too. */
export function GearLink({ tone }: { tone: "dark" | "light" }) {
  const path = usePathname();
  const on = path.startsWith("/app/settings") || path.startsWith("/app/try");
  const styles =
    tone === "dark"
      ? on
        ? "bg-sun-500 text-ink"
        : "text-white/70 hover:bg-white/10 hover:text-white"
      : on
        ? "bg-sun-500 text-ink"
        : "border border-line bg-white text-ink hover:border-brand-100";
  return (
    <Link
      href="/app/settings"
      aria-label="Settings"
      title="Settings"
      aria-current={on ? "page" : undefined}
      className={`grid h-9 w-9 shrink-0 place-items-center rounded-full transition duration-300 hover:rotate-45 ${styles}`}
    >
      <Icon d={GEAR} />
    </Link>
  );
}
