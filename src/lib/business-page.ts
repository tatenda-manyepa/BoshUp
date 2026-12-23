/**
 * Each business's booking page, boshup.kai-teq.com/b/<slug>: the address
 * customers can be sent to, and the link Stripe is given. It isn't a website,
 * so never call it one to owners.
 */

export const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Addresses owners can't pick, so pages never look like BoshUp! itself. */
export const RESERVED_SLUGS = new Set(["boshup", "kai-teq", "kaiteq", "admin", "support", "help", "app", "login", "signup", "pay", "paid", "report"]);

/** "Kinte Kunta's Plumbing" → "kinte-kuntas-plumbing" (same rule as the database). */
export function slugify(name: string): string {
  const s = name
    .toLowerCase()
    .replace(/'/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 50)
    .replace(/^-+|-+$/g, "");
  return s || "business";
}

export function pageUrl(appUrl: string, slug: string): string {
  return `${appUrl.replace(/\/$/, "")}/b/${slug}`;
}

/** "DE1 1FB" → "DE1": the area only, never the full address. */
export function outwardCode(postcode: string | null | undefined): string | null {
  const p = (postcode ?? "").trim().toUpperCase().replace(/\s+/g, " ");
  if (!p) return null;
  const m = p.match(/^([A-Z]{1,2}\d[A-Z\d]?)\s?\d[A-Z]{2}$/);
  return m ? m[1] : p.split(" ")[0] || null;
}

/** A wa.me link to the business's WhatsApp number with a first message ready. */
export function bookOnWhatsApp(displayPhone: string | null | undefined, businessName: string, service?: string): string | null {
  const digits = (displayPhone ?? "").replace(/\D/g, "");
  if (digits.length < 8) return null;
  const text = service ? `Hi ${businessName}, I'd like to book a ${service.toLowerCase()}.` : `Hi ${businessName}, I'd like to book.`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

/** What Stripe gets as the business description when there's nothing better. */
export function productDescription(b: { name: string; trade?: string | null; work_mode?: string | null; home_postcode?: string | null }): string {
  const what = (b.trade || "Local services").trim();
  const where = outwardCode(b.home_postcode);
  const how = b.work_mode === "premises" ? "at our premises" : b.work_mode === "both" ? "at our premises or at customers' homes" : "at customers' homes";
  return `${what} ${how}${where ? ` around ${where}` : ""}, booked by WhatsApp through BoshUp!. Customers pay deposits or the bill after the job by card.`.slice(0, 400);
}
