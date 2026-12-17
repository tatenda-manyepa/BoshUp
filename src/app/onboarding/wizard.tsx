"use client";
import { useState, useTransition } from "react";
import { formatPence, getTemplate, type BusinessTemplate } from "@/lib/templates";
import type { Trade } from "@/lib/trades";
import { BusinessChecks, type ChecksState } from "./business-checks";
import { TradePicker } from "./trade-picker";
import { checkPostcode, completeSetup, type SetupInput } from "./actions";

type ServiceDraft = SetupInput["services"][number];
type DayDraft = { weekday: number; on: boolean; start: string; end: string };

const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const STEPS = ["Your business", "About you", "Checks", "Services", "Hours", "Booking style"];

type WorkMode = "mobile" | "premises" | "both";
const WORK_MODES: { id: WorkMode; label: string; hint: string }[] = [
  { id: "mobile", label: "I go to customers", hint: "BoshUp! allows travel time" },
  { id: "premises", label: "Customers come to me", hint: "Salon, studio, shop" },
  { id: "both", label: "Both", hint: "BoshUp! asks each customer which" },
];

/** For a trade we don't list yet: which starter setup suits it best. */
const CUSTOM_KINDS = [
  { template: "trade_general", label: "A trade", hint: "Quotes, call-outs, jobs at people's homes" },
  { template: "home_service", label: "A home or local service", hint: "Visits, cleaning, collections, events" },
  { template: "nails_beauty", label: "Hair or beauty", hint: "Treatments and appointments" },
  { template: "appointment_general", label: "Health, fitness or lessons", hint: "Sessions, classes, consultations" },
];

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

