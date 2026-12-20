"use client";
import { useRef, useState, useTransition } from "react";
import { removeLogo, setWelcomeCard, uploadLogo } from "../actions";

type Props = {
  businessName: string;
  logo: string | null;
  card: string;
  welcomeCard: boolean;
  assistant: string;
};

/** Square-crop and shrink the picture in the browser (WhatsApp wants square, 640px is plenty). */
async function squareJpeg(file: File, size = 640): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("That file isn't a picture we can read."));
      i.src = url;
    });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Your browser couldn't prepare the picture.");
    ctx.fillStyle = "#ffffff"; // see-through logos get a white background
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't prepare the picture."))), "image/jpeg", 0.9));
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function Branding({ businessName, logo, card, welcomeCard, assistant }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [cardOn, setCardOn] = useState(welcomeCard);
  const initials = businessName.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "B!";

  function pick(file: File | undefined) {
    if (!file) return;
    setResult(null);
    start(async () => {
      try {
        const fd = new FormData();
        fd.set("logo", new File([await squareJpeg(file)], "logo.jpg", { type: "image/jpeg" }));
        const r = await uploadLogo(null, fd);
        setResult(r.ok ? { ok: true, text: r.message ?? "Saved." } : { ok: false, text: r.error });
      } catch (err) {
        setResult({ ok: false, text: err instanceof Error ? err.message : "Couldn't save the logo." });
      } finally {
        if (input.current) input.current.value = "";
      }
    });
  }

  return (
    <section className="card space-y-5">
      <div>
        <h2 className="h2">Your look on WhatsApp</h2>
        <p className="mt-1 text-sm text-muted">Make your chats stand out. Customers see your logo on the chat, on a welcome card when they first message, and on reminders.</p>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} alt={`${businessName} logo`} className="h-20 w-20 rounded-2xl border border-line object-cover" />
        ) : (
          <span className="grid h-20 w-20 place-items-center rounded-2xl bg-sun-500 font-display text-2xl font-extrabold text-ink" aria-hidden="true">{initials}</span>
        )}
        <div className="space-y-2">
          <p className="text-sm font-semibold">{logo ? "Your logo" : "No logo yet"}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-navy" disabled={pending} onClick={() => input.current?.click()}>
              {pending ? "Saving…" : logo ? "Change logo" : "Add your logo"}
            </button>
            {logo && (
              <button
                type="button"
                className="btn-secondary"
                disabled={pending}
                onClick={() => start(async () => { const r = await removeLogo(); setResult(r.ok ? { ok: true, text: r.message ?? "Removed." } : { ok: false, text: r.error }); })}
              >
                Remove
              </button>
            )}
          </div>
          <p className="text-xs text-muted">JPG or PNG. We&apos;ll make it square, so keep the logo in the middle.</p>
        </div>
        <input ref={input} type="file" accept="image/png,image/jpeg" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} aria-label="Logo picture" />
      </div>
      {result && <p className={`text-sm ${result.ok ? "text-emerald-700" : "text-red-700"}`} role="status">{result.text}</p>}

      <div className="space-y-3 border-t border-line pt-5">
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={cardOn}
            disabled={pending}
            onChange={(e) => {
              const on = e.target.checked;
              setCardOn(on);
              start(async () => { const r = await setWelcomeCard(on); if (!r.ok) setCardOn(!on); });
            }}
          />
          <span>
            <span className="font-semibold">Send a welcome card to new customers</span>
            <br />
            <span className="text-muted">When someone messages you for the first time, they get this card just before {assistant}&apos;s first reply.</span>
          </span>
        </label>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={card} alt="Your welcome card" className={`w-full max-w-md rounded-xl border border-line shadow-sm transition ${cardOn ? "" : "opacity-40"}`} />
      </div>

      <p className="border-t border-line pt-5 text-sm text-muted">
        <span className="font-semibold text-ink">Tap buttons: </span>
        {assistant} offers times and choices as buttons customers can tap, like &quot;Tue 9am&quot; or &quot;Yes, book it&quot;. Nothing to set up.
      </p>
    </section>
  );
}
