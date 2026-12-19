"use client";
import { useActionState, useState, useTransition } from "react";
import { inviteMember, removeMember, revokeInvite, type InviteResult } from "../../team-actions";

type Via = "email" | "text" | "both";

export function InviteForm({ smsOn }: { smsOn: boolean }) {
  const [state, action, pending] = useActionState<InviteResult | null, FormData>(inviteMember, null);
  const [copied, setCopied] = useState(false);
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [via, setVia] = useState<Via>(smsOn ? "both" : "email");
  const hasBoth = Boolean(phone.trim() && email.trim());
  const choices: { v: Via; label: string; off?: boolean }[] = [
    { v: "email", label: "Email" },
    { v: "text", label: "Text message", off: !smsOn },
    { v: "both", label: "Both", off: !smsOn },
  ];
  return (
    <div className="mt-4">
      <form action={action} className="grid gap-3 sm:grid-cols-[1fr_1fr_1.3fr_auto] sm:items-end">
        <label className="text-sm">First name<input name="display_name" className="input mt-1" maxLength={40} required /></label>
        <label className="text-sm">Mobile<input name="phone" type="tel" inputMode="tel" placeholder="07…" className="input mt-1" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
        <label className="text-sm">Email<input name="email" type="email" className="input mt-1" maxLength={200} value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <input type="hidden" name="send_via" value={hasBoth ? via : phone.trim() ? "text" : "email"} />
        <button className="btn-primary" disabled={pending}>{pending ? "Inviting…" : "Invite"}</button>
      </form>
      {hasBoth ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted">Send the invite by</span>
          {choices.map((c) => (
            <button
              key={c.v}
              type="button"
              disabled={c.off}
              aria-pressed={via === c.v}
              onClick={() => setVia(c.v)}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition duration-200 ${via === c.v ? "border-ink bg-ink text-white" : "border-line bg-white text-ink hover:border-ink/40"} ${c.off ? "cursor-not-allowed opacity-40" : ""}`}
            >
              {c.label}
            </button>
          ))}
        </div>
      ) : (
        <p className="mt-2 text-xs text-muted">Add their mobile, their email or both. You can also send the invite on WhatsApp after.</p>
      )}
      {hasBoth && !smsOn && <p className="mt-1 text-xs text-muted">Invites by text are coming soon. You can send it on WhatsApp after.</p>}
      {state && !state.ok && <p className="mt-3 text-sm text-red-700">{state.error}</p>}
      {state?.ok && (
        <div className="mt-4 animate-rise rounded-[18px] border border-sun-500 bg-sun-50 p-4 text-sm">
          <p className="font-semibold">
            {state.emailed && state.texted ? "Invite sent by email and text." : state.emailed ? "Invite sent by email." : state.texted ? "Invite sent by text." : "Invite ready. Send it to them on WhatsApp or share the link:"}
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
              Send on WhatsApp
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
