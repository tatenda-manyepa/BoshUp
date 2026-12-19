"use client";
import { useState, useTransition } from "react";
import { assignBooking, passToOutside } from "../team-actions";

type Member = { id: string; name: string };

/** Pass a job to a team member or someone outside BoshUp!, or take it back. */
export function PassOn({ id, members, current, isPassed }: { id: string; members: Member[]; current: string | null; isPassed: boolean }) {
  const [open, setOpen] = useState(false);
  const [outside, setOutside] = useState(false);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string; wa?: string | null } | null>(null);
  const [sub, setSub] = useState({ sub_name: "", sub_phone: "", handoff_note: "" });

  const assign = (memberId: string | null) =>
    start(async () => {
      const r = await assignBooking(id, memberId);
      setMsg(r.ok ? { ok: true, text: r.message ?? "Done." } : { ok: false, text: r.error });
      if (r.ok) setOpen(false);
    });

  const sendOutside = () =>
    start(async () => {
      const r = await passToOutside(id, sub);
      if (!r.ok) return setMsg({ ok: false, text: r.error });
      setMsg({ ok: true, text: `Ready. Send ${sub.sub_name} the link so they can say yes or no.`, wa: r.whatsapp });
      setOpen(false);
      setOutside(false);
    });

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
              <a className="font-semibold underline" href={msg.wa} target="_blank" rel="noopener noreferrer">Send on WhatsApp</a>
            </>
          )}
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
              {members.length <= 1 && <p className="mt-2 text-xs text-muted">Add people in Settings › Team to pass jobs to them.</p>}
            </>
          ) : (
            <div className="grid gap-2">
              <p className="text-xs font-semibold text-muted">Pass to a subcontractor</p>
              <input className="input" placeholder="Their name" value={sub.sub_name} onChange={(e) => setSub({ ...sub, sub_name: e.target.value })} maxLength={60} />
              <input className="input" placeholder="Their mobile (for WhatsApp)" inputMode="tel" value={sub.sub_phone} onChange={(e) => setSub({ ...sub, sub_phone: e.target.value })} maxLength={20} />
              <textarea className="input" rows={2} placeholder="Note for them (optional)" value={sub.handoff_note} onChange={(e) => setSub({ ...sub, handoff_note: e.target.value })} maxLength={500} />
              <p className="text-xs text-muted">They get a link with the job details and a yes/no button. The customer&apos;s contact details show only once they say yes.</p>
              <div className="flex justify-between gap-2">
                <button type="button" className="btn-secondary px-3 py-1.5 text-xs" onClick={() => setOutside(false)}>Back</button>
                <button type="button" className="btn-primary px-3 py-1.5 text-xs" disabled={pending || !sub.sub_name.trim()} onClick={sendOutside}>
                  {pending ? "Saving…" : "Pass it on"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
