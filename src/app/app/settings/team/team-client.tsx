"use client";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { finishWhatsAppTab, openWhatsAppTab, pickVia, SendVia, type Via } from "@/components/send-via";
import { inviteMember, removeMember, revokeInvite, type InviteResult } from "../../team-actions";

export function InviteForm({ smsOn }: { smsOn: boolean }) {
  const [state, action, pending] = useActionState<InviteResult | null, FormData>(inviteMember, null);
  const [copied, setCopied] = useState(false);
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [viaPick, setViaPick] = useState<Via>("whatsapp");
  const via = pickVia(viaPick, phone, email, smsOn);
  const tab = useRef<Window | null>(null);

  // Point the tab we opened on "Invite" at WhatsApp, with the message ready.
  useEffect(() => {
    if (!tab.current || !state) return;
    finishWhatsAppTab(tab.current, state.ok && state.via === "whatsapp" ? state.whatsapp : null);
    tab.current = null;
  }, [state]);

  return (
    <div className="mt-4">
      <form
        action={action}
        onSubmit={() => {
          if (via === "whatsapp" && phone.trim()) tab.current = openWhatsAppTab();
        }}
        className="grid gap-3 sm:grid-cols-[1fr_1fr_1.3fr_auto] sm:items-end"
      >
        <label className="text-sm">First name<input name="display_name" className="input mt-1" maxLength={40} required /></label>
        <label className="text-sm">Mobile<input name="phone" type="tel" inputMode="tel" placeholder="07…" className="input mt-1" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
        <label className="text-sm">Email <span className="text-muted">(optional)</span><input name="email" type="email" className="input mt-1" maxLength={200} value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <input type="hidden" name="send_via" value={via} />
        <button className="btn-primary" disabled={pending}>{pending ? "Inviting…" : "Invite"}</button>
      </form>
      <div className="mt-3">
        {phone.trim() || email.trim() ? (
          <SendVia phone={phone} email={email} smsOn={smsOn} value={via} onChange={setViaPick} />
        ) : (
          <p className="text-xs text-muted">Add their mobile to send the invite on WhatsApp, or their email.</p>
        )}
      </div>
      {state && !state.ok && <p className="mt-3 text-sm text-red-700">{state.error}</p>}
      {state?.ok && (
        <div className="mt-4 animate-rise rounded-[18px] border border-sun-500 bg-sun-50 p-4 text-sm">
          <p className="font-semibold">
            {state.via === "whatsapp"
              ? "WhatsApp is open with the invite ready. Press send there."
              : state.emailed
                ? "Invite sent by email."
                : state.texted
                  ? "Invite sent by text."
                  : "Invite ready, but we couldn't send it. Send it on WhatsApp or share the link:"}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="max-w-full truncate rounded-lg bg-white px-2 py-1 text-xs">{state.link}</code>
            <button
              type="button"
              className="btn-secondary px-3 py-1.5 text-xs"
              onClick={() => navigator.clipboard.writeText(state.link).then(() => setCopied(true))}
            >
              {copied ? "Copied ✓" : "Copy link"}
            </button>
            <a className="btn-secondary px-3 py-1.5 text-xs" href={state.whatsapp} target="_blank" rel="noopener noreferrer">
              {state.via === "whatsapp" ? "Didn't open? Open WhatsApp" : "Send on WhatsApp"}
            </a>
          </div>
        </div>
      )}
    </div>
  );
}

export function RevokeInvite({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <button className="text-xs font-medium text-red-700 hover:underline" disabled={pending} onClick={() => start(async () => void (await revokeInvite(id)))}>
      Cancel invite
    </button>
  );
}

export function RemoveMember({ id, name }: { id: string; name: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span className="flex items-center gap-3">
      {msg && <span className="text-xs text-muted">{msg}</span>}
      <button
        className="text-xs font-medium text-red-700 hover:underline"
        disabled={pending}
        onClick={() => {
          if (!confirm(`Remove ${name} from your team? They'll lose access straight away.`)) return;
          start(async () => {
            const r = await removeMember(id);
            setMsg(r.ok ? r.message ?? null : r.error);
          });
        }}
      >
        Remove
      </button>
    </span>
  );
}
