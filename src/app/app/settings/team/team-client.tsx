"use client";
import { useActionState, useState, useTransition } from "react";
import { inviteMember, removeMember, revokeInvite, type InviteResult } from "../../team-actions";

export function InviteForm() {
  const [state, action, pending] = useActionState<InviteResult | null, FormData>(inviteMember, null);
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-4">
      <form action={action} className="grid gap-3 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end">
        <label className="text-sm">First name<input name="display_name" className="input mt-1" maxLength={40} required /></label>
        <label className="text-sm">Email<input name="email" type="email" className="input mt-1" required /></label>
        <button className="btn-primary" disabled={pending}>{pending ? "Inviting…" : "Invite"}</button>
      </form>
      {state && !state.ok && <p className="mt-3 text-sm text-red-700">{state.error}</p>}
      {state?.ok && (
        <div className="mt-4 animate-rise rounded-[18px] border border-sun-500 bg-sun-50 p-4 text-sm">
          <p className="font-semibold">{state.emailed ? "Invite sent by email." : "Invite ready. Send them this link:"}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="max-w-full truncate rounded-lg bg-white px-2 py-1 text-xs">{state.link}</code>
            <button
              type="button"
              className="btn-secondary px-3 py-1.5 text-xs"
              onClick={() => navigator.clipboard.writeText(state.link).then(() => setCopied(true))}
            >
              {copied ? "Copied ✓" : "Copy link"}
            </button>
            <a className="btn-secondary px-3 py-1.5 text-xs" href={`https://wa.me/?text=${encodeURIComponent(`Join my team on BoshUp!: ${state.link}`)}`} target="_blank" rel="noopener noreferrer">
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
