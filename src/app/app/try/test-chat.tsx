"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { resetTestChat, sendTestMessage } from "../actions";

type Msg = { id: string; direction: "in" | "out"; body: string; author: string };

const STARTERS = ["Hi, are you free this week?", "How much do you charge?", "Can I book for Saturday morning?"];

export function TestChat({ sessionId, messages, businessName }: { sessionId: string; messages: Msg[]; businessName: string }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [optimistic, setOptimistic] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages.length, optimistic]);

  function send(body: string) {
    if (!body.trim() || pending) return;
    setText("");
    setError(null);
    setOptimistic(body);
    start(async () => {
      const r = await sendTestMessage(sessionId, body);
      if (!r.ok) setError(r.error);
      setOptimistic(null);
      router.refresh();
    });
  }

  return (
    <div className="mx-auto max-w-md overflow-hidden rounded-[2rem] border-8 border-ink bg-[#ece5dd] shadow-xl">
      <div className="flex items-center justify-between bg-[#075e54] px-4 py-3 text-white">
        <div>
          <p className="font-semibold">{businessName}</p>
          <p className="text-xs text-white/80">Test chat · answered by Onnie</p>
        </div>
        <button
          className="rounded-lg bg-white/15 px-2 py-1 text-xs"
          onClick={() => start(async () => { await resetTestChat(sessionId); router.refresh(); })}
          disabled={pending}
        >
          Start again
        </button>
      </div>
      <div className="h-[28rem] space-y-2 overflow-y-auto px-3 py-4">
        {messages.length === 0 && !optimistic && (
          <div className="space-y-2 pt-8 text-center">
            <p className="text-sm text-gray-600">Message as if you were a customer. Try one of these:</p>
            {STARTERS.map((s) => (
              <button key={s} onClick={() => send(s)} className="mx-auto block rounded-full bg-white px-3 py-1.5 text-sm shadow-sm">
                {s}
              </button>
            ))}
          </div>
        )}
        {messages.filter((m) => m.author !== "system").map((m) => (
          <div key={m.id} className={`flex ${m.direction === "in" ? "justify-end" : "justify-start"}`}>
            <p className={`max-w-[85%] whitespace-pre-wrap rounded-xl px-3 py-2 text-sm shadow-sm ${m.direction === "in" ? "bg-[#dcf8c6]" : "bg-white"}`}>{m.body}</p>
          </div>
        ))}
        {optimistic && (
          <>
            <div className="flex justify-end">
              <p className="max-w-[85%] whitespace-pre-wrap rounded-xl bg-[#dcf8c6] px-3 py-2 text-sm shadow-sm">{optimistic}</p>
            </div>
            <p className="text-xs text-gray-500">Onnie is typing…</p>
          </>
        )}
        <div ref={endRef} />
      </div>
      {error && <p className="bg-red-50 px-4 py-2 text-xs text-red-700">{error}</p>}
      <form
        className="flex gap-2 bg-[#f0f0f0] p-2"
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
      >
        <input className="input rounded-full" value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a message" aria-label="Message" />
        <button className="rounded-full bg-[#075e54] px-4 text-sm font-semibold text-white disabled:opacity-50" disabled={pending || !text.trim()}>
          Send
        </button>
      </form>
    </div>
  );
}
