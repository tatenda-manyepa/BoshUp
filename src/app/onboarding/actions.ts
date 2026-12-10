"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { lookupPostcode, normalisePostcode } from "@/lib/geo";
import { createAdminClient } from "@/lib/supabase/admin";

const Time = z.string().regex(/^\d{2}:\d{2}$/);

const Setup = z.object({
  businessType: z.string().min(1),
  trade: z.string().trim().min(2, "Tell us what you do.").max(60),
  tradeIsNew: z.boolean().default(false),
  workMode: z.enum(["mobile", "premises", "both"]),
  businessName: z.string().trim().min(2, "Add your business name.").max(80),
  ownerName: z.string().trim().min(1, "Add your first name.").max(60),
  ownerMobile: z.string().trim().max(20).optional().default(""),
  postcode: z.string().trim().max(10).optional().default(""),
  travelRadiusMiles: z.number().int().min(1).max(100),
  bookingMode: z.enum(["approve", "auto"]),
  services: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(80),
        duration_minutes: z.number().int().min(5).max(1440),
        price_from_pence: z.number().int().min(0).nullable(),
        price_note: z.string().max(60).nullable().optional(),
        deposit_pence: z.number().int().min(0),
        questions: z.array(z.string().max(160)).max(10),
      }),
    )
    .min(1, "Add at least one service."),
  hours: z
    .array(z.object({ weekday: z.number().int().min(1).max(7), start: Time, end: Time }))
    .min(1, "Pick at least one working day."),
});

export type SetupInput = z.input<typeof Setup>;

function toE164(uk: string): string | null {
  const digits = uk.replace(/[^\d+]/g, "");
  if (!digits) return null;
  if (digits.startsWith("+")) return /^\+\d{8,15}$/.test(digits) ? digits : null;
  if (digits.startsWith("07") && digits.length === 11) return `+44${digits.slice(1)}`;
  if (digits.startsWith("447") && digits.length === 12) return `+${digits}`;
  return null;
}

export async function completeSetup(input: SetupInput): Promise<{ error: string } | void> {
  const { userId } = await requireUser();
  const parsed = Setup.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const s = parsed.data;

  const ownerMobile = s.ownerMobile ? toE164(s.ownerMobile) : null;
  if (s.ownerMobile && !ownerMobile) return { error: "That mobile number doesn't look right. Try 07… or +44…" };
  if (s.hours.some((h) => h.end <= h.start)) return { error: "Each day's finish time must be after its start time." };

  let home: { lat: number; lng: number; postcode: string } | null = null;
  if (s.postcode) {
    const pc = normalisePostcode(s.postcode);
    if (!pc) return { error: "That postcode doesn't look right. Use the full postcode, e.g. M1 1AE." };
    home = (await lookupPostcode(pc)) ?? { lat: NaN, lng: NaN, postcode: pc };
  }
  const mobile = s.workMode !== "premises";
  if (mobile && !home) return { error: "Add your base postcode so BoshUp! knows which areas you cover." };

  // The user is verified above; the secret key lets us create the business and
  // its starter data in one go (RLS would need the membership row first).
  const db = createAdminClient();
  const { data: existing } = await db.from("business_members").select("business_id").eq("user_id", userId).limit(1).maybeSingle();
  if (existing) redirect("/app");

  const { data: business, error } = await db
    .from("businesses")
    .insert({
      owner_id: userId,
      name: s.businessName,
      business_type: s.businessType,
      trade: s.trade,
      work_mode: s.workMode,
      owner_name: s.ownerName,
      owner_mobile: ownerMobile,
      home_postcode: home?.postcode ?? null,
      home_lat: home && !Number.isNaN(home.lat) ? home.lat : null,
      home_lng: home && !Number.isNaN(home.lng) ? home.lng : null,
      travel_radius_miles: mobile ? s.travelRadiusMiles : 0,
      booking_mode: s.bookingMode,
      onboarding_complete: true,
    })
    .select("id")
    .single();
  if (error || !business) return { error: `Couldn't create your business: ${error?.message}` };

  const [svc, hrs] = await Promise.all([
    db.from("services").insert(
      s.services.map((x, i) => ({
        business_id: business.id,
        name: x.name,
        duration_minutes: x.duration_minutes,
        price_from_pence: x.price_from_pence,
        price_note: x.price_note || null,
        deposit_pence: x.deposit_pence,
        questions: x.questions.filter(Boolean),
        sort: i,
      })),
    ),
    db.from("working_hours").insert(
      s.hours.map((h) => ({ business_id: business.id, weekday: h.weekday, start_time: h.start, end_time: h.end })),
    ),
  ]);
  if (svc.error || hrs.error) return { error: `Saved your business but not everything else: ${svc.error?.message ?? hrs.error?.message}` };

  // A trade we don't list yet: count it so it can be approved for everyone.
  if (s.tradeIsNew) {
    const { error: tradeError } = await db.rpc("record_trade_suggestion", { p_name: s.trade, p_business: business.id });
    if (tradeError) console.error("record_trade_suggestion failed", tradeError.message);
  }

  redirect("/app?welcome=1");
}
