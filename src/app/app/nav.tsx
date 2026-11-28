"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/app", label: "Today", icon: "M3 12l9-8 9 8M5 10v10h14V10" },
  { href: "/app/inbox", label: "Inbox", icon: "M4 5h16v11H8l-4 4z" },
  { href: "/app/diary", label: "Diary", icon: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" },
  { href: "/app/customers", label: "Customers", icon: "M16 19v-1a4 4 0 00-8 0v1M12 11a3 3 0 100-6 3 3 0 000 6z" },
  { href: "/app/try", label: "Try Onnie", icon: "M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z" },
  { href: "/app/settings", label: "Settings", icon: "M12 15a3 3 0 100-6 3 3 0 000 6zM19 12l2-1-2-4-2 .5-1.5-1.5L16 4l-4-1-1 2h-2L8 3 4 5l.5 2L3 8.5 1 9v4l2 .5L4.5 15 4 17l4 2 1-2h2l1 2 4-1-.5-2 1.5-1.5 2 .5z" },
];

export function Nav({ needsYou }: { needsYou: number }) {
  const path = usePathname();
  const active = (href: string) => (href === "/app" ? path === "/app" : path.startsWith(href));
  return (
    <>
      <nav className="hidden flex-col gap-1 md:flex" aria-label="Main">
        {LINKS.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium ${active(l.href) ? "bg-brand-50 text-brand-700" : "text-muted hover:bg-white hover:text-ink"}`}
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={l.icon} />
            </svg>
            {l.label}
            {l.href === "/app" && needsYou > 0 && (
              <span className="ml-auto rounded-full bg-red-500 px-2 text-xs font-bold text-white">{needsYou}</span>
            )}
          </Link>
        ))}
      </nav>
      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-6 border-t border-line bg-white md:hidden" aria-label="Main">
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} className={`relative flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${active(l.href) ? "text-brand-600" : "text-muted"}`}>
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={l.icon} />
            </svg>
            {l.label}
            {l.href === "/app" && needsYou > 0 && <span className="absolute right-3 top-1 h-2 w-2 rounded-full bg-red-500" />}
          </Link>
        ))}
      </nav>
    </>
  );
}
