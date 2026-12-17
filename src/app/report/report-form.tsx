"use client";
import Link from "next/link";
import { useActionState } from "react";
import { REPORT_REASONS } from "@/lib/safety/reports";
import { submitReport, type ReportState } from "./actions";

/** Fields whose errors show under the field itself. */
const INLINE = ["business_name", "reason", "details"];

export function ReportForm({ businessId, businessName }: { businessId?: string; businessName?: string }) {
  const [state, action, pending] = useActionState<ReportState, FormData>(submitReport, {});

  if (state.ok) {
    return (
      <div className="animate-rise" role="status">
        <span className="mb-4 grid h-11 w-11 place-items-center rounded-full bg-sun-500/20 text-xl" aria-hidden="true">✓</span>
        <h2 className="h1 mb-2 text-2xl">Thanks, we&apos;ve got it</h2>
        <p className="text-sm leading-relaxed text-muted">
          A person at KAI-TEQ will read your report, usually within one working day. If we need more from you, we&apos;ll use the contact details you gave.
        </p>
        <p className="mt-4 text-sm leading-relaxed text-muted">
          If you&apos;ve lost money, also contact your bank straight away and report it to Action Fraud on 0300 123 2040 or at actionfraud.police.uk. If anyone is in danger, call 999.
        </p>
        <Link href="/" className="btn-secondary mt-6 w-full">Done</Link>
      </div>
    );
  }

  const err = (field: string) => (state.field === field ? state.error : undefined);

  return (
    <form action={action} className="space-y-4" noValidate>
      {businessId && <input type="hidden" name="business_id" value={businessId} />}
      <div className="hidden" aria-hidden="true">
        <label>Website <input name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>

      {businessName ? (
        <div className="rounded-xl bg-brand-50 px-4 py-3 text-sm">
          Reporting <strong className="text-ink">{businessName}</strong>
        </div>
      ) : (
        <>
          <div>
            <label className="label" htmlFor="business_name">Business name</label>
            <input className="input" id="business_name" name="business_name" maxLength={200} />
          </div>
          <div>
            <label className="label" htmlFor="business_phone">Their WhatsApp number</label>
            <input className="input" id="business_phone" name="business_phone" type="tel" inputMode="tel" maxLength={40} placeholder="07700 900123" />
            <p className="hint">The number you were messaging. Give the name, the number or both.</p>
            {err("business_name") && <p className="mt-1 text-sm text-red-700">{err("business_name")}</p>}
          </div>
        </>
      )}

      <fieldset>
        <legend className="label">What happened?</legend>
        <div className="mt-1 space-y-2">
          {REPORT_REASONS.map((r) => (
            <label key={r.id} className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-line px-3 py-2 text-sm transition duration-200 has-[:checked]:border-sun-500 has-[:checked]:bg-sun-50">
              <input type="radio" name="reason" value={r.id} className="mt-0.5" required />
              {r.label}
            </label>
          ))}
        </div>
        {err("reason") && <p className="mt-1 text-sm text-red-700">{err("reason")}</p>}
      </fieldset>

      <div>
        <label className="label" htmlFor="details">Tell us what happened</label>
        <textarea className="input min-h-32" id="details" name="details" maxLength={5000} required placeholder="Dates, amounts paid, what was agreed and what happened next." />
        {err("details") && <p className="mt-1 text-sm text-red-700">{err("details")}</p>}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="reporter_name">Your name <span className="font-normal text-muted">(optional)</span></label>
          <input className="input" id="reporter_name" name="reporter_name" autoComplete="name" maxLength={200} />
        </div>
        <div>
          <label className="label" htmlFor="reporter_contact">Email or phone <span className="font-normal text-muted">(optional)</span></label>
          <input className="input" id="reporter_contact" name="reporter_contact" autoComplete="email" maxLength={200} />
        </div>
      </div>
      <p className="hint">
        So we can follow up. We only use your details to look into this report. See our <Link className="underline underline-offset-2" href="/privacy">privacy policy</Link>.
      </p>

      {state.error && !INLINE.includes(state.field ?? "") && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}

      <button className="btn-primary w-full" disabled={pending}>
        {pending ? "Sending…" : "Send report"}
        {!pending && <span aria-hidden="true">→</span>}
      </button>
    </form>
  );
}
