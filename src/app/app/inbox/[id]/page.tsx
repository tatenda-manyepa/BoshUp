import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AutoRefresh } from "@/components/auto-refresh";
import { StatusChip } from "@/components/ui";
import { requireBusiness } from "@/lib/auth";
import { inServiceWindow } from "@/lib/conversations";
import { fmtDayTime, fmtTime } from "@/lib/format";
import type { Conversation, Customer, Message } from "@/lib/types";
import { storedMedia } from "@/lib/media";
import { CallBack } from "./call-back";
import { Composer } from "./composer";
import type { Quote } from "@/lib/quotes/rules";
import { QuoteChip } from "../../quotes/quote-card";
import { quoteState } from "../../quotes/state";
import { FlagButton } from "../flag-button";
import { captionFrom } from "@/lib/job-photo-rules";
import { MediaBubble } from "./media";

export const metadata: Metadata = { title: "Chat" };

export default async function ChatPage({ params }: PageProps<"/app/inbox/[id]">) {
  const { id } = await params;
  const { supabase, business } = await requireBusiness();
  const { data: conversation } = await supabase.from("conversations").select("*").eq("id", id).maybeSingle<Conversation>();
  if (!conversation) notFound();
  const [{ data: customer }, { data: messages }, { data: bookings }, { data: flags }, { data: quotes }] = await Promise.all([
    supabase.from("customers").select("*").eq("id", conversation.customer_id).maybeSingle<Customer>(),
    supabase.from("messages").select("*").eq("conversation_id", id).order("created_at").returns<Message[]>(),
    supabase
      .from("bookings")
      .select("id, starts_at, status, services(name)")
      .eq("conversation_id", id)
      .order("starts_at", { ascending: false })
      .returns<{ id: string; starts_at: string; status: string; services: { name: string } | null }[]>(),
    supabase.from("ai_flags").select("message_id").eq("conversation_id", id).eq("source", "owner").returns<{ message_id: string | null }[]>(),
    // Empty for team members: only the owner sees prices.
    supabase.from("quotes").select("id, number, title, status, sent_how, valid_until, total_pence").eq("conversation_id", id).order("created_at", { ascending: false }).returns<Pick<Quote, "id" | "number" | "title" | "status" | "sent_how" | "valid_until" | "total_pence">[]>(),
  ]);
  const flagged = new Set((flags ?? []).map((f) => f.message_id));
  const tz = business.timezone;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_260px]">
      <AutoRefresh seconds={5} />
      <section className="card flex min-h-[70vh] min-w-0 flex-col">
        <div className="mb-4 flex items-center justify-between border-b border-line pb-4">
          <div>
            <Link href="/app/inbox" className="text-sm text-muted">← Inbox</Link>
            <h1 className="h2">{customer?.name ?? customer?.phone ?? "Customer"}</h1>
          </div>
          <StatusChip status={conversation.status} />
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto">
          {messages?.map((m) => {
            const media = storedMedia(m.meta);
            const text = media ? captionFrom(m.body) : m.body;
            const buttons = Array.isArray(m.meta?.buttons) ? (m.meta.buttons as string[]) : [];
            const card = m.meta?.kind === "welcome_card" && typeof m.meta.card === "string" ? m.meta.card : null;
            if (card) {
              return (
                <div key={m.id} className="flex justify-end">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={card.replace(/^https?:\/\/[^/]+/, "")} alt="Welcome card sent" title="Welcome card sent" className="w-56 rounded-2xl border border-line" />
                </div>
              );
            }
            return m.author === "system" ? (
              <p key={m.id} className="text-center text-xs text-red-700">{m.body}</p>
            ) : (
              <div key={m.id} className={`flex ${m.direction === "out" ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[80%] rounded-2xl px-4 py-2 text-sm ${m.direction === "out" ? (m.author === "owner" ? "bg-sun-500 text-ink" : "bg-brand-700 text-white") : "bg-canvas"}`}>
                  {media && <div className="mb-1"><MediaBubble media={media} /></div>}
                  {text && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{text}</p>}
                  {buttons.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1" aria-label="Buttons the customer could tap">
                      {buttons.map((b) => <span key={b} className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold">{b}</span>)}
                    </div>
                  )}
                  <p className={`mt-1 text-[11px] ${m.direction === "out" ? "text-white/70" : "text-muted"}`}>
                    {m.author === "agent" ? `${business.agent_name || "Jo"} · ` : m.author === "owner" ? "You · " : ""}
                    {fmtTime(m.created_at, tz)}
                  </p>
                  {m.author === "agent" && <FlagButton messageId={m.id} flagged={flagged.has(m.id)} />}
                </div>
              </div>
            );
          })}
        </div>
        <div className="mt-4 border-t border-line pt-4">
          {conversation.channel === "voice" ? (
            <CallBack conversationId={id} phone={customer?.phone ?? null} waiting={conversation.status === "needs_owner"} />
          ) : (
            <Composer assistant={business.agent_name || "Jo"} conversationId={id} agentPaused={conversation.agent_paused} canSend={conversation.channel !== "whatsapp" || inServiceWindow(conversation)} />
          )}
        </div>
      </section>
      <aside className="space-y-4">
        <div className="card">
          <h2 className="text-sm font-semibold">Customer</h2>
          <dl className="mt-2 space-y-1 text-sm">
            {customer?.phone && <div><dt className="inline text-muted">Phone: </dt><dd className="inline">{customer.phone}</dd></div>}
            {customer?.postcode && <div><dt className="inline text-muted">Postcode: </dt><dd className="inline">{customer.postcode}</dd></div>}
            {customer?.address && <div><dt className="inline text-muted">Address: </dt><dd className="inline">{customer.address}</dd></div>}
            {customer?.notes && <div><dt className="text-muted">Notes</dt><dd className="whitespace-pre-wrap">{customer.notes}</dd></div>}
          </dl>
        </div>
        <div className="card">
          <h2 className="text-sm font-semibold">Bookings from this {conversation.channel === "voice" ? "caller" : "chat"}</h2>
          {bookings?.length ? (
            <ul className="mt-2 space-y-2 text-sm">
              {bookings.map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-2">
                  <span>{b.services?.name ?? "Booking"}<br /><span className="text-muted">{fmtDayTime(b.starts_at, tz)}</span></span>
                  <StatusChip status={b.status} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted">None yet.</p>
          )}
        </div>
        {quotes && quotes.length > 0 && (
          <div className="card">
            <h2 className="text-sm font-semibold">Quotes</h2>
            <ul className="mt-2 space-y-2 text-sm">
              {quotes.map((q) => (
                <li key={q.id} className="flex items-center justify-between gap-2">
                  <Link className="link" href={`/app/quotes/${q.id}`}>{q.title || "New job"}</Link>
                  <QuoteChip state={quoteState(q)} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </aside>
    </div>
  );
}
