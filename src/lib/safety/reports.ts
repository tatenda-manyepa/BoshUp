/**
 * "Report this business": what people can report, and checking the form.
 * Kept free of server code so it can be unit tested.
 */
import { z } from "zod";

export const REPORT_REASONS = [
  { id: "fraud", label: "Fraud or a scam" },
  { id: "deposit", label: "Took a deposit or payment, then didn't do the work" },
  { id: "no_show", label: "Didn't turn up and won't reply" },
  { id: "impersonation", label: "Pretending to be another business or person" },
  { id: "abuse", label: "Abusive, threatening or discriminatory messages" },
  { id: "spam", label: "Spam or messages I didn't ask for" },
  { id: "other", label: "Something else" },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]["id"];

export const reasonLabel = (id: string) => REPORT_REASONS.find((r) => r.id === id)?.label ?? id;

const optional = (max: number) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : undefined), z.string().max(max).optional());

export const ReportForm = z
  .object({
    business_id: z.preprocess((v) => (typeof v === "string" && v ? v : undefined), z.string().uuid().optional()),
    business_name: optional(200),
    business_phone: optional(40),
    reason: z.enum(REPORT_REASONS.map((r) => r.id) as [ReportReason, ...ReportReason[]], { message: "Pick what happened." }),
    details: z.string().trim().min(20, "Tell us a little more: at least a sentence or two.").max(5000, "Please keep it under 5,000 characters."),
    reporter_name: optional(200),
    reporter_contact: optional(200),
  })
  .refine((v) => v.business_id || v.business_name || v.business_phone, {
    message: "Tell us the business's name or the WhatsApp number you were talking to.",
    path: ["business_name"],
  });

export type ReportInput = z.infer<typeof ReportForm>;

/** Digits only, UK numbers as 44…, so "07700 900123" and "+44 7700 900123" match. */
export function normalisePhone(value: string | undefined | null): string | null {
  if (!value) return null;
  let d = value.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("0")) d = `44${d.slice(1)}`;
  return d.length >= 9 ? d : null;
}

/** At most this many reports an hour from one connection, to keep the form from being flooded. */
export const REPORTS_PER_HOUR = 5;
