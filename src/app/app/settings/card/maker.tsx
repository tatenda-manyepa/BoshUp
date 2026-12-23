"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { CARD_ICONS, CardFace, CardIcon } from "@/components/business-card";
import { initials, type CardDetails, type CardPicture } from "@/lib/cards/rules";
import { saveCard } from "./actions";

type Slot = "logo" | "photo" | "work";
const SHAPE: Record<Slot, [number, number]> = { logo: [640, 640], photo: [640, 640], work: [1280, 720] };
const PICTURES: { id: CardPicture; label: string }[] = [
  { id: "logo", label: "Logo" },
  { id: "photo", label: "Photo of you" },
  { id: "initials", label: "Initials" },
];

/** Crops to the card's shape and shrinks in the browser, so big phone photos save quickly. Logos are fitted whole, not cropped. */
async function prepare(file: File, slot: Slot): Promise<File> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("We can't read that picture. Try a JPG or PNG."));
      i.src = url;
    });
    const [w, h] = SHAPE[slot];
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Your browser couldn't prepare the picture.");
    ctx.fillStyle = "#ffffff"; // see-through logos get a white background
    ctx.fillRect(0, 0, w, h);
    const fit = slot === "logo" ? Math.min : Math.max;
    const scale = fit(w / img.naturalWidth, h / img.naturalHeight);
    const [dw, dh] = [img.naturalWidth * scale, img.naturalHeight * scale];
    ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (!blob) throw new Error("Your browser couldn't prepare the picture.");
    return new File([blob], `${slot}.jpg`, { type: "image/jpeg" });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The card maker: details on one side, the card filling itself in on the other. */
