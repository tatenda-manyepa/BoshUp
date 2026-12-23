import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CARD_ICONS, CardFace, CardIcon } from "@/components/business-card";
import { QrCode } from "@/components/qr-code";
import { cardLink, loadCard } from "@/lib/cards/load";
import { dialable } from "@/lib/cards/rules";
import { ShowQr } from "./show-qr";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/c/[token]">): Promise<Metadata> {
  const found = await loadCard((await params).token);
  if (!found) return { title: "Not found", robots: { index: false } };
  const { card } = found;
  const description = [card.role, card.business_name, card.tagline].filter(Boolean).join(" · ") || "Digital business card";
  return {
    title: { absolute: card.name },
    description,
    // A card is for the people it's shared with, not for search engines.
    robots: { index: false, follow: false },
    openGraph: { title: card.name, description, images: [{ url: `${cardLink(card.token)}/picture?view=1&v=${Date.parse(card.updated_at)}`, width: 1080, height: 1350 }] },
  };
}

const small = "grid min-h-[66px] place-items-center content-center gap-1 rounded-2xl border border-line bg-canvas text-[13px] font-semibold transition duration-300 hover:border-brand-100 hover:bg-brand-50";

/** Someone's digital business card, for whoever they share it with. */
export default async function CardPage({ params }: PageProps<"/c/[token]">) {
  const found = await loadCard((await params).token);
  if (!found) notFound();
  const { card, pictures, book, prices, businessId } = found;
  const link = cardLink(card.token);
  const save = `/c/${card.token}/contact`;
  const buttons = 2 + (card.phone ? 1 : 0) + (card.email ? 1 : 0) - (book ? 0 : 1);
  return (
    <main className="grid min-h-screen place-items-center content-center gap-5 px-4 py-8">
      <div className="w-full max-w-[420px]">
        <CardFace card={card} main={pictures.main} work={pictures.work}>
          {book ? (
            <a href={book} className="btn-primary mt-5 min-h-[54px] w-full rounded-2xl text-base" target="_blank" rel="noopener noreferrer">
              <CardIcon d={CARD_ICONS.chat} /> Book on WhatsApp
            </a>
          ) : (
            <a href={save} className="btn-primary mt-5 min-h-[54px] w-full rounded-2xl text-base">
              <CardIcon d={CARD_ICONS.save} /> Save contact
            </a>
          )}
          <div className="mt-2.5 grid gap-2.5" style={{ gridTemplateColumns: `repeat(${buttons}, minmax(0, 1fr))` }}>
            {book && <a href={save} className={small}><CardIcon d={CARD_ICONS.save} />Save</a>}
            {card.phone && <a href={`tel:${dialable(card.phone)}`} className={small}><CardIcon d={CARD_ICONS.call} />Call</a>}
            {card.email && <a href={`mailto:${card.email}`} className={small}><CardIcon d={CARD_ICONS.email} />Email</a>}
            <ShowQr className={small} name={card.name}><QrCode text={link} label={`QR code for ${card.name}'s card`} className="block h-auto w-full" /></ShowQr>
          </div>
          {prices && (
            <a href={prices} className="mt-4 flex min-h-[44px] items-center justify-between text-[15px] font-semibold transition duration-300 hover:text-brand-500">
              See services and prices <CardIcon d={CARD_ICONS.next} />
            </a>
          )}
        </CardFace>
        <p className="mt-5 text-center text-xs text-muted">
          Card from <Link href="/" className="font-semibold text-ink hover:underline">BoshUp!</Link> · <Link href="/privacy" className="hover:underline">Privacy</Link> · <Link href={`/report?b=${businessId}`} className="hover:underline">Report this business</Link>
        </p>
      </div>
    </main>
  );
}
