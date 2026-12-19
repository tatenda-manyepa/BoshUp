"use client";
import Link from "next/link";
import { Fragment, useCallback, useEffect, useRef, useState, useTransition } from "react";
import type { JoTurn } from "@/lib/jo/run";
import { askJo, clearJo, openJo, type JoState } from "./jo-actions";

/** Ask Jo from anywhere in the app: opens the panel and sends the message. */
export const JO_ASK_EVENT = "jo:ask";

const URL_RE = /(https?:\/\/[^\s)]+)/g;

/** Jo's replies are plain text; links become tappable. */
function Linked({ text }: { text: string }) {
  return (
    <>
      {text.split(URL_RE).map((part, i) =>
        i % 2 ? (
          <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="break-all font-medium underline decoration-sun-500 decoration-2 underline-offset-2">
            {part.includes("google.com/maps") ? "Open in Maps" : part}
          </a>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}

/** Jo's photo (the same as on the product site), with her initial underneath in case it doesn't load. */
function JoMark({ className = "", name = "Jo" }: { className?: string; name?: string }) {
  return (
    <span className={`relative grid shrink-0 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-sun-500 to-sun-600 font-display font-extrabold text-ink ${className}`} aria-hidden="true">
      {name.slice(0, 1).toUpperCase()}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/jo.jpg" alt="" className="absolute inset-0 h-full w-full object-cover" onError={(e) => e.currentTarget.remove()} />
    </span>
  );
}

/** Jo, the owner's assistant: a button on every app screen and a chat panel. */
export function JoPanel({ name = "Jo" }: { name?: string }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<JoState | null>(null);
  const [messages, setMessages] = useState<JoTurn[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [thinking, setThinking] = useState(false);
  const [, start] = useTransition();
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const queued = useRef<string | null>(null);

  const load = useCallback(async () => {
    const s = await openJo();
    setState(s);
    if (s.allowed) setMessages(s.messages);
    return s;
  }, []);

  const send = useCallback(
    (body: string) => {
      const trimmed = body.trim();
      if (!trimmed || thinking) return;
      setText("");
      setError(null);
      setThinking(true);
      setMessages((m) => [...m, { role: "user", body: trimmed }]);
      start(async () => {
        const r = await askJo(trimmed);
        if (r.ok) setMessages((m) => [...m, { role: "assistant", body: r.reply }]);
        else setError(r.error);
        setThinking(false);
      });
    },
    [thinking],
  );

  // Open (and load) the panel; anything asked before it loaded is sent once it has.
  const show = useCallback(
    (ask?: string) => {
      setOpen(true);
      if (ask) queued.current = ask;
      // Reload every time it opens, so changes made in Settings (your name,
      // your assistant's name, new jobs) show straight away.
      if (!state || !open) {
        start(async () => {
          const s = await load();
          if (s.allowed && queued.current) {
            const q = queued.current;
            queued.current = null;
            send(q);
          }
        });
      } else if (queued.current && state.allowed) {
        const q = queued.current;
        queued.current = null;
        send(q);
      }
    },
    [state, open, load, send],
  );

  // A tapped alert (e.g. the pre-job checklist) opens the app with ?jo=open.
  const openedFromAlert = useRef(false);
  useEffect(() => {
    if (openedFromAlert.current) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("jo") !== "open") return;
    const t = setTimeout(() => {
      openedFromAlert.current = true;
      url.searchParams.delete("jo");
      window.history.replaceState(null, "", url.toString());
      show();
    }, 0);
    return () => clearTimeout(t);
  }, [show]);

  // The service worker makes BoshUp! installable and shows alerts.
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }, []);

  useEffect(() => {
    const onAsk = (e: Event) => show((e as CustomEvent<string>).detail);
    window.addEventListener(JO_ASK_EVENT, onAsk);
    return () => window.removeEventListener(JO_ASK_EVENT, onAsk);
  }, [show]);

  useEffect(() => {
    if (!open) return;
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [open, messages.length, thinking]);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => (open ? setOpen(false) : show())}
        aria-expanded={open}
        aria-controls="jo-panel"
        className="fixed bottom-24 right-4 z-40 flex items-center gap-2 rounded-full bg-brand-700 py-2 pl-2 pr-4 text-sm font-semibold text-white shadow-[0_20px_40px_-18px_rgba(6,15,31,0.7)] transition duration-300 ease-out hover:-translate-y-0.5 md:bottom-6 md:right-6"
      >
        <JoMark name={name} className="h-8 w-8 text-xs" />
        {open ? "Close" : `Ask ${name}`}
      </button>

      {open && (
        <section
          id="jo-panel"
          role="dialog"
          aria-label={`Chat with ${name}`}
          className="fixed inset-x-3 bottom-40 z-40 flex h-[min(68vh,36rem)] animate-rise flex-col overflow-hidden rounded-[22px] border border-line bg-white shadow-[0_30px_70px_-25px_rgba(6,15,31,0.55)] md:inset-x-auto md:bottom-24 md:right-6 md:w-[25rem]"
        >
          <header className="flex items-center justify-between gap-3 bg-brand-700 px-4 py-3 text-white">
            <div className="flex items-center gap-3">
              <JoMark name={name} className="h-11 w-11 text-base" />
              <div>
                <p className="font-display text-lg font-bold leading-tight tracking-[-0.01em]">{name}</p>
                <p className="flex items-center gap-1.5 text-xs text-white/70">
                  <span className="h-[7px] w-[7px] rounded-full bg-green-500" aria-hidden="true" />
                  Your assistant · replies instantly
                </p>
              </div>
            </div>
            {state?.allowed && messages.length > 0 && (
              <button
                type="button"
                className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold transition duration-200 hover:bg-white/20"
                onClick={() =>
                  start(async () => {
                    await clearJo();
                    setMessages([]);
                    setError(null);
                  })
                }
                disabled={thinking}
              >
                New chat
              </button>
            )}
          </header>

          {!state ? (
            <div className="grid flex-1 place-items-center text-sm text-muted">Opening…</div>
          ) : !state.allowed ? (
            <div className="flex flex-1 flex-col items-start justify-center gap-3 p-6">
              <p className="font-display text-xl font-bold">{name} in the app comes with Pro.</p>
              <p className="text-sm text-muted">
                On Pro, {name} helps you get ready for each job, finds the nearest trade counter or shop, and answers questions about your business and BoshUp!. {name} keeps booking your customers on WhatsApp on every plan.
              </p>
              <Link href="/app/settings/billing" className="btn-primary" onClick={() => setOpen(false)}>
                See plans
              </Link>
            </div>
          ) : (
            <>
              <div className="flex-1 space-y-3 overflow-y-auto bg-canvas px-4 py-4">
                <div className="flex animate-pop gap-2">
                  <JoMark name={name} className="mt-0.5 h-7 w-7 text-[10px]" />
                  <p className="max-w-[85%] rounded-2xl rounded-tl-md bg-white px-3.5 py-2.5 text-sm shadow-sm">{state.greeting}</p>
                </div>
                {messages.map((m, i) =>
                  m.role === "user" ? (
                    <div key={i} className="flex animate-pop justify-end">
                      <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-tr-md bg-brand-700 px-3.5 py-2.5 text-sm text-white">{m.body}</p>
                    </div>
                  ) : (
                    <div key={i} className="flex animate-pop gap-2">
                      <JoMark name={name} className="mt-0.5 h-7 w-7 text-[10px]" />
                      <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-tl-md bg-white px-3.5 py-2.5 text-sm shadow-sm">
                        <Linked text={m.body} />
                      </p>
                    </div>
                  ),
                )}
                {thinking && (
                  <div className="flex gap-2">
                    <JoMark name={name} className="mt-0.5 h-7 w-7 text-[10px]" />
                    <p className="inline-flex items-center gap-1 rounded-2xl bg-white px-3.5 py-3 shadow-sm" aria-label={`${name} is thinking`}>
                      <span className="h-1.5 w-1.5 animate-blink rounded-full bg-muted" />
                      <span className="h-1.5 w-1.5 animate-blink rounded-full bg-muted [animation-delay:200ms]" />
                      <span className="h-1.5 w-1.5 animate-blink rounded-full bg-muted [animation-delay:400ms]" />
                    </p>
                  </div>
                )}
                {messages.length === 0 && !thinking && (
                  <div className="flex flex-wrap gap-2 pl-9">
                    {state.suggestions.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => send(s)}
                        className="rounded-full border border-line bg-white px-3 py-1.5 text-xs font-medium transition duration-200 hover:-translate-y-0.5 hover:border-sun-500 hover:bg-sun-50"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                )}
                {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
                <div ref={endRef} />
              </div>
              <form
                className="flex items-end gap-2 border-t border-line p-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  send(text);
                }}
              >
                <textarea
                  ref={inputRef}
                  rows={1}
                  value={text}
                  maxLength={2000}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      send(text);
                    }
                  }}
                  placeholder={`Ask ${name}…`}
                  aria-label={`Message ${name}`}
                  className="input max-h-32 min-h-[2.75rem] flex-1 resize-none py-2.5"
                />
                <button type="submit" className="btn-primary px-4" disabled={thinking || !text.trim()}>
                  Send
                </button>
              </form>
            </>
          )}
        </section>
      )}
    </>
  );
}

/** A button anywhere in the app that opens Jo with a question already asked. */
export function AskJoButton({ ask, children, className = "btn-secondary" }: { ask: string; children: React.ReactNode; className?: string }) {
  return (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new CustomEvent(JO_ASK_EVENT, { detail: ask }))}>
      {children}
    </button>
  );
}
