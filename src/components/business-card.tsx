import type { ReactNode } from "react";
import { initials, type CardDetails } from "@/lib/cards/rules";

export const CARD_ICONS = {
  chat: "M4 20l1.3-4A8 8 0 1 1 8.2 18.8Z",
  save: "M12 4v11m-4-4 4 4 4-4M5 17v3h14v-3",
  call: "m7 3 3 5-2 2a15 15 0 0 0 6 6l2-2 5 3c0 3-2 4-4 4C9 20 4 15 3 7c0-2 1-4 4-4Z",
  email: "M4 6h16v12H4zM4 7.5l8 6 8-6",
  qr: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM18 14h2M14 20h2",
  next: "m9 6 6 6-6 6",
};

export function CardIcon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** The face of the card, the same on the public page and in the maker's preview. Buttons go in `children`. */
export function CardFace({ card, main, work, children, heading: Name = "h1" }: { card: CardDetails; main: string | null; work: string | null; children?: ReactNode; heading?: "h1" | "p" }) {
  // Someone working under their own name doesn't need it on the card twice.
  const business = card.business_name && card.business_name.trim().toLowerCase() !== card.name.trim().toLowerCase() ? card.business_name : null;
  return (
    <div className="w-full overflow-hidden rounded-[28px] bg-white shadow-[0_24px_70px_-24px_rgba(13,33,61,0.4)]">
      <div className={`relative overflow-hidden bg-brand-700 text-white ${work ? "" : "px-7 pb-16 pt-7"}`}>
        {work ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={work} alt="Our work" className="aspect-[16/9] w-full object-cover" />
        ) : (
          <>
            <div className="pointer-events-none absolute -right-36 -top-24 h-64 w-64 rounded-full border-[34px] border-sun-500/10" aria-hidden="true" />
            <p className="relative font-display text-[26px] font-extrabold leading-tight tracking-[-0.03em] [overflow-wrap:anywhere]">{business ?? card.tagline}</p>
            {business && card.tagline && <p className="relative mt-1.5 text-sm text-white/75 [overflow-wrap:anywhere]">{card.tagline}</p>}
          </>
        )}
      </div>
      <div className="px-7 pb-6">
        {main ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={main} alt={card.picture === "logo" ? `${business ?? card.name} logo` : card.name} className="relative -mt-12 h-24 w-24 rounded-[26px] border-[5px] border-white bg-white object-cover" />
        ) : (
          <span className="relative -mt-12 grid h-24 w-24 place-items-center rounded-[26px] border-[5px] border-white bg-sun-500 font-display text-3xl font-extrabold tracking-[-0.03em] text-ink" aria-hidden="true">
            {initials(card.name)}
          </span>
        )}
        <Name className="mt-3.5 font-display text-[30px] font-extrabold leading-[1.1] tracking-[-0.035em] [overflow-wrap:anywhere]">{card.name || "Your name"}</Name>
        <p className="mt-1.5 text-[15px] text-muted [overflow-wrap:anywhere]">{[card.role, work ? business : null].filter(Boolean).join(" · ")}</p>
        {work && card.tagline && <p className="mt-0.5 text-[15px] text-muted [overflow-wrap:anywhere]">{card.tagline}</p>}
        {children}
        <dl className="mt-5 text-[14.5px]">
          {[["Phone", card.phone], ["Email", card.email]].map(([label, value]) =>
            value ? (
              <div key={label} className="flex justify-between gap-4 border-b border-line py-3">
                <dt className="text-muted">{label}</dt>
                <dd className="text-right font-semibold [overflow-wrap:anywhere]">{value}</dd>
              </div>
            ) : null,
          )}
        </dl>
      </div>
    </div>
  );
}
