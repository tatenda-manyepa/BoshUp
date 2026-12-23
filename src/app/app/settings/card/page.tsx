import type { Metadata } from "next";
import Link from "next/link";
import { DateTime } from "luxon";
import { QrCode } from "@/components/qr-code";
import { requireOwner } from "@/lib/auth";
import { cardLink, cardOfferEnds, cardPictures, unlockCard } from "@/lib/cards/load";
import { cardEarned, cardIncluded, startingCard, trialEnds, type BusinessCard } from "@/lib/cards/rules";
import { isPaidPlan } from "@/lib/plans";
import { createAdminClient } from "@/lib/supabase/admin";
import { logoUrl } from "@/lib/whatsapp/branding";
import { CardMaker } from "./maker";
import { CopyLink } from "./copy-link";

export const metadata: Metadata = { title: "Business card" };

export default async function CardSettings() {
  const { business: b, email } = await requireOwner();
  const db = createAdminClient();
  const [{ data: card, error }, { data: wa }] = await Promise.all([
    db.from("business_cards").select("*").eq("business_id", b.id).maybeSingle<BusinessCard>(),
    db.from("whatsapp_accounts").select("display_phone, status").eq("business_id", b.id).maybeSingle<{ display_phone: string | null; status: string }>(),
  ]);
  // Never show an empty form over a card that's really there.
  if (error) throw new Error(`Loading the business card failed: ${error.message}`);

  const offer = cardOfferEnds();
  const earned = card ? await unlockCard(card, b) : cardEarned(b, offer);
  const subscribed = isPaidPlan(b.plan);
  const included = cardIncluded(b, offer);
  // Once the offer has closed, the card comes with Pro and Growth.
  const offerOpen = !offer || new Date() < offer;
  const lastDay = offer && DateTime.fromJSDate(offer).minus({ minutes: 1 }).setZone("Europe/London").toFormat("d LLLL yyyy");
  const ends = DateTime.fromJSDate(trialEnds(b)).setZone(b.timezone).toFormat("d LLLL");
  const pictures = card ? cardPictures({ ...card, picture: "photo" }, b) : { main: null, work: null };
  const logo = card ? cardPictures({ ...card, picture: "logo" }, b).main : logoUrl(b);
  const link = card ? cardLink(card.token) : null;

  return (
    <div className="space-y-6">
      {earned && card && link ? (
        <section className="card flex flex-wrap items-center gap-6">
          <QrCode text={link} label="QR code for your card" className="h-32 w-32 shrink-0" />
          <div className="min-w-0 flex-1 basis-64">
            <h2 className="h2">Your card is ready</h2>
            <p className="mt-1 text-sm text-muted">Download it as a picture to send or print. The QR code on it opens your live card, where people can save your number, call or book.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <a href={`/c/${card.token}/picture`} download className="btn-primary">Download card</a>
              <CopyLink link={link} />
              <a href={link} target="_blank" rel="noopener noreferrer" className="btn-secondary">Open card</a>
            </div>
          </div>
        </section>
      ) : (
        <section className="card">
          <h2 className="h2">{offerOpen || included ? "Your free digital business card" : "Your digital business card"}</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            {earned
              ? "Check your details, add a picture and save. Then you can download it and share it."
              : included
                ? `Make it now. You can download and share it from ${ends}, when your 7-day free trial is over.`
                : subscribed
                  ? "The business card comes with Pro and Growth. Try it out here, then move up to download and share it."
                  : offerOpen
                    ? `Make it now. You can download and share it once you've picked a plan and your 7-day free trial is over (${ends}).${lastDay ? ` Free on every plan if you subscribe by ${lastDay}.` : ""}`
                    : `Make it now. You can download and share it once you're on Pro or Growth and your 7-day free trial is over (${ends}).`}
          </p>
          {!earned && !included && <Link href="/app/settings/billing" className="btn-secondary mt-4">See plans</Link>}
        </section>
      )}
      <CardMaker start={card ?? startingCard(b, { email, whatsapp: wa?.status === "connected" ? wa.display_phone : null })} logo={logo} photo={pictures.main} work={pictures.work} saved={Boolean(card)} />
    </div>
  );
}