export function CardMaker({ start, logo, photo, work, saved }: { start: CardDetails; logo: string | null; photo: string | null; work: string | null; saved: boolean }) {
  const [card, setCard] = useState<CardDetails>({ name: start.name, role: start.role, business_name: start.business_name, tagline: start.tagline, phone: start.phone, email: start.email, picture: start.picture });
  const [shown, setShown] = useState<Record<Slot, string | null>>({ logo, photo, work });
  const [files, setFiles] = useState<Partial<Record<Slot, File>>>({});
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startSaving] = useTransition();
  const previews = useRef<string[]>([]);
  useEffect(() => {
    const made = previews.current;
    return () => made.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const set = (key: keyof CardDetails, value: string) => {
    setCard((c) => ({ ...c, [key]: value }));
    setResult(null);
  };

  async function pick(slot: Slot, input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    try {
      const ready = await prepare(file, slot);
      const url = URL.createObjectURL(ready);
      previews.current.push(url);
      setFiles((f) => ({ ...f, [slot]: ready }));
      setShown((s) => ({ ...s, [slot]: url }));
      setResult(null);
    } catch (err) {
      setResult({ ok: false, text: err instanceof Error ? err.message : "We can't read that picture." });
    }
  }

  function save() {
    const form = new FormData();
    for (const [key, value] of Object.entries(card)) form.set(key, value ?? "");
    // Only what the card uses: a logo picked and then swapped for initials isn't uploaded.
    for (const slot of ["logo", "photo"] as const) if (card.picture === slot && files[slot]) form.set(slot, files[slot]);
    if (files.work) form.set("work", files.work);
    if (!shown.work) form.set("remove_work", "1");
    startSaving(async () => {
      try {
        const r = await saveCard(form);
        if (r.ok) setFiles((f) => ({ ...f, work: undefined, ...(card.picture === "initials" ? {} : { [card.picture]: undefined }) }));
        setResult(r.ok ? { ok: true, text: r.message ?? "Saved." } : { ok: false, text: r.error });
      } catch {
        setResult({ ok: false, text: "We couldn't save your card. Check your connection and try again." });
      }
    });
  }

  const main = card.picture === "initials" ? null : shown[card.picture];
  const field = (key: "name" | "role" | "business_name" | "tagline" | "phone" | "email", label: string, max: number, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="text-sm">
      {label}
      <input className="input mt-1" name={key} maxLength={max} value={card[key] ?? ""} onChange={(e) => set(key, e.target.value)} {...extra} />
    </label>
  );
  const upload = (slot: Slot, label: string) => (
    <label className="btn-navy cursor-pointer focus-within:ring-4 focus-within:ring-sun-500/50">
      {label}
      <input type="file" accept="image/*" className="sr-only" onChange={(e) => pick(slot, e.target)} />
    </label>
  );

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
      <form className="card space-y-6" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="grid gap-4 sm:grid-cols-2">
          <h2 className="h2 sm:col-span-2">Your details</h2>
          {field("name", "Your name", 60, { required: true, autoComplete: "name" })}
          {field("role", "Your role", 40, { placeholder: "e.g. Owner" })}
          {field("business_name", "Business name (optional)", 60, { autoComplete: "organization" })}
          {field("tagline", "What you do", 90, { placeholder: "e.g. Plumber · Covering DE1 and nearby" })}
          {field("phone", "Phone", 30, { type: "tel", autoComplete: "tel" })}
          {field("email", "Email", 120, { type: "email", autoComplete: "email" })}
          <p className="hint sm:col-span-2">Anyone you share the card with sees these, so only add a number and email you&apos;re happy to give out.</p>
        </div>

        <fieldset className="border-t border-line pt-5">
          <legend className="sr-only">Main picture</legend>
          <h2 className="h2" aria-hidden="true">Main picture</h2>
          <p className="mt-1 text-sm text-muted">No logo? Use a photo of you, or just your initials.</p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {PICTURES.map((p) => (
              <label key={p.id} className={`choice flex min-h-[48px] cursor-pointer items-center justify-center px-2 text-center font-semibold focus-within:ring-4 focus-within:ring-sun-500/40 ${card.picture === p.id ? "choice-on" : ""}`}>
                <input type="radio" name="picture" value={p.id} checked={card.picture === p.id} onChange={() => set("picture", p.id)} className="sr-only" />
                {p.label}
              </label>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
            {card.picture === "logo" && upload("logo", shown.logo ? "Change logo" : "Add your logo")}
            {card.picture === "photo" && upload("photo", shown.photo ? "Change photo" : "Add a photo of you")}
            {card.picture === "initials" && <p className="text-muted">Your card shows <span className="font-semibold text-ink">{initials(card.name)}</span> on gold.</p>}
          </div>
        </fieldset>

        <div className="border-t border-line pt-5">
          <h2 className="h2">Photo of your work (optional)</h2>
          <p className="mt-1 text-sm text-muted">Goes across the top of the card. A wide photo works best.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {upload("work", shown.work ? "Change photo" : "Add a photo")}
            {shown.work && (
              <button type="button" className="btn-secondary" onClick={() => { setShown((s) => ({ ...s, work: null })); setFiles((f) => ({ ...f, work: undefined })); setResult(null); }}>
                Remove
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
          <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : saved ? "Save changes" : "Save my card"}</button>
          <span role="status" className={`text-sm ${result?.ok ? "text-emerald-700" : "text-red-700"}`}>{result?.text}</span>
        </div>
      </form>

      <section aria-label="Preview" className="lg:sticky lg:top-6">
        <p className="mb-3 text-sm font-semibold">Preview</p>
        <CardFace card={card} main={main} work={shown.work} heading="p">
          <div className="btn-primary pointer-events-none mt-5 min-h-[54px] w-full rounded-2xl text-base" aria-hidden="true">
            <CardIcon d={CARD_ICONS.chat} /> Book on WhatsApp
          </div>
        </CardFace>
        <p className="hint mt-3">Book on WhatsApp shows once your WhatsApp number is connected. Until then the button is Save contact.</p>
      </section>
    </div>
  );
}
