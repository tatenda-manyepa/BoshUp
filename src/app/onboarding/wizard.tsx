"use client";
import { AssistantAvatar, AvatarPicker } from "@/components/assistant-avatar";
import { AVATARS, DEFAULT_AVATAR } from "@/lib/avatars";
import { useState, useTransition } from "react";
import { formatPence, getTemplate, type BusinessTemplate } from "@/lib/templates";
import type { Trade } from "@/lib/trades";
import { BusinessChecks, type ChecksState } from "./business-checks";
import { TradePicker } from "./trade-picker";
import { checkPostcode, completeSetup, type SetupInput } from "./actions";

/** A service on the Services step. `trade` only labels it when they do more than one trade. */
type ServiceDraft = SetupInput["services"][number] & { trade?: string };
type ExtraTrade = { name: string; isNew: boolean };
type DayDraft = { weekday: number; on: boolean; start: string; end: string };

const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const STEPS = ["Your business", "About you", "Checks", "Services", "Hours", "Your assistant"];

type WorkMode = "mobile" | "premises" | "both";
const WORK_MODES: { id: WorkMode; label: string; hint: string }[] = [
  { id: "mobile", label: "I go to customers", hint: "Jo allows travel time" },
  { id: "premises", label: "Customers come to me", hint: "Salon, studio, shop" },
  { id: "both", label: "Both", hint: "Jo asks each customer which" },
];

/** For a trade we don't list yet: which starter setup suits it best. */
const CUSTOM_KINDS = [
  { template: "trade_general", label: "A trade", hint: "Quotes, call-outs, jobs at people's homes" },
  { template: "home_service", label: "A home or local service", hint: "Visits, cleaning, collections, events" },
  { template: "nails_beauty", label: "Hair or beauty", hint: "Treatments and appointments" },
  { template: "appointment_general", label: "Health, fitness or lessons", hint: "Sessions, classes, consultations" },
];

const MAX_QUESTIONS = 10;

type Where = "any" | "customer" | "business";
const WHERES: { id: Where; label: string }[] = [
  { id: "any", label: "Jo asks the customer" },
  { id: "customer", label: "I go to them" },
  { id: "business", label: "They come to me" },
];

