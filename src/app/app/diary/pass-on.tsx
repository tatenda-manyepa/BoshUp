"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { finishWhatsAppTab, openWhatsAppTab, pickVia, SendVia, type Via } from "@/components/send-via";
import { assignBooking, inviteFromJob, markCustomerTold, passToOutside } from "../team-actions";

type Member = { id: string; name: string };
type Mode = "menu" | "outside" | "invite";
type Msg = { ok: boolean; text: string; wa?: string | null; link?: string };

const blank = { name: "", phone: "", email: "", note: "" };

/** Pass a job to another tradesperson (every plan) or a team member (Growth), invite someone to the team, or take it back. */
export function PassOn({
  id,
  members,
  invited = [],
  current,
  isPassed,
  teamOn,
  smsOn = false,
  waConnected = false,
}: {
  id: string;
  members: Member[];
  invited?: string[];
  current: string | null;
  isPassed: boolean;
  /** Their plan has a team; without one they can still pass jobs to others by link. */
  teamOn: boolean;
  smsOn?: boolean;
  waConnected?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("menu");
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<Msg | null>(null);
  const [viaPick, setViaPick] = useState<Via>("whatsapp");
  const [p, setP] = useState(blank);
  const [tell, setTell] = useState(true);
  const [alsoInvite, setAlsoInvite] = useState(false);
  const via = pickVia(viaPick, p.phone, p.email, smsOn);
  const canSend = Boolean(p.name.trim() && (p.phone.trim() || p.email.trim()));
  const words = { whatsapp: "on WhatsApp", text: "by text", email: "by email" } as const;

  const close = () => {
    setOpen(false);
    setMode("menu");
  };

  const assign = (memberId: string | null) =>
    start(async () => {
      const r = await assignBooking(id, memberId, tell);
      setMsg(r.ok ? { ok: true, text: r.message ?? "Done." } : { ok: false, text: r.error });
      if (r.ok) close();
    });

  /** Send an invite the chosen way. Returns a line for the message, or an error. */
  const invite = async (tab: Window | null): Promise<Msg> => {
    const r = await inviteFromJob({ name: p.name, phone: p.phone, email: p.email, via });
    if (!r.ok) return { ok: false, text: r.error };
    if (r.via === "whatsapp") {
      finishWhatsAppTab(tab, r.whatsapp);
      return { ok: true, text: `WhatsApp is open with ${p.name}'s invite ready. Press send there. They'll show in Settings › Team, and here once they join. Didn't open?`, wa: r.whatsapp };
    }
    finishWhatsAppTab(tab, null);
    const sent = r.emailed ? "by email" : r.texted ? "by text" : "";
    return sent
      ? { ok: true, text: `Invite sent to ${p.name} ${sent}. They'll show in Settings › Team, and here once they join.` }
      : { ok: true, text: `Invite saved, but we couldn't send it. Send ${p.name} this link:`, link: r.link, wa: r.whatsapp };
  };

  const sendInvite = () => {
    const tab = via === "whatsapp" ? openWhatsAppTab() : null;
    start(async () => {
      const m = await invite(tab);
      setMsg(m);
      if (m.ok) {
        setP(blank);
        close();
      }
    });
  };

  const sendOutside = () => {
    // WhatsApp from your own phone until the business number is connected.
    const tab = via === "whatsapp" && !waConnected ? openWhatsAppTab() : null;
    start(async () => {
      const r = await passToOutside(id, { sub_name: p.name, sub_phone: p.phone, sub_email: p.email, handoff_note: p.note, send_via: via, tell_customer: tell, invite_to_team: alsoInvite });
      if (!r.ok) {
        finishWhatsAppTab(tab, null);
        return setMsg({ ok: false, text: r.error });
      }
      let m: Msg;
      const sentAs = r.sentVia.map((v) => words[v]).join(" and ");
      if (sentAs) {
        finishWhatsAppTab(tab, null);
        m = { ok: true, text: `Sent to ${p.name} ${sentAs}. You'll get an alert when they say yes or no.` };
      } else if (r.whatsapp) {
        finishWhatsAppTab(tab, r.whatsapp);
        m = { ok: true, text: `WhatsApp is open with the job ready. Press send there. You'll get an alert when ${p.name} says yes or no. Didn't open?`, wa: r.whatsapp };
      } else {
        finishWhatsAppTab(tab, null);
        m = { ok: true, text: `Saved, but we couldn't send it. Copy this link and send it to ${p.name}:`, link: r.link };
      }
      if (alsoInvite) m.text += ` After they say yes, they'll be asked to join your team. They show in Settings › Team now.`;
      setMsg(m);
      setP(blank);
      setAlsoInvite(false);
      close();
    });
  };

  const fields = (
    <>
      <input className="input" placeholder="Their name" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} maxLength={60} />
      <input className="input" placeholder="Their mobile (for WhatsApp)" type="tel" inputMode="tel" autoComplete="off" value={p.phone} onChange={(e) => setP({ ...p, phone: e.target.value })} maxLength={20} />
      <input className="input" placeholder="Their email (optional)" type="email" inputMode="email" autoComplete="off" value={p.email} onChange={(e) => setP({ ...p, email: e.target.value })} maxLength={200} />
      <SendVia phone={p.phone} email={p.email} smsOn={smsOn} value={via} onChange={setViaPick} small />
    </>
  );

  const tellBox = (
    <label className="flex cursor-pointer items-start gap-2 text-xs text-muted">
      <input type="checkbox" checked={tell} onChange={(e) => setTell(e.target.checked)} className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-brand-700" />
      <span>Tell the customer who&apos;s coming</span>
    </label>
  );

  return (
    <div className="relative">
      <div className="flex items-center gap-3">
        <button type="button" className="link text-xs" onClick={() => (open ? close() : setOpen(true))} aria-expanded={open}>
          {isPassed ? "Pass to someone else" : "Pass on"}
        </button>
        {isPassed && (
          <button type="button" className="text-xs font-medium text-muted hover:text-ink" disabled={pending} onClick={() => assign(null)}>
            Take back
          </button>
        )}
      </div>
      {msg && (
        <p className={`mt-1 max-w-xs text-xs ${msg.ok ? "text-green-800" : "text-red-700"}`}>
          {msg.text}
          {msg.wa && (
            <>
              {" "}
              <a className="font-semibold underline" href={msg.wa} target="_blank" rel="noopener noreferrer">Open WhatsApp</a>
            </>
          )}
          {msg.link && <code className="mt-1 block break-all rounded-lg bg-white px-2 py-1 text-[11px] text-ink">{msg.link}</code>}
        </p>
      )}
      {open && (
        <div className="absolute right-0 z-30 mt-2 w-80 animate-rise rounded-[18px] border border-line bg-white p-3 text-sm shadow-[0_24px_50px_-24px_rgba(6,15,31,0.5)]">
          {mode === "menu" && (
            <div className="grid gap-1">
              <p className="mb-1 text-xs font-semibold text-muted">Who&apos;s doing this job?</p>
              {members.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  disabled={pending || m.id === current}
                  onClick={() => assign(m.id)}
                  className={`rounded-xl px-3 py-2 text-left transition duration-200 hover:bg-sun-50 ${m.id === current ? "bg-sun-50 font-semibold" : ""}`}
                >
                  {m.name}
                  {m.id === current ? " ✓" : ""}
                </button>
              ))}
              {teamOn && invited.map((n) => (
                <p key={n} className="rounded-xl px-3 py-2 text-muted">
                  {n} <span className="text-xs">· hasn&apos;t joined yet</span>
                </p>
              ))}
              <button type="button" onClick={() => setMode("outside")} className="rounded-xl px-3 py-2 text-left transition duration-200 hover:bg-sun-50">
                Another tradesperson…
              </button>
              {teamOn ? (
                <button type="button" onClick={() => setMode("invite")} className="rounded-xl px-3 py-2 text-left font-semibold text-brand-700 transition duration-200 hover:bg-sun-50">
                  + Invite someone to my team…
                </button>
              ) : (
                <p className="px-3 py-1 text-xs text-muted">
                  Want a team with their own logins and diaries? That comes with Growth. <Link className="link" href="/app/settings/billing">See plans</Link>
                </p>
              )}
              <div className="mt-2 border-t border-line pt-2">{tellBox}</div>
              {teamOn && invited.length > 0 && <p className="mt-1 text-xs text-muted">Invited people show here to pick once they&apos;ve joined.</p>}
            </div>
          )}
          {mode === "outside" && (
            <div className="grid gap-2">
              <p className="text-xs font-semibold text-muted">Pass to another tradesperson</p>
              {fields}
              <textarea className="input" rows={2} placeholder="Note for them (optional)" value={p.note} onChange={(e) => setP({ ...p, note: e.target.value })} maxLength={500} />
              <p className="text-xs text-muted">They get the job details and a yes/no button. The customer&apos;s contact details show only once they say yes. We remind them the day before.</p>
              {tellBox}
              {teamOn && (
                <label className="flex cursor-pointer items-start gap-2 text-xs text-muted">
                  <input type="checkbox" checked={alsoInvite} onChange={(e) => setAlsoInvite(e.target.checked)} className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-brand-700" />
                  <span>Also invite them to my team (free for them). After they say yes, they&apos;re taken straight to joining, and this job moves into their own diary.</span>
                </label>
              )}
              <div className="flex justify-between gap-2">
                <button type="button" className="btn-secondary px-3 py-1.5 text-xs" onClick={() => setMode("menu")}>Back</button>
                <button type="button" className="btn-primary px-3 py-1.5 text-xs" disabled={pending || !canSend} onClick={sendOutside}>
                  {pending ? "Sending…" : via === "whatsapp" ? "Send on WhatsApp" : via === "text" ? "Send by text" : "Send by email"}
                </button>
              </div>
            </div>
          )}
          {mode === "invite" && (
            <div className="grid gap-2">
              <p className="text-xs font-semibold text-muted">Invite someone to your team</p>
              {fields}
              <p className="text-xs text-muted">It&apos;s free for them. Once they join, they show here and you can pass them this job. They also show in Settings › Team.</p>
              <div className="flex justify-between gap-2">
                <button type="button" className="btn-secondary px-3 py-1.5 text-xs" onClick={() => setMode("menu")}>Back</button>
                <button type="button" className="btn-primary px-3 py-1.5 text-xs" disabled={pending || !canSend} onClick={sendInvite}>
                  {pending ? "Inviting…" : via === "whatsapp" ? "Invite on WhatsApp" : via === "text" ? "Invite by text" : "Invite by email"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** No WhatsApp number connected yet: the owner tells the customer who's coming themselves. */
export function TellCustomer({ id, href }: { id: string; href: string | null }) {
  const [pending, start] = useTransition();
  const [done, setDone] = useState(false);
  if (done) return <p className="mt-1 text-xs text-green-800">Customer told ✓</p>;
  return (
    <p className="mt-1 flex flex-wrap items-center gap-2 text-xs">
      <span className="text-amber-900">Let the customer know who&apos;s coming:</span>
      {href && (
        <a className="font-semibold underline" href={href} target="_blank" rel="noopener noreferrer">
          Message them on WhatsApp
        </a>
      )}
      <button type="button" className="font-semibold text-muted hover:text-ink" disabled={pending} onClick={() => start(async () => void (await markCustomerTold(id), setDone(true)))}>
        Done
      </button>
    </p>
  );
}
