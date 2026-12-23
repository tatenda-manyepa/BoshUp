"use server";
import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner } from "@/lib/auth";
import { cardOfferEnds } from "@/lib/cards/load";
import { cardEarned, cleanPhone, type BusinessCard } from "@/lib/cards/rules";
import { createAdminClient } from "@/lib/supabase/admin";
import { LOGO_BUCKET } from "@/lib/whatsapp/branding";
import type { ActionResult } from "../../actions";

const optional = (max: number, what: string) => z.string().trim().max(max, `Keep ${what} under ${max} characters.`).optional().transform((v) => v || null);

const Card = z.object({
  name: z.string().trim().min(2, "Add your name.").max(60, "Keep your name under 60 characters."),
  role: optional(40, "your role"),
  business_name: optional(60, "the business name"),
  tagline: optional(90, "what you do"),
  phone: optional(30, "the phone number"),
  email: z.union([z.literal(""), z.string().trim().max(120).email("That email address doesn't look right.")]).optional().transform((v) => v || null),
  picture: z.enum(["logo", "photo", "initials"]),
});

const FILES = [
  { field: "logo", column: "logo_path" },
  { field: "photo", column: "photo_path" },
  { field: "work", column: "work_path" },
] as const;

/** Saves the card. It can be made during the free trial; it goes live once it's earned (see cardEarned). */
export async function saveCard(form: FormData): Promise<ActionResult> {
  const { business } = await requireOwner();
  const parsed = Card.safeParse(Object.fromEntries([...form].filter(([, v]) => typeof v === "string")));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const c = parsed.data;
  if (!c.phone && !c.email) return { ok: false, error: "Add a phone number or an email, so people can reach you." };
  if (c.phone && !cleanPhone(c.phone)) return { ok: false, error: "That phone number doesn't look right." };

  const db = createAdminClient();
  const { data: old, error: loadError } = await db.from("business_cards").select("*").eq("business_id", business.id).maybeSingle<BusinessCard>();
  if (loadError) return { ok: false, error: "We couldn't save your card just now. Please try again." };

  const paths = { logo_path: old?.logo_path ?? null, photo_path: old?.photo_path ?? null, work_path: old?.work_path ?? null };
  const files = FILES.map((f) => ({ ...f, file: form.get(f.field) })).filter((f): f is typeof f & { file: File } => f.file instanceof File && f.file.size > 0);
  // The browser always sends a JPEG it has cropped and shrunk.
  for (const { file } of files) {
    const start = new Uint8Array(await file.slice(0, 3).arrayBuffer());
    if (file.type !== "image/jpeg" || start[0] !== 0xff || start[1] !== 0xd8 || start[2] !== 0xff) return { ok: false, error: "Use a JPG or PNG picture." };
    if (file.size > 900 * 1024) return { ok: false, error: "That picture is too big. Try another one." };
  }
  if (form.get("remove_work") === "1") paths.work_path = null;

  const uploaded: string[] = [];
  for (const { field, column, file } of files) {
    const path = `${business.id}/card-${field}-${randomBytes(6).toString("hex")}.jpg`;
    const { error } = await db.storage.from(LOGO_BUCKET).upload(path, await file.arrayBuffer(), { contentType: "image/jpeg", upsert: false });
    if (error) {
      if (uploaded.length) await db.storage.from(LOGO_BUCKET).remove(uploaded);
      return { ok: false, error: "We couldn't save that picture. Please try again." };
    }
    uploaded.push(path);
    paths[column] = path;
  }
  const missing = c.picture === "photo" ? !paths.photo_path : c.picture === "logo" ? !paths.logo_path && !business.logo_path : false;

  const { error } = missing
    ? { error: null }
    : await db.from("business_cards").upsert(
        {
          business_id: business.id,
          token: old?.token ?? randomBytes(9).toString("base64url"),
          ...c,
          ...paths,
          earned_at: old?.earned_at ?? (cardEarned(business, cardOfferEnds()) ? new Date().toISOString() : null),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "business_id" },
      );
  if (missing || error) {
    if (uploaded.length) await db.storage.from(LOGO_BUCKET).remove(uploaded);
    if (missing) return { ok: false, error: c.picture === "photo" ? "Add a photo of you, or pick initials." : "Add your logo, or pick initials." };
    console.error("Saving the business card failed", business.id, error?.message);
    return { ok: false, error: "We couldn't save your card just now. Please try again." };
  }
  const replaced = FILES.map(({ column }) => old?.[column]).filter((p): p is string => Boolean(p) && !Object.values(paths).includes(p!));
  if (replaced.length) await db.storage.from(LOGO_BUCKET).remove(replaced);
  revalidatePath("/app/settings/card");
  return { ok: true, message: "Your card is saved." };
}
