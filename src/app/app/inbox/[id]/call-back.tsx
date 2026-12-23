"use client";
import { useTransition } from "react";
import { setAgentPaused } from "../../actions";

/** Under a phone call there's nothing to reply to, so offer ringing or messaging them instead. */
export function CallBack({ conversationId, phone, waiting }: { conversationId: string; phone: string | null; waiting: boolean }) {
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl bg-canvas px-4 py-3 text-sm">
      <span className="mr-auto">{phone ? "This was a phone call." : "This was a phone call from a withheld number."}</span>
      {waiting && (
        <button className="btn-secondary px-3 py-1.5" disabled={pending} onClick={() => start(async () => void (await setAgentPaused(conversationId, false)))}>
          {pending ? "Saving…" : "Mark as sorted"}
        </button>
      )}
      {phone && <a className="btn-secondary px-3 py-1.5" href={`https://wa.me/${phone.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
      {phone && <a className="btn-primary px-3 py-1.5" href={`tel:${phone}`}>Ring back</a>}
    </div>
  );
}
