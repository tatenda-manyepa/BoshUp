import type { Metadata } from "next";
import Link from "next/link";
import { AutoRefresh } from "@/components/auto-refresh";
import { Empty, PageHeader, StatusChip } from "@/components/ui";
import { requireBusiness } from "@/lib/auth";
import { fmtRelative, initials } from "@/lib/format";
import { InboxTabs } from "./tabs";

export const metadata: Metadata = { title: "Inbox" };

type Row = {
  id: string;
  channel: string;
  status: string;
  agent_paused: boolean;
  last_message_at: string;
  customers: { name: string | null; phone: string | null } | null;
  messages: { body: string; author: string; created_at: string }[];
};

export default async function InboxPage() {
  const { supabase, business, isOwner } = await requireBusiness();
  const { data } = await supabase
    .from("conversations")
    .select("id, channel, status, agent_paused, last_message_at, customers(name, phone), messages(body, author, created_at)")
    .eq("business_id", business.id)
    .neq("channel", "test")
    .order("last_message_at", { ascending: false })
    .order("created_at", { referencedTable: "messages", ascending: false })
    .limit(1, { referencedTable: "messages" })
    .limit(100)
    .returns<Row[]>();

  const aName = business.agent_name || "Jo";
  return (
    <>
      <AutoRefresh />
      <PageHeader title="Inbox" subtitle={`Every WhatsApp chat and call ${aName} has handled. Jump in any time.`} />
      <InboxTabs active="chats" quotes={isOwner} />
      {data?.length ? (
        <div className="card divide-y divide-line p-0">
          {data.map((c) => {
            const last = c.messages[0];
            return (
              <Link key={c.id} href={`/app/inbox/${c.id}`} className="flex items-center gap-4 px-5 py-4 hover:bg-canvas">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-700 font-display text-sm font-bold text-sun-500">
                  {initials(c.customers?.name)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate font-semibold">{c.customers?.name ?? c.customers?.phone ?? "Customer"}</span>
                    {c.channel === "voice" && <span className="chip bg-brand-50 text-brand-700">Call</span>}
                    <StatusChip status={c.status} />
                    {c.agent_paused && c.status !== "needs_owner" && <span className="chip bg-gray-100 text-gray-600">You&apos;re replying</span>}
                  </span>
                  {last && (
                    <span className="block truncate text-sm text-muted">
                      {last.author === "agent" ? `${aName}: ` : last.author === "owner" ? "You: " : ""}
                      {last.body || "Photo or voice note"}
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-xs text-muted">{fmtRelative(c.last_message_at)}</span>
              </Link>
            );
          })}
        </div>
      ) : (
        <Empty title="No chats yet">
          When a customer messages your WhatsApp, {aName} replies and the chat appears here. Meanwhile, <Link className="link" href="/app/try">practise with {aName} yourself</Link>.
        </Empty>
      )}
    </>
  );
}
