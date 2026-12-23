"use client";
import Link from "next/link";
import { unstable_rethrow, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { draftTestQuote, resetTestChat, sendTestMessage, sendTestPhoto } from "../actions";

type Msg = { id: string; direction: "in" | "out"; body: string; author: string; meta?: { buttons?: string[]; media?: { kind: string; path: string } } | null };

/** Shrink the photo in the browser, so it uploads quickly from a phone. */
async function smallJpeg(file: File, longest = 1280): Promise<File> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("That file isn't a photo we can read."));
      i.src = url;
    });
    const scale = Math.min(1, longest / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't prepare the photo."))), "image/jpeg", 0.75));
    return new File([blob], "photo.jpg", { type: "image/jpeg" });
  } finally {
    URL.revokeObjectURL(url);
  }
}

const STARTERS = ["Hi, are you free this week?", "How much do you charge?", "Can I get a quote if I send a photo?"];

export function TestChat({ sessionId, messages, businessName, assistant = "Jo" }: { sessionId: string; messages: Msg[]; businessName: string; assistant?: string }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [optimistic, setOptimistic] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [quoteId, setQuoteId] = useState<string | null>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages.length, optimistic]);

  function run(shown: string, job: () => ReturnType<typeof sendTestMessage>) {
    setError(null);
    setOptimistic(shown);
    start(async () => {
      try {
        const r = await job();
        if (!r.ok) setError(r.error);
        else void draftTestQuote(sessionId).then((d) => setQuoteId(d.quoteId), () => undefined);
      } catch (err) {
        unstable_rethrow(err);
        setError(err instanceof Error && /photo/.test(err.message) ? err.message : "That didn't go through. Check your signal and try again.");
      }
      setOptimistic(null);
      router.refresh();
    });
  }

  function send(body: string) {
    if (!body.trim() || pending) return;
    setText("");
    run(body, () => sendTestMessage(sessionId, body));
  }

  function sendPhoto(file: File | undefined) {
    if (!file || pending) return;
    run("Sending your photo…", async () => {
      const fd = new FormData();
      fd.set("photo", await smallJpeg(file));
      return sendTestPhoto(sessionId, fd);
    });
    if (photoRef.current) photoRef.current.value = "";
  }

  return (
    <div className="mx-auto max-w-md overflow-hidden rounded-[2rem] border-8 border-brand-700 bg-[#ece5dd] shadow-[0_30px_60px_-25px_rgba(6,15,31,0.45)]">
      <div className="flex items-center justify-between bg-[#075e54] px-4 py-3 text-white">
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-sun-500 font-display text-sm font-extrabold text-ink" aria-hidden="true">B!</span>
          <div>
          <p className="font-semibold">{businessName}</p>
          <p className="text-xs text-white/80">Test chat · answered by {assistant}</p>
          </div>
        </div>
        <button
          className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold transition duration-200 hover:bg-white/25"
          onClick={() => start(async () => { await resetTestChat(sessionId); setQuoteId(null); router.refresh(); })}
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
              <button key={s} onClick={() => send(s)} className="mx-auto block rounded-full bg-white px-3.5 py-1.5 text-sm shadow-sm transition duration-200 hover:-translate-y-0.5 hover:bg-sun-50 hover:shadow-md">
                {s}
              </button>
            ))}
          </div>
        )}
        {messages.filter((m) => m.author !== "system" && m.body.trim()).map((m, i, shown) => {
          const buttons = m.direction === "out" && Array.isArray(m.meta?.buttons) ? m.meta.buttons : [];
          const latest = i === shown.length - 1 && !optimistic;
          return (
            <div key={m.id} className={`flex animate-pop flex-col ${m.direction === "in" ? "items-end" : "items-start"}`}>
              {m.meta?.media?.kind === "image" ? (
                // eslint-disable-next-line @next/next/no-img-element -- private, signed storage link
                <img src={`/api/media?path=${encodeURIComponent(m.meta.media.path)}`} alt="Photo you sent" className="max-h-56 max-w-[70%] rounded-xl border-4 border-wa-bubble shadow-sm" />
              ) : (
                <p className={`max-w-[85%] whitespace-pre-wrap [overflow-wrap:anywhere] rounded-xl px-3 py-2 text-sm shadow-sm ${m.direction === "in" ? "bg-wa-bubble" : "bg-white"}`}>{m.body}</p>
              )}
              {buttons.length > 0 && (
                <div className="mt-1 flex max-w-[85%] flex-wrap gap-1">
                  {buttons.map((b) => (
                    <button
                      key={b}
                      type="button"
                      disabled={!latest || pending}
                      onClick={() => send(b)}
                      className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-[#075e54] shadow-sm transition duration-200 enabled:hover:bg-sun-50 disabled:opacity-60"
                    >
                      {b}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {optimistic && (
          <>
            <div className="flex animate-pop justify-end">
              <p className="max-w-[85%] whitespace-pre-wrap rounded-xl bg-wa-bubble px-3 py-2 text-sm shadow-sm">{optimistic}</p>
            </div>
            <p className="inline-flex items-center gap-1 rounded-xl bg-white px-3 py-2.5 shadow-sm" aria-label={`${assistant} is typing`}>
              <span className="h-1.5 w-1.5 animate-blink rounded-full bg-muted" />
              <span className="h-1.5 w-1.5 animate-blink rounded-full bg-muted [animation-delay:200ms]" />
              <span className="h-1.5 w-1.5 animate-blink rounded-full bg-muted [animation-delay:400ms]" />
            </p>
          </>
        )}
        <div ref={endRef} />
      </div>
      {quoteId && (
        <Link href={`/app/quotes/${quoteId}`} className="flex animate-rise items-center justify-between gap-3 bg-sun-50 px-4 py-2.5 text-sm font-semibold text-ink transition duration-200 hover:bg-sun-400/40">
          <span>{assistant} has drafted a quote. Check it as the owner.</span>
          <span aria-hidden="true">→</span>
        </Link>
      )}
      {error && <p className="bg-red-50 px-4 py-2 text-xs text-red-700">{error}</p>}
      <form
        className="flex gap-2 bg-[#f0f0f0] p-2"
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
      >
        <input ref={photoRef} type="file" accept="image/*" className="sr-only" tabIndex={-1} onChange={(e) => sendPhoto(e.target.files?.[0])} aria-label="Photo to send" />
        <button type="button" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white text-[#075e54] shadow-sm transition duration-200 hover:bg-sun-50 disabled:opacity-50" aria-label="Send a photo" title="Send a photo" disabled={pending} onClick={() => photoRef.current?.click()}>
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4zM12 16a3 3 0 100-6 3 3 0 000 6z" /></svg>
        </button>
        <input className="input rounded-full" value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a message" aria-label="Message" />
        <button className="rounded-full bg-[#075e54] px-4 text-sm font-semibold text-white disabled:opacity-50" disabled={pending || !text.trim()}>
          Send
        </button>
      </form>
    </div>
  );
}
