"use server";
import { isAvatarId } from "@/lib/avatars";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { companyCanTrade, getCompany, normaliseCompanyNumber, searchCompanies, type CompanyMatch } from "@/lib/companies-house";
import { env } from "@/lib/env";
import { checkPostcode as checkPostcodeOnline, normalisePostcode } from "@/lib/geo";
import { createAdminClient } from "@/lib/supabase/admin";
import { tradeDefaults } from "@/lib/trade-defaults";

const Time = z.string().regex(/^\d{2}:\d{2}$/);

const Setup = z.object({
  businessType: z.string().min(1),
  trade: z.string().trim().min(2, "Tell us what you do.").max(60),
  tradeIsNew: z.boolean().default(false),
  // Other trades they do too, e.g. a plumber who also does hair.
  extraTrades: z
    .array(z.object({ name: z.string().trim().min(2).max(60), isNew: z.boolean().default(false) }))
    .max(3)
    .default([]),
  workMode: z.enum(["mobile", "premises", "both"]),
  // Optional: freelancers and sole traders without a trading name use their own name.
  businessName: z.string().trim().max(80).optional().default(""),
  ownerName: z.string().trim().min(1, "Add your first name.").max(60),
  ownerMobile: z.string().trim().max(20).optional().default(""),
  legalType: z.enum(["sole_trader", "partnership", "limited"]),
  companyNumber: z.string().trim().max(10).optional().default(""),
  postcode: z.string().trim().max(10).optional().default(""),
  travelRadiusMiles: z.number().int().min(1).max(100),
  bookingMode: z.enum(["approve", "auto"]),
  agentName: z.string().trim().min(2, "Give your assistant a name (2 to 20 letters).").max(20).regex(/^[\p{L}\p{N} .'!-]+$/u, "Keep your assistant's name to letters and numbers.").default("Jo"),
  agentAvatar: z.string().refine(isAvatarId, "Pick one of the faces.").default("jo"),
  services: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(80),
        duration_minutes: z.number().int().min(5).max(1440),
        price_from_pence: z.number().int().min(0).nullable(),
        price_note: z.string().max(60).nullable().optional(),
        deposit_pence: z.number().int().min(0),
        questions: z.array(z.string().trim().max(160, "Keep each question under 160 characters.")).max(10, "Up to 10 questions per service."),
        location: z.enum(["any", "customer", "business"]).default("any"),
        trade: z.string().trim().max(60).optional(),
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

  if (!s.ownerMobile) return { error: "Add your mobile." };
  const ownerMobile = toE164(s.ownerMobile);
  if (!ownerMobile) return { error: "That mobile number doesn't look right. Try 07… or +44…" };

  // Business checks: a code to the owner's mobile, and Companies House for limited companies.
  let mobileVerifiedAt: string | null = null;
  if (env.mobileCodeAtSignup()) {
    if (!ownerMobile) return { error: "Add your mobile so we can text you a code." };
    mobileVerifiedAt = await mobileVerifiedFor(ownerMobile);
    if (!mobileVerifiedAt) return { error: "Please confirm your mobile with the code we texted you." };
  }
  let company: CompanyMatch | null = null;
  if (s.legalType === "limited") {
    const number = normaliseCompanyNumber(s.companyNumber);
    if (!number) return { error: "Find your company on Companies House, or pick sole trader." };
    // Limited companies must be a real, trading company on Companies House. No key, no unchecked sign-ups.
    if (!env.companiesHouseKey()) return { error: "We can't check companies on Companies House just now. Please try again later." };
    company = await getCompany(number).catch(() => null);
    if (!company) return { error: "We couldn't find that company on Companies House. Check the number and try again." };
    if (!companyCanTrade(company.status)) return { error: `Companies House lists ${company.name} as ${company.status.replace(/-/g, " ")}, so it can't be used to sign up.` };
  }
  const words = tradeDefaults(s.businessType);
  if (s.businessName.length === 1) return { error: "That business name looks too short. Leave it blank if you work under your own name." };
  const businessName = s.businessName || s.ownerName;
  // Every trade they do, e.g. "Plumber & Hairdresser". BoshUp! uses it to describe the business.
  const trades = [s.trade, ...s.extraTrades.map((t) => t.name)].filter((t, i, all) => all.findIndex((x) => x.toLowerCase() === t.toLowerCase()) === i);
  if (s.hours.some((h) => h.end <= h.start)) return { error: "Each day's finish time must be after its start time." };

  // Every business gives a real UK postcode: it's checked against Royal Mail's list via postcodes.io.
  if (!s.postcode) return { error: "Add your business postcode." };
  const pc = normalisePostcode(s.postcode);
  if (!pc) return { error: "That postcode doesn't look right. Use the full postcode, e.g. M1 1AE." };
  const found = await checkPostcodeOnline(pc);
  if (found.status === "not_found") return { error: `We can't find ${pc}. Check your postcode and try again.` };
  const home = found.status === "found" ? found : { lat: NaN, lng: NaN, postcode: pc };
  const mobile = s.workMode !== "premises";

  // The user is verified above; the secret key lets us create the business and
  // its starter data in one go (RLS would need the membership row first).
  const db = createAdminClient();
  const { data: existing } = await db.from("business_members").select("business_id").eq("user_id", userId).limit(1).maybeSingle();
  if (existing) redirect("/app");

  const { data: business, error } = await db
    .from("businesses")
    .insert({
      owner_id: userId,
      name: businessName,
      business_type: s.businessType,
      trade: trades.join(" & "),
      work_mode: s.workMode,
      owner_name: s.ownerName,
      agent_name: s.agentName,
      agent_avatar: s.agentAvatar,
      owner_mobile: ownerMobile,
      owner_mobile_verified_at: mobileVerifiedAt,
      legal_type: s.legalType,
      company_number: company?.number ?? null,
      company_name: company?.name ?? null,
      company_status: company?.status ?? null,
      company_checked_at: company && company.status !== "unchecked" ? new Date().toISOString() : null,
      // Everything on from day one, in the trade's own words.
      reminders_enabled: true,
      checklist_enabled: true,
      feedback_enabled: true,
      aftercare_enabled: true,
      reminder_note: words.reminderNote,
      job_checklist: words.checklist,
      feedback_questions: words.feedbackQuestions,
      aftercare_message: words.aftercare,
      home_postcode: home.postcode,
      home_lat: Number.isNaN(home.lat) ? null : home.lat,
      home_lng: Number.isNaN(home.lng) ? null : home.lng,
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
        // Where each service happens only matters when they work both ways.
        location: s.workMode === "both" ? x.location : "any",
        trade: x.trade || s.trade,
        sort: i,
      })),
    ),
    db.from("working_hours").insert(
      s.hours.map((h) => ({ business_id: business.id, weekday: h.weekday, start_time: h.start, end_time: h.end })),
    ),
  ]);
  if (svc.error || hrs.error) return { error: `Saved your business but not everything else: ${svc.error?.message ?? hrs.error?.message}` };

  // Trades we don't list yet: count them so they can be approved for everyone.
  const newTrades = [...(s.tradeIsNew ? [s.trade] : []), ...s.extraTrades.filter((t) => t.isNew).map((t) => t.name)];
  for (const name of newTrades) {
    const { error: tradeError } = await db.rpc("record_trade_suggestion", { p_name: name, p_business: business.id });
    if (tradeError) console.error("record_trade_suggestion failed", tradeError.message);
  }

  redirect("/app?welcome=1");
}

