import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { SLUG_RE } from "@/lib/business-page";
import { canAnswerCustomers, isSuspended } from "@/lib/plans";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Business } from "@/lib/types";
import { cardUrl } from "@/lib/whatsapp/branding";
import { BusinessPageView, type PageService } from "./view";

export const dynamic = "force-dynamic";


/** One business's public page, by its address. Null when it's off or not open for customers. */
const loadPage = cache(async (slug: string) => {
  if (!SLUG_RE.test(slug)) return null;
  const db = createAdminClient();
  const { data: b } = await db.from("businesses").select("*").eq("slug", slug).maybeSingle<Business>();
  if (!b || b.page_enabled === false || !b.onboarding_complete || isSuspended(b)) return null;
  const [{ data: services }, { data: wa }] = await Promise.all([
    db.from("services").select("id, name, description, duration_minutes, price_from_pence, price_to_pence, price_note, deposit_pence, pay_in_full").eq("business_id", b.id).eq("active", true).order("sort").order("created_at").returns<PageService[]>(),
    db.from("whatsapp_accounts").select("display_phone, status").eq("business_id", b.id).maybeSingle<{ display_phone: string | null; status: string }>(),
  ]);
  const open = canAnswerCustomers(b) && wa?.status === "connected";
  return { b, services: services ?? [], phone: open ? (wa?.display_phone ?? null) : null };
});

export async function generateMetadata({ params }: PageProps<"/b/[slug]">): Promise<Metadata> {
  const page = await loadPage((await params).slug);
  if (!page) return { title: "Not found", robots: { index: false } };
  const { b } = page;
  const description = `${b.trade ? `${b.trade}. ` : ""}See services and prices, and book on WhatsApp any time with ${b.agent_name || "our AI assistant"}.`;
  return {
    title: { absolute: `${b.name} · Book on WhatsApp` },
    description,
    openGraph: { title: b.name, description, images: [{ url: cardUrl(b), width: 1200, height: 630 }] },
  };
}

export default async function BusinessPage({ params }: PageProps<"/b/[slug]">) {
  const page = await loadPage((await params).slug);
  if (!page) notFound();
  return <BusinessPageView b={page.b} services={page.services} phone={page.phone} />;
}