function servicesFrom(t: BusinessTemplate, trade?: string, location: Where = "any"): ServiceDraft[] {
  return t.services.map((s) => ({
    trade,
    location,
    name: s.name,
    duration_minutes: s.duration_minutes,
    price_from_pence: s.price_from_pence ?? null,
    price_note: s.price_note ?? null,
    deposit_pence: s.deposit_pence ?? 0,
    questions: [...s.questions],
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
  // Other trades they do as well (e.g. a plumber who also cuts hair).
  const [extraTradeList, setExtraTradeList] = useState<ExtraTrade[]>([]);
  const [addingTrade, setAddingTrade] = useState(false);
  const [customExtra, setCustomExtra] = useState<string | null>(null);
  const [tradeNote, setTradeNote] = useState<string | null>(null);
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
  const [agentName, setAgentName] = useState("Jo");
  const [agentAvatar, setAgentAvatar] = useState(DEFAULT_AVATAR);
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
    setServices(servicesFrom(t, tradeName));
    setDays(hoursFrom(t));
    setExtraTradeList([]);
    setStep(1);
  }

  /** Adds another trade's starter services under the ones they already have. */
  function pickExtraTrade(name: string, picked: Trade | null) {
    if (!picked) return setCustomExtra(name);
    addExtraTrade(picked.template, picked.name, false);
  }

  function addExtraTrade(templateId: string, tradeName: string, isNew: boolean) {
    const key = tradeName.trim().toLowerCase();
    setAddingTrade(false);
    setCustomExtra(null);
    if (key === trade.trim().toLowerCase() || extraTradeList.some((t) => t.name.toLowerCase() === key)) return;
    const t = getTemplate(templateId);
    // One trade travels and the other doesn't: they now work both ways, and each
    // service is set to where its trade usually works (they can change it).
    const travels = workMode !== "premises";
    const split = workMode !== "both" && travels !== t.mobile;
    const own: Where = t.mobile ? "customer" : "business";
    setExtraTradeList((l) => [...l, { name: tradeName, isNew }]);
    setServices((list) => {
      const have = new Set(list.map((s) => s.name.trim().toLowerCase()));
      const current = split ? list.map((s) => ({ ...s, location: (travels ? "customer" : "business") as Where })) : list;
      const added = servicesFrom(t, tradeName, split || workMode === "both" ? own : "any").filter((s) => !have.has(s.name.toLowerCase()));
      return [...current, ...added];
    });
    if (split) {
      setWorkMode("both");
      setTradeNote(`You now work both ways, so "Where do you work?" is set to Both. Each service below says where it happens, so Jo won't need to ask. You can change any of them.`);
    } else {
      setTradeNote(null);
    }
  }

  function removeExtraTrade(name: string) {
    setExtraTradeList((l) => l.filter((t) => t.name !== name));
    setServices((l) => l.filter((s) => s.trade !== name));
  }

  function updateQuestion(i: number, q: number, text: string) {
    setServices((list) => list.map((s, j) => (j === i ? { ...s, questions: s.questions.map((x, k) => (k === q ? text : x)) } : s)));
  }

  function addQuestion(i: number) {
    setServices((list) => list.map((s, j) => (j === i && s.questions.length < MAX_QUESTIONS ? { ...s, questions: [...s.questions, ""] } : s)));
  }

  function removeQuestion(i: number, q: number) {
    setServices((list) => list.map((s, j) => (j === i ? { ...s, questions: s.questions.filter((_, k) => k !== q) } : s)));
  }

  function updateService(i: number, patch: Partial<ServiceDraft>) {
    setServices((list) => list.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  }

  function canContinue(): string | null {
    if (step === 1) {
      if (!ownerName.trim()) return "Add your first name.";
      if (businessName.trim().length === 1) return "That business name looks too short. Leave it blank if you work under your own name.";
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
        extraTrades: extraTradeList,
        workMode,
        businessName,
        ownerName,
        ownerMobile: checks.ownerMobile,
        legalType: checks.legalType,
        companyNumber: checks.company?.number ?? checks.companyNumber,
        postcode,
        travelRadiusMiles: radius,
        bookingMode,
        agentName: agentName.trim() || "Jo",
        agentAvatar,
        services: services
          .filter((s) => s.name.trim())
          .map((s) => ({
            name: s.name,
            duration_minutes: s.duration_minutes,
            price_from_pence: s.price_from_pence,
            price_note: s.price_note,
            deposit_pence: s.deposit_pence,
            questions: s.questions.map((q) => q.trim()).filter(Boolean),
            location: s.location ?? "any",
            trade: s.trade,
          })),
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
              <label className="label" htmlFor="bn">
                Business name <span className="font-normal text-muted">(optional)</span>
              </label>
              <input id="bn" className="input" value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="e.g. Dave's Plumbing" />
              <p className="hint">
                Freelancer, or no trading name yet? Leave it blank and Jo uses your name: &quot;Hi, I&apos;m Jo, {ownerName.trim() || "your"}{ownerName.trim() ? "'s" : ""} AI assistant&quot;. You can add a name later in Settings.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="on">Your first name</label>
                <input id="on" className="input" value={ownerName} onChange={(e) => setOwnerName(e.target.value)} />
                <p className="hint">Jo says &quot;I&apos;ll check with {ownerName || "you"}&quot;.</p>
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
                  <p className="hint">Jo tells customers further away that you don&apos;t cover them.</p>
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
            <p className="mb-4 mt-1 text-sm text-muted">
              Jo, your assistant, only quotes what&apos;s here. Leave the price blank if it&apos;s always quoted. Under each service, set what Jo asks your customers before booking them in.
            </p>
            <div className="space-y-3">
              {services.map((s, i) => (
                <div key={i} className="rounded-xl border border-line p-3">
                  {extraTradeList.length > 0 && s.trade && <span className="chip mb-2 inline-block bg-sun-50 text-xs text-amber-900">{s.trade}</span>}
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
                  {workMode === "both" && (
                    <label className="mt-2 block text-xs text-muted">
                      Where it happens
                      <select className="input mt-1" value={s.location ?? "any"} onChange={(e) => updateService(i, { location: e.target.value as Where })}>
                        {WHERES.map((w) => (
                          <option key={w.id} value={w.id}>{w.label}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  <fieldset className="mt-3 rounded-xl bg-canvas p-3">
                    <legend className="sr-only">Questions for {s.name}</legend>
                    <p className="text-xs font-semibold text-ink">Jo asks your customer</p>
                    <div className="mt-2 space-y-2">
                      {s.questions.map((q, k) => (
                        <div key={k} className="flex gap-2">
                          <input
                            className="input py-2 text-sm"
                            value={q}
                            maxLength={160}
                            onChange={(e) => updateQuestion(i, k, e.target.value)}
                            placeholder="e.g. What's the address?"
                            aria-label={`${s.name} question ${k + 1}`}
                          />
                          <button type="button" className="btn-secondary px-3 py-1.5 text-sm" onClick={() => removeQuestion(i, k)} aria-label={`Remove question ${k + 1} from ${s.name}`}>
                            ✕
                          </button>
                        </div>
                      ))}
                      {s.questions.length === 0 && <p className="text-xs text-muted">Nothing yet. Jo only asks for the customer&apos;s name.</p>}
                    </div>
                    {s.questions.length < MAX_QUESTIONS && (
                      <button type="button" className="link mt-2 text-sm" onClick={() => addQuestion(i)}>
                        + Add a question
                      </button>
                    )}
                  </fieldset>
                  {s.price_from_pence != null && (
                    <p className="mt-1 text-xs text-muted">Shown as {s.price_from_pence === 0 ? "free" : `from ${formatPence(s.price_from_pence)}`}{s.price_note ? ` (${s.price_note})` : ""}</p>
                  )}
                </div>
              ))}
            </div>
            <button
              type="button"
              className="btn-secondary mt-3"
              onClick={() => setServices((l) => [...l, { name: "New service", duration_minutes: 60, price_from_pence: null, price_note: null, deposit_pence: 0, questions: [], location: "any" }])}
            >
              + Add a service
            </button>

            <div className="mt-6 border-t border-line pt-5">
              <p className="text-sm font-semibold">Do you do another trade as well?</p>
              <p className="hint mt-0.5">For example a plumber who also does hair. Jo adds that trade&apos;s services here and books both from one WhatsApp number.</p>
              {extraTradeList.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <span className="chip bg-brand-700 text-white">{trade}</span>
                  {extraTradeList.map((t) => (
                    <span key={t.name} className="chip flex items-center gap-1.5 bg-sun-50 text-amber-900 ring-1 ring-sun-500/50">
                      {t.name}
                      <button type="button" onClick={() => removeExtraTrade(t.name)} aria-label={`Remove ${t.name} and its services`} className="leading-none">
                        ✕
                      </button>
                    </span>
                  ))}
                </div>
              )}
              {tradeNote && <p className="mt-3 rounded-xl bg-sun-50 px-3 py-2 text-sm text-amber-900">{tradeNote}</p>}
              {addingTrade ? (
                <div className="mt-3 animate-rise">
                  {customExtra == null ? (
                    <TradePicker extra={extraTrades} onPick={pickExtraTrade} />
                  ) : (
                    <div>
                      <p className="text-sm">
                        <span className="font-semibold">&ldquo;{customExtra}&rdquo;</span> is new to us. Which is it most like?
                      </p>
                      <div className="mt-3 grid gap-2 sm:grid-cols-2">
                        {CUSTOM_KINDS.map((k) => (
                          <button key={k.template} type="button" onClick={() => addExtraTrade(k.template, customExtra, true)} className="choice">
                            <span className="font-semibold">{k.label}</span>
                            <span className="block text-muted">{k.hint}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <button type="button" className="link mt-3 text-sm" onClick={() => { setAddingTrade(false); setCustomExtra(null); }}>
                    Cancel
                  </button>
                </div>
              ) : (
                extraTradeList.length < 3 && (
                  <button type="button" className="btn-secondary mt-3" onClick={() => setAddingTrade(true)}>
                    + Add another trade
                  </button>
                )
              )}
            </div>
          </div>
        )}

        {step === 4 && (
          <div>
            <h2 className="h1 text-2xl">When can customers book?</h2>
            <p className="mb-4 mt-1 text-sm text-muted">Jo only offers times inside these hours. You can add split shifts and days off later.</p>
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
            <h2 className="h1 text-2xl">Choose your assistant</h2>
            <p className="mt-1 text-sm text-muted">They answer your customers on WhatsApp and help you in the app. Change this any time in Settings.</p>
            <div className="mt-4 flex items-end gap-4">
              <AssistantAvatar avatar={agentAvatar} name={agentName} className="h-16 w-16 text-2xl" />
              <label className="flex-1 text-sm">
                Their name
                <input className="input mt-1" value={agentName} maxLength={20} onChange={(e) => setAgentName(e.target.value)} />
              </label>
            </div>
            <div className="mt-4">
              <AvatarPicker
                value={agentAvatar}
                name={agentName}
                onChange={(id, suggested) => {
                  const current = AVATARS.find((a) => a.id === agentAvatar)?.suggestedName;
                  if (id !== "initial" && (!agentName.trim() || agentName.trim() === current)) setAgentName(suggested);
                  setAgentAvatar(id);
                }}
              />
              <p className="hint mt-2">Only you see the face, in the app. Customers see your WhatsApp profile photo.</p>
            </div>

            <h2 className="h1 mt-8 text-2xl">How should {agentName.trim() || "Jo"} book?</h2>
            <div className="mt-4 grid gap-3">
              <button type="button" onClick={() => setBookingMode("approve")} className={`choice text-base ${bookingMode === "approve" ? "choice-on" : ""}`}>
                <span className="font-semibold">I approve each booking (recommended to start)</span>
                <span className="block text-sm text-muted">{agentName.trim() || "Jo"} holds the slot and you confirm it with one tap.</span>
              </button>
              <button type="button" onClick={() => setBookingMode("auto")} className={`choice text-base ${bookingMode === "auto" ? "choice-on" : ""}`}>
                <span className="font-semibold">Book straight in</span>
                <span className="block text-sm text-muted">{agentName.trim() || "Jo"} confirms free slots immediately. You can change this any time.</span>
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