// ---- Business checks ----------------------------------------------------------

/** When the signed-in user confirmed this mobile with a code, or null. */
async function mobileVerifiedFor(e164: string): Promise<string | null> {
  const { supabase } = await requireUser();
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user?.phone || !user.phone_confirmed_at) return null;
  return user.phone.replace(/\D/g, "") === e164.replace(/\D/g, "") ? user.phone_confirmed_at : null;
}

export type CodeResult = { ok: true; verified?: boolean } | { ok: false; error: string };

/** Checks the postcode on the "About you" step, so a typo is caught straight away. */
export async function checkPostcode(postcode: string): Promise<{ ok: true; postcode: string } | { ok: false; error: string }> {
  await requireUser();
  const pc = normalisePostcode(postcode);
  if (!pc) return { ok: false, error: "That postcode doesn't look right. Use the full postcode, e.g. M1 1AE." };
  const r = await checkPostcodeOnline(pc);
  if (r.status === "not_found") return { ok: false, error: `We can't find ${pc}. Check your postcode and try again.` };
  return { ok: true, postcode: r.status === "found" ? r.postcode : pc };
}

/** Text a 6-digit code to the owner's mobile (Supabase Auth sends it by SMS). */
export async function sendMobileCode(mobile: string): Promise<CodeResult> {
  const { supabase } = await requireUser();
  const e164 = toE164(mobile);
  if (!e164) return { ok: false, error: "That mobile number doesn't look right. Try 07… or +44…" };
  if (await mobileVerifiedFor(e164)) return { ok: true, verified: true };
  const { error } = await supabase.auth.updateUser({ phone: e164 });
  if (error) {
    if (/already|registered|exists/i.test(error.message)) return { ok: false, error: "That mobile is already on another BoshUp! account." };
    if (/rate|seconds|too many/i.test(error.message)) return { ok: false, error: "Please wait a minute before asking for another code." };
    console.error("Sending mobile code failed", error.message);
    return { ok: false, error: "We couldn't text that number just now. Check it and try again." };
  }
  return { ok: true };
}

export async function checkMobileCode(mobile: string, code: string): Promise<CodeResult> {
  const { supabase } = await requireUser();
  const e164 = toE164(mobile);
  if (!e164 || !/^\d{6}$/.test(code.trim())) return { ok: false, error: "Enter the 6-digit code from the text." };
  const { error } = await supabase.auth.verifyOtp({ phone: e164, token: code.trim(), type: "phone_change" });
  if (error) return { ok: false, error: "That code didn't work. Check it, or send a new one." };
  return { ok: true, verified: true };
}

/** Companies House search for the sign-up form: by name or company number. */
export async function findCompanies(query: string): Promise<{ ok: true; matches: CompanyMatch[] } | { ok: false; error: string }> {
  await requireUser();
  if (!env.companiesHouseKey()) return { ok: false, error: "lookup_off" };
  try {
    return { ok: true, matches: await searchCompanies(query.slice(0, 100)) };
  } catch (err) {
    console.error("Companies House search failed", err);
    return { ok: false, error: "Companies House isn't answering just now. Try again in a moment." };
  }
}
