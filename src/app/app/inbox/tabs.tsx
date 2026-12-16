import Link from "next/link";

/** Chats and Customers live together under Inbox. */
export function InboxTabs({ active }: { active: "chats" | "customers" }) {
  const tab = (on: boolean) => (on ? "btn-navy px-3 py-1.5" : "btn-secondary px-3 py-1.5");
  return (
    <nav className="mb-5 flex gap-2" aria-label="Inbox">
      <Link href="/app/inbox" className={tab(active === "chats")} aria-current={active === "chats" ? "page" : undefined}>Chats</Link>
      <Link href="/app/customers" className={tab(active === "customers")} aria-current={active === "customers" ? "page" : undefined}>Customers</Link>
    </nav>
  );
}
