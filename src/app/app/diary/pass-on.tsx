"use client";
import { useState, useTransition } from "react";
import { finishWhatsAppTab, openWhatsAppTab, pickVia, SendVia, type Via } from "@/components/send-via";
import { assignBooking, passToOutside } from "../team-actions";

type Member = { id: string; name: string };

/** Pass a job to a team member or someone outside BoshUp!, or take it back. */
export function PassOn({
  id,
  members,
  invited = [],
  current,
  isPassed,
  smsOn = false,
  waConnected = false,
}: {
  id: string;
  members: Member[];
  invited?: string[];
  current: string | null;
  isPassed: boolean;
  smsOn?: boolean;
  waConnected?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [outside, setOutside] = useState(false);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string; wa?: string | null; link?: string } | null>(null);
  const [viaPick, setViaPick] = useState<Via>("whatsapp");
  const [sub, setSub] = useState({ sub_name: "", sub_phone: "", sub_email: "", handoff_note: "" });
  const via = pickVia(viaPick, sub.sub_phone, sub.sub_email, smsOn);
  const canSend = Boolean(sub.sub_name.trim() && (sub.sub_phone.trim() || sub.sub_email.trim()));

  const assign = (memberId: string | null) =>
    start(async () => {
      const r = await assignBooking(id, memberId);
      setMsg(r.ok ? { ok: true, text: r.message ?? "Done." } : { ok: false, text: r.error });
      if (r.ok) setOpen(false);
    });

  const sendOutside = () => {
    // WhatsApp from your own phone until the business number is connected.
    const tab = via === "whatsapp" && !waConnected ? openWhatsAppTab() : null;
    start(async () => {
      const r = await passToOutside(id, { ...sub, send_via: via });
      if (!r.ok) {
        finishWhatsAppTab(tab, null);
        return setMsg({ ok: false, text: r.error });
      }
      const words = { whatsapp: "on WhatsApp", text: "by text", email: "by email" } as const;
      const sentAs = r.sentVia.map((v) => words[v]).join(" and ");
      if (sentAs) {
        finishWhatsAppTab(tab, null);
        setMsg({ ok: true, text: `Sent to ${sub.sub_name} ${sentAs}. You'll get an alert when they say yes or no.` });
      } else if (r.whatsapp) {
        finishWhatsAppTab(tab, r.whatsapp);
        setMsg({ ok: true, text: `WhatsApp is open with the message ready. Press send there. You'll get an alert when ${sub.sub_name} says yes or no. Didn't open?`, wa: r.whatsapp });
      } else {
        finishWhatsAppTab(tab, null);
        setMsg({ ok: true, text: `Saved, but we couldn't send it. Copy this link and send it to ${sub.sub_name}:`, link: r.link });
      }
      setOpen(false);
      setOutside(false);
    });
  };

  return (
    <div className="relative">
      <div className="flex items-center gap-3">
        <button type="button" className="link text-xs" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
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
        <div className="absolute right-0 z-30 mt-2 w-72 animate-rise rounded-[18px] border border-line bg-white p-3 text-sm shadow-[0_24px_50px_-24px_rgba(6,15,31,0.5)]">
          {!outside ? (
            <>
              <p className="mb-2 text-xs font-semibold text-muted">Who&apos;s doing this job?</p>
              <div className="grid gap-1">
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
                <button type="button" onClick={() => setOutside(true)} className="rounded-xl px-3 py-2 text-left transition duration-200 hover:bg-sun-50">
                  Someone outside BoshUp!…
                </button>
              </div>
              {invited.map((n) => (
                <p key={n} className="rounded-xl px-3 py-2 text-muted">
                  {n} <span className="text-xs">· hasn&apos;t joined yet</span>
                </p>
              ))}
              {members.length <= 1 && !invited.length && <p className="mt-2 text-xs text-muted">Add people in Settings › Team to pass jobs to them.</p>}
              {invited.length > 0 && <p className="mt-2 text-xs text-muted">People show here to pick once they&apos;ve joined from their invite.</p>}
            </>
          ) : (
            <div className="grid gap-2">
              <p className="text-xs font-semibold text-muted">Pass to a subcontractor</p>
              <input className="input" placeholder="Their name" value={sub.sub_name} onChange={(e) => setSub({ ...sub, sub_name: e.target.value })} maxLength={60} />
              <input className="input" placeholder="Their mobile (for WhatsApp)" type="tel" inputMode="tel" autoComplete="off" value={sub.sub_phone} onChange={(e) => setSub({ ...sub, sub_phone: e.target.value })} maxLength={20} />
              <input className="input" placeholder="Their email" type="email" inputMode="email" autoComplete="off" value={sub.sub_email} onChange={(e) => setSub({ ...sub, sub_email: e.target.value })} maxLength={200} />
              <p className="-mt-1 text-xs text-muted">Add their mobile, their email or both.</p>
              <SendVia phone={sub.sub_phone} email={sub.sub_email} smsOn={smsOn} value={via} onChange={setViaPick} small />
              <textarea className="input" rows={2} placeholder="Note for them (optional)" value={sub.handoff_note} onChange={(e) => setSub({ ...sub, handoff_note: e.target.value })} maxLength={500} />
              <p className="text-xs text-muted">They get the job details and a yes/no button. The customer&apos;s contact details show only once they say yes.</p>
              <div className="flex justify-between gap-2">
                <button type="button" className="btn-secondary px-3 py-1.5 text-xs" onClick={() => setOutside(false)}>Back</button>
                <button type="button" className="btn-primary px-3 py-1.5 text-xs" disabled={pending || !canSend} onClick={sendOutside}>
                  {pending ? "Sending…" : via === "whatsapp" ? "Send on WhatsApp" : via === "text" ? "Send by text" : "Send by email"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
