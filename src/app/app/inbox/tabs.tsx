import Link from "next/link";

/** Chats, Customers and (for the owner) Quotes and Find work live together under Inbox. */
export function InboxTabs({ active, quotes = false }: { active: "chats" | "customers" | "quotes" | "find-work"; quotes?: boolean }) {
  const tab = (on: boolean) => (on ? "btn-navy px-3 py-1.5" : "btn-secondary px-3 py-1.5");
  return (
    <nav className="mb-5 flex flex-wrap gap-2" aria-label="Inbox">
      <Link href="/app/inbox" className={tab(active === "chats")} aria-current={active === "chats" ? "page" : undefined}>Chats</Link>
      <Link href="/app/customers" className={tab(active === "customers")} aria-current={active === "customers" ? "page" : undefined}>Customers</Link>
      {(quotes || active === "quotes") && <Link href="/app/quotes" className={tab(active === "quotes")} aria-current={active === "quotes" ? "page" : undefined}>Quotes</Link>}
      {(quotes || active === "quotes") && <Link href="/app/find-work" className={tab(active === "find-work")} aria-current={active === "find-work" ? "page" : undefined}>Find work</Link>}
    </nav>
  );
}
