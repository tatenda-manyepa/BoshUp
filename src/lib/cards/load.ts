import "server-only";
import { cache } from "react";
import { bookOnWhatsApp, pageUrl } from "@/lib/business-page";
import { env } from "@/lib/env";
import { canAnswerCustomers, isSuspended } from "@/lib/plans";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Business } from "@/lib/types";
import { logoUrl } from "@/lib/whatsapp/branding";
import { CARD_TOKEN_RE, cardEarned, offerEnds, type BusinessCard } from "./rules";

export const cardLink = (token: string) => `${env.appUrl().replace(/\/$/, "")}/c/${token}`;

/** When the free card offer closes, from LAUNCH_DATE in Netlify. */
export const cardOfferEnds = () => offerEnds(env.launchDate());

const file = (path: string | null | undefined) => logoUrl({ logo_path: path });

/** The pictures a card shows: the main one (null means initials) and the photo of their work. */
export function cardPictures(card: Pick<BusinessCard, "picture" | "logo_path" | "photo_path" | "work_path">, b: Pick<Business, "logo_path">) {
  return {
    main: card.picture === "logo" ? (file(card.logo_path) ?? logoUrl(b)) : card.picture === "photo" ? file(card.photo_path) : null,
    work: file(card.work_path),
  };
}

/** True once the card is theirs. Writes it down the first time, so it stays theirs if they leave. */
export async function unlockCard(card: BusinessCard, b: Business): Promise<boolean> {
  if (card.earned_at) return true;
  if (!cardEarned(b, cardOfferEnds())) return false;
  const { error } = await createAdminClient().from("business_cards").update({ earned_at: new Date().toISOString() }).eq("business_id", b.id).is("earned_at", null);
  if (error) console.error("Marking the card as earned failed", b.id, error.message);
  return true;
}

/**
 * A card by its link, for anyone. Null when it isn't theirs yet or KAI-TEQ has
 * suspended the business. Booking and prices only show while BoshUp! is
 * answering for them; the contact details stay either way.
 */
export const loadCard = cache(async (token: string) => {
  if (!CARD_TOKEN_RE.test(token)) return null;
  const db = createAdminClient();
  const { data: card } = await db.from("business_cards").select("*").eq("token", token).maybeSingle<BusinessCard>();
  if (!card) return null;
  const [{ data: b }, { data: wa }] = await Promise.all([
    db.from("businesses").select("*").eq("id", card.business_id).maybeSingle<Business>(),
    db.from("whatsapp_accounts").select("display_phone, status").eq("business_id", card.business_id).maybeSingle<{ display_phone: string | null; status: string }>(),
  ]);
  if (!b || isSuspended(b) || !(await unlockCard(card, b))) return null;
  const open = canAnswerCustomers(b);
  return {
    card,
    businessId: b.id,
    pictures: cardPictures(card, b),
    book: open && wa?.status === "connected" ? bookOnWhatsApp(wa.display_phone, b.name) : null,
    prices: open && b.slug && b.page_enabled !== false && b.onboarding_complete ? pageUrl(env.appUrl(), b.slug) : null,
  };
});
