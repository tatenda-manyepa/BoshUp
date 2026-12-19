import Link from "next/link";
import { COMPANY } from "@/lib/legal";

/** Small print links: terms, privacy and the public "Report a business" form. */
export function LegalFooter({ tone = "light", className = "" }: { tone?: "light" | "dark"; className?: string }) {
  const link = `underline-offset-4 transition duration-300 ease-[var(--ease-smooth)] hover:underline ${tone === "dark" ? "hover:text-sun-500" : "hover:text-ink"}`;
  return (
    <footer className={`mt-10 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs ${tone === "dark" ? "text-white/50" : "text-muted"} ${className}`}>
      <Link href="/help" className={link}>Help</Link>
      <Link href="/terms" className={link}>Terms</Link>
      <Link href="/privacy" className={link}>Privacy</Link>
      <Link href="/dpa" className={link}>Data processing</Link>
      <Link href="/report" className={link}>Report a business</Link>
      <span>© {new Date().getFullYear()} {COMPANY.name}</span>
    </footer>
  );
}
