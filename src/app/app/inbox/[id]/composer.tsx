"use client";
import { useActionState, useEffect, useRef, useTransition } from "react";
import { sendOwnerMessage, setAgentPaused, type ActionResult } from "../../actions";

export function Composer({ conversationId, agentPaused, canSend, assistant = "Jo" }: { conversationId: string; agentPaused: boolean; canSend: boolean; assistant?: string }) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(sendOwnerMessage, null);
  const [toggling, startToggle] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) formRef.current?.reset();
  }, [state]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-canvas px-4 py-3 text-sm">
        <span>{agentPaused ? `You're handling this chat. ${assistant} is paused here.` : `${assistant} is replying in this chat.`}</span>
        <button
          className="btn-secondary px-3 py-1.5"
          disabled={toggling}
          onClick={() => startToggle(async () => void (await setAgentPaused(conversationId, !agentPaused)))}
        >
          {agentPaused ? `Hand back to ${assistant}` : "Take over"}
        </button>
      </div>
      <form ref={formRef} action={action} className="flex gap-2">
        <input type="hidden" name="conversationId" value={conversationId} />
        <textarea
          name="body"
          rows={2}
          className="input flex-1 resize-none"
          placeholder={canSend ? `Write to the customer. ${assistant} pauses while you reply.` : "WhatsApp only allows replies within 24 hours of the customer's last message."}
          disabled={!canSend}
        />
        <button className="btn-primary self-end" disabled={pending || !canSend}>{pending ? "Sending…" : "Send"}</button>
      </form>
      {state && !state.ok && <p className="text-sm text-red-700">{state.error}</p>}
    </div>
  );
}