export function Wizard({
  defaultName,
  extraTrades,
  mobileCode,
  companyLookup,
}: {
  defaultName: string;
  extraTrades: Trade[];
  mobileCode: boolean;
  companyLookup: boolean;
}) {
  const [step, setStep] = useState(0);
  const [type, setType] = useState<BusinessTemplate | null>(null);
  const [trade, setTrade] = useState("");
  const [tradeIsNew, setTradeIsNew] = useState(false);
  const [customTrade, setCustomTrade] = useState<string | null>(null);
  const [businessName, setBusinessName] = useState("");
  const [ownerName, setOwnerName] = useState(defaultName);
  const [checks, setChecks] = useState<ChecksState>({ ownerMobile: "", mobileVerified: false, legalType: "sole_trader", companyNumber: "", company: null });
  const [postcode, setPostcode] = useState("");
  const [workMode, setWorkMode] = useState<WorkMode>("mobile");
  const mobile = workMode !== "premises";
  const [radius, setRadius] = useState(10);
  const [services, setServices] = useState<ServiceDraft[]>([]);
  const [days, setDays] = useState<DayDraft[]>([]);
  const [bookingMode, setBookingMode] = useState<"approve" | "auto">("approve");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function pickTrade(name: string, picked: Trade | null) {
    if (picked) pickType(picked.template, picked.name, false);
    else setCustomTrade(name);
  }

  function pickType(id: string, tradeName: string, isNew: boolean) {
    const t = getTemplate(id);
    setType(t);
    setTrade(tradeName);
    setTradeIsNew(isNew);
    setWorkMode(t.mobile ? "mobile" : "premises");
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
      if (!postcode.trim()) return mobile ? "Add the postcode you work from." : "Add your business postcode.";
    }
    if (step === 2) {
      if (mobileCode && !checks.mobileVerified) return "Confirm your mobile with the code we text you.";
      if (!mobileCode && checks.ownerMobile.replace(/\D/g, "").length < 10) return checks.ownerMobile.trim() ? "That mobile number doesn't look right." : "Add your mobile.";
      if (checks.legalType === "limited" && !checks.company) return "Find your company on Companies House, or pick sole trader or partnership.";
    }
    if (step === 3 && !services.some((s) => s.name.trim())) return "Add at least one service.";
    if (step === 4 && !days.some((d) => d.on)) return "Pick at least one working day.";
    return null;
  }

  // With the mobile code on, the Checks step can't be passed until the code is confirmed.
  const mustConfirmMobile = step === 2 && mobileCode && !checks.mobileVerified;

  function next() {
    const problem = canContinue();
    setError(problem);
    if (problem) return;
    if (step !== 1) return setStep((s) => s + 1);
    // Check the postcode is real before moving on.
    startTransition(async () => {
      const r = await checkPostcode(postcode);
      if (!r.ok) return setError(r.error);
      setPostcode(r.postcode);
      setStep((s) => s + 1);
    });
  }

  function finish() {
    setError(null);
    startTransition(async () => {
      const result = await completeSetup({
        businessType: type?.id ?? "other",
        trade,
        tradeIsNew,
        workMode,
        businessName,
        ownerName,
        ownerMobile: checks.ownerMobile,
        legalType: checks.legalType,
        companyNumber: checks.company?.number ?? checks.companyNumber,
        postcode,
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
            className={`rounded-full px-3.5 py-1.5 transition duration-300 ${i === step ? "bg-brand-700 text-white shadow-[0_10px_20px_-10px_rgba(13,33,61,0.6)]" : i < step ? "bg-sun-500 text-ink" : "border border-line bg-white text-muted"}`}
          >
            {i + 1}. {label}
          </li>
        ))}
      </ol>

      <div key={step} className="card animate-rise p-6 md:p-7">
        {step === 0 && (
          <div className="min-h-[26rem]">
            <h2 className="h1 text-2xl">What kind of business are you?</h2>
            <div className="mt-5">
              {customTrade == null ? (
                <TradePicker extra={extraTrades} onPick={pickTrade} />
              ) : (
                <div className="animate-rise">
                  <p className="text-sm">
                    <span className="font-semibold">&ldquo;{customTrade}&rdquo;</span> is new to us, thanks. We&apos;ll add it. Which is it most like, so we can set you up?
                  </p>
                  <div className="mt-4 grid gap-2 sm:grid-cols-2">
                    {CUSTOM_KINDS.map((k) => (
                      <button key={k.template} type="button" onClick={() => pickType(k.template, customTrade, true)} className="choice">
                        <span className="font-semibold">{k.label}</span>
                        <span className="block text-muted">{k.hint}</span>
                      </button>
                    ))}
                  </div>
                  <button type="button" onClick={() => setCustomTrade(null)} className="link mt-4 text-sm">Pick from the list instead</button>
                </div>
              )}
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <h2 className="h1 text-2xl">About you</h2>
            <div>
              <label className="label" htmlFor="bn">Business name</label>
              <input id="bn" className="input" value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="e.g. Dave's Plumbing" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="on">Your first name</label>
                <input id="on" className="input" value={ownerName} onChange={(e) => setOwnerName(e.target.value)} />
                <p className="hint">BoshUp! says &quot;I&apos;ll check with {ownerName || "you"}&quot;.</p>
              </div>
            </div>
            <fieldset>
              <legend className="label">Where do you work?</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {WORK_MODES.map((m) => (
                  <button key={m.id} type="button" onClick={() => setWorkMode(m.id)} className={`choice ${workMode === m.id ? "choice-on" : ""}`}>
                    <span className="font-semibold">{m.label}</span>
                    <span className="block text-muted">{m.hint}</span>
                  </button>
                ))}
              </div>
            </fieldset>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="pc">{workMode === "both" ? "Your business postcode" : mobile ? "Postcode you work from" : "Business postcode"}</label>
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
                  <p className="hint">BoshUp! tells customers further away that you don&apos;t cover them.</p>
                </div>
              )}
            </div>
          </div>
        )}

        {step === 2 && (
          <BusinessChecks value={checks} onChange={(patch) => setChecks((c) => ({ ...c, ...patch }))} mobileCode={mobileCode} companyLookup={companyLookup} />
        )}

        {step === 3 && (
          <div>
            <h2 className="h1 text-2xl">Your services</h2>
            <p className="mb-4 mt-1 text-sm text-muted">BoshUp! only quotes what&apos;s here. Leave the price blank if it&apos;s always quoted.</p>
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
                    <p className="mt-2 text-xs text-muted">BoshUp! asks: {s.questions.join(" · ")}</p>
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

        {step === 4 && (
          <div>
            <h2 className="h1 text-2xl">When can customers book?</h2>
            <p className="mb-4 mt-1 text-sm text-muted">BoshUp! only offers times inside these hours. You can add split shifts and days off later.</p>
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

        {step === 5 && (
          <div>
            <h2 className="h1 text-2xl">How should BoshUp! book?</h2>
            <div className="mt-4 grid gap-3">
              <button type="button" onClick={() => setBookingMode("approve")} className={`choice text-base ${bookingMode === "approve" ? "choice-on" : ""}`}>
                <span className="font-semibold">I approve each booking (recommended to start)</span>
                <span className="block text-sm text-muted">BoshUp! holds the slot and you confirm it with one tap.</span>
              </button>
              <button type="button" onClick={() => setBookingMode("auto")} className={`choice text-base ${bookingMode === "auto" ? "choice-on" : ""}`}>
                <span className="font-semibold">Book straight in</span>
                <span className="block text-sm text-muted">BoshUp! confirms free slots immediately. You can change this any time.</span>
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
              <div className="flex items-center gap-3">
                {mustConfirmMobile && <span className="hidden text-sm text-muted sm:inline">Confirm your mobile to carry on</span>}
                <button type="button" className="btn-primary disabled:cursor-not-allowed disabled:opacity-50" onClick={next} disabled={mustConfirmMobile || pending}>
                  {pending ? "Checking…" : "Continue"}
                </button>
              </div>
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
