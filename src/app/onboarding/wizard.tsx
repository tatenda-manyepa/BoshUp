"use client";
import { useMemo, useState, useTransition } from "react";
import { TEMPLATES, formatPence, getTemplate, type BusinessTemplate } from "@/lib/templates";
import { completeSetup, type SetupInput } from "./actions";

type ServiceDraft = SetupInput["services"][number];
type DayDraft = { weekday: number; on: boolean; start: string; end: string };

const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const STEPS = ["Your business", "About you", "Services", "Hours", "Booking style"];

function servicesFrom(t: BusinessTemplate): ServiceDraft[] {
  return t.services.map((s) => ({
    name: s.name,
    duration_minutes: s.duration_minutes,
    price_from_pence: s.price_from_pence ?? null,
    price_note: s.price_note ?? null,
    deposit_pence: s.deposit_pence ?? 0,
    questions: s.questions,
  }));
}

function hoursFrom(t: BusinessTemplate): DayDraft[] {
  return DAY_NAMES.map((_, i) => ({
    weekday: i + 1,
    on: t.hours.weekdays.includes(i + 1),
    start: t.hours.start,
    end: t.hours.end,
  }));
}

export function Wizard({ defaultName }: { defaultName: string }) {
  const [step, setStep] = useState(0);
  const [type, setType] = useState<BusinessTemplate | null>(null);
  const [businessName, setBusinessName] = useState("");
  const [ownerName, setOwnerName] = useState(defaultName);
  const [ownerMobile, setOwnerMobile] = useState("");
  const [postcode, setPostcode] = useState("");
  const [mobile, setMobile] = useState(true);
  const [radius, setRadius] = useState(10);
  const [services, setServices] = useState<ServiceDraft[]>([]);
  const [days, setDays] = useState<DayDraft[]>([]);
  const [bookingMode, setBookingMode] = useState<"approve" | "auto">("approve");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const groups = useMemo(() => {
    const map = new Map<string, BusinessTemplate[]>();
    for (const t of TEMPLATES) map.set(t.group, [...(map.get(t.group) ?? []), t]);
    return [...map.entries()];
  }, []);

  function pickType(id: string) {
    const t = getTemplate(id);
    setType(t);
    setMobile(t.mobile);
    setServices(servicesFrom(t));
    setDays(hoursFrom(t));
    setStep(1);
  }

  function updateService(i: number, patch: Partial<ServiceDraft>) {
    setServices((list) => list.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  }

  function canContinue(): string | null {
    if (step === 1) {
      if (businessName.trim().length < 2) return "Add your business name.";
      if (!ownerName.trim()) return "Add your first name.";
      if (mobile && !postcode.trim()) return "Add the postcode you work from.";
    }
    if (step === 2 && !services.some((s) => s.name.trim())) return "Add at least one service.";
    if (step === 3 && !days.some((d) => d.on)) return "Pick at least one working day.";
    return null;
  }

  function next() {
    const problem = canContinue();
    setError(problem);
    if (!problem) setStep((s) => s + 1);
  }

  function finish() {
    setError(null);
    startTransition(async () => {
      const result = await completeSetup({
        businessType: type?.id ?? "other",
        businessName,
        ownerName,
        ownerMobile,
        postcode,
        mobile,
        travelRadiusMiles: radius,
        bookingMode,
        services: services.filter((s) => s.name.trim()),
        hours: days.filter((d) => d.on).map(({ weekday, start, end }) => ({ weekday, start, end })),
      });
      if (result?.error) setError(result.error);
    });
  }

  return (
    <div className="mx-auto w-full max-w-2xl">
      <ol className="mb-6 flex flex-wrap gap-2 text-xs font-medium">
        {STEPS.map((label, i) => (
          <li
            key={label}
            className={`rounded-full px-3 py-1 ${i === step ? "bg-brand-600 text-white" : i < step ? "bg-brand-100 text-brand-700" : "bg-white text-muted"}`}
          >
            {i + 1}. {label}
          </li>
        ))}
      </ol>

      <div className="card">
        {step === 0 && (
          <div>
            <h2 className="h2">What kind of business are you?</h2>
            <p className="mb-5 mt-1 text-sm text-muted">We&apos;ll fill in typical services and prices. You can change everything.</p>
            <div className="space-y-5">
              {groups.map(([group, list]) => (
                <div key={group}>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{group}</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {list.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => pickType(t.id)}
                        className="rounded-xl border border-line px-4 py-3 text-left text-sm font-medium hover:border-brand-500 hover:bg-brand-50"
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <h2 className="h2">About you</h2>
            <div>
              <label className="label" htmlFor="bn">Business name</label>
              <input id="bn" className="input" value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="e.g. Dave's Plumbing" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="on">Your first name</label>
                <input id="on" className="input" value={ownerName} onChange={(e) => setOwnerName(e.target.value)} />
                <p className="hint">Onnie says &quot;I&apos;ll check with {ownerName || "you"}&quot;.</p>
              </div>
              <div>
                <label className="label" htmlFor="om">Your mobile (for alerts)</label>
                <input id="om" className="input" value={ownerMobile} onChange={(e) => setOwnerMobile(e.target.value)} placeholder="07…" inputMode="tel" />
              </div>
            </div>
            <fieldset>
              <legend className="label">Where do you work?</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                <button type="button" onClick={() => setMobile(true)} className={`rounded-xl border px-4 py-3 text-left text-sm ${mobile ? "border-brand-500 bg-brand-50" : "border-line"}`}>
                  <span className="font-semibold">I go to customers</span>
                  <span className="block text-muted">Onnie allows travel time</span>
                </button>
                <button type="button" onClick={() => setMobile(false)} className={`rounded-xl border px-4 py-3 text-left text-sm ${!mobile ? "border-brand-500 bg-brand-50" : "border-line"}`}>
                  <span className="font-semibold">Customers come to me</span>
                  <span className="block text-muted">Salon, studio, shop</span>
                </button>
              </div>
            </fieldset>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="pc">{mobile ? "Postcode you work from" : "Business postcode (optional)"}</label>
                <input id="pc" className="input uppercase" value={postcode} onChange={(e) => setPostcode(e.target.value)} placeholder="e.g. M1 1AE" />
              </div>
              {mobile && (
                <div>
                  <label className="label" htmlFor="rad">How far will you travel?</label>
                  <select id="rad" className="input" value={radius} onChange={(e) => setRadius(Number(e.target.value))}>
                    {[3, 5, 10, 15, 20, 30, 50].map((m) => (
                      <option key={m} value={m}>{m} miles</option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>
        )}

        {step === 2 && (
          <div>
            <h2 className="h2">Your services</h2>
            <p className="mb-4 mt-1 text-sm text-muted">Onnie only quotes what&apos;s here. Leave the price blank if it&apos;s always quoted.</p>
            <div className="space-y-3">
              {services.map((s, i) => (
                <div key={i} className="rounded-xl border border-line p-3">
                  <div className="flex gap-2">
                    <input className="input font-medium" value={s.name} onChange={(e) => updateService(i, { name: e.target.value })} aria-label="Service name" />
                    <button type="button" className="btn-secondary px-3" onClick={() => setServices((l) => l.filter((_, j) => j !== i))} aria-label={`Remove ${s.name}`}>
                      ✕
                    </button>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    <label className="text-xs text-muted">
                      Minutes
                      <input className="input mt-1" type="number" min={5} step={5} value={s.duration_minutes} onChange={(e) => updateService(i, { duration_minutes: Number(e.target.value) || 0 })} />
                    </label>
                    <label className="text-xs text-muted">
                      Price from (£)
                      <input
                        className="input mt-1"
                        type="number"
                        min={0}
                        value={s.price_from_pence == null ? "" : s.price_from_pence / 100}
                        onChange={(e) => updateService(i, { price_from_pence: e.target.value === "" ? null : Math.round(Number(e.target.value) * 100) })}
                      />
                    </label>
                    <label className="text-xs text-muted">
                      Deposit (£)
                      <input className="input mt-1" type="number" min={0} value={s.deposit_pence / 100} onChange={(e) => updateService(i, { deposit_pence: Math.round(Number(e.target.value || 0) * 100) })} />
                    </label>
                  </div>
                  {s.questions.length > 0 && (
                    <p className="mt-2 text-xs text-muted">Onnie asks: {s.questions.join(" · ")}</p>
                  )}
                  {s.price_from_pence != null && (
                    <p className="mt-1 text-xs text-muted">Shown as {s.price_from_pence === 0 ? "free" : `from ${formatPence(s.price_from_pence)}`}{s.price_note ? ` (${s.price_note})` : ""}</p>
                  )}
                </div>
              ))}
            </div>
            <button
              type="button"
              className="btn-secondary mt-3"
              onClick={() => setServices((l) => [...l, { name: "New service", duration_minutes: 60, price_from_pence: null, price_note: null, deposit_pence: 0, questions: [] }])}
            >
              + Add a service
            </button>
          </div>
        )}

        {step === 3 && (
          <div>
            <h2 className="h2">When can customers book?</h2>
            <p className="mb-4 mt-1 text-sm text-muted">Onnie only offers times inside these hours. You can add split shifts and days off later.</p>
            <div className="space-y-2">
              {days.map((d, i) => (
                <div key={d.weekday} className="flex items-center gap-3">
                  <label className="flex w-36 items-center gap-2 text-sm font-medium">
                    <input type="checkbox" checked={d.on} onChange={(e) => setDays((l) => l.map((x, j) => (j === i ? { ...x, on: e.target.checked } : x)))} />
                    {DAY_NAMES[i]}
                  </label>
                  {d.on ? (
                    <>
                      <input type="time" className="input w-32" value={d.start} onChange={(e) => setDays((l) => l.map((x, j) => (j === i ? { ...x, start: e.target.value } : x)))} aria-label={`${DAY_NAMES[i]} start`} />
                      <span className="text-muted">to</span>
                      <input type="time" className="input w-32" value={d.end} onChange={(e) => setDays((l) => l.map((x, j) => (j === i ? { ...x, end: e.target.value } : x)))} aria-label={`${DAY_NAMES[i]} finish`} />
                    </>
                  ) : (
                    <span className="text-sm text-muted">Closed</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {step === 4 && (
          <div>
            <h2 className="h2">How should Onnie book?</h2>
            <div className="mt-4 grid gap-3">
              <button type="button" onClick={() => setBookingMode("approve")} className={`rounded-xl border px-4 py-3 text-left ${bookingMode === "approve" ? "border-brand-500 bg-brand-50" : "border-line"}`}>
                <span className="font-semibold">I approve each booking (recommended to start)</span>
                <span className="block text-sm text-muted">Onnie holds the slot and you confirm it with one tap.</span>
              </button>
              <button type="button" onClick={() => setBookingMode("auto")} className={`rounded-xl border px-4 py-3 text-left ${bookingMode === "auto" ? "border-brand-500 bg-brand-50" : "border-line"}`}>
                <span className="font-semibold">Book straight in</span>
                <span className="block text-sm text-muted">Onnie confirms free slots immediately. You can change this any time.</span>
              </button>
            </div>
          </div>
        )}

        {error && <p className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        {step > 0 && (
          <div className="mt-6 flex justify-between">
            <button type="button" className="btn-secondary" onClick={() => setStep((s) => s - 1)} disabled={pending}>
              Back
            </button>
            {step < STEPS.length - 1 ? (
              <button type="button" className="btn-primary" onClick={next}>Continue</button>
            ) : (
              <button type="button" className="btn-primary" onClick={finish} disabled={pending}>
                {pending ? "Setting up…" : "Finish setup"}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
