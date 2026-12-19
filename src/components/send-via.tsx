"use client";

export type Via = "whatsapp" | "text" | "email";

const LABEL: Record<Via, string> = { whatsapp: "WhatsApp", text: "Text message", email: "Email" };

/** Which ways we can reach someone, given what's filled in. WhatsApp comes first. */
export function viaOptions(phone: string, email: string, smsOn: boolean): { v: Via; off: boolean }[] {
  const out: { v: Via; off: boolean }[] = [];
  if (phone.trim()) out.push({ v: "whatsapp", off: false }, { v: "text", off: !smsOn });
  if (email.trim()) out.push({ v: "email", off: false });
  return out;
}

/** The best default: WhatsApp when there's a mobile, otherwise email. */
export function pickVia(current: Via, phone: string, email: string, smsOn: boolean): Via {
  const opts = viaOptions(phone, email, smsOn).filter((o) => !o.off);
  return opts.some((o) => o.v === current) ? current : (opts[0]?.v ?? "whatsapp");
}

/** "Send by" chips: WhatsApp, Text message, Email. */
export function SendVia({ phone, email, smsOn, value, onChange, small }: { phone: string; email: string; smsOn: boolean; value: Via; onChange: (v: Via) => void; small?: boolean }) {
  const opts = viaOptions(phone, email, smsOn);
  if (!opts.length) return null;
  return (
    <div className={`flex flex-wrap items-center gap-1.5 ${small ? "text-xs" : "text-sm"}`} role="radiogroup" aria-label="Send by">
      <span className="mr-1 text-muted">Send by</span>
      {opts.map(({ v, off }) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          disabled={off}
          title={off ? "Texts are coming soon" : undefined}
          onClick={() => onChange(v)}
          className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition duration-200 ${value === v ? "border-ink bg-ink text-white" : "border-line bg-white text-ink hover:border-ink/40"} ${off ? "cursor-not-allowed opacity-40" : ""}`}
        >
          {LABEL[v]}
        </button>
      ))}
    </div>
  );
}

/**
 * Open a tab now, while the click still counts, so we can point it at
 * WhatsApp once the server has made the link (browsers block pop-ups opened later).
 */
export function openWhatsAppTab(): Window | null {
  try {
    return window.open("about:blank", "_blank");
  } catch {
    return null;
  }
}

export function finishWhatsAppTab(tab: Window | null, url: string | null) {
  if (!tab) return;
  if (url) tab.location.href = url;
  else tab.close();
}
