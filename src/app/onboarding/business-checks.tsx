"use client";
import { useState, useTransition } from "react";
import type { CompanyMatch } from "@/lib/companies-house";
import { checkMobileCode, findCompanies, sendMobileCode } from "./actions";

export type LegalType = "sole_trader" | "partnership" | "limited";

const LEGAL: { id: LegalType; label: string; hint: string }[] = [
  { id: "sole_trader", label: "Sole trader", hint: "Just me, self-employed" },
  { id: "partnership", label: "Partnership", hint: "Two or more of us" },
  { id: "limited", label: "Limited company", hint: "Registered at Companies House" },
];

export type ChecksState = {
  ownerMobile: string;
  mobileVerified: boolean;
  legalType: LegalType;
  companyNumber: string;
  company: CompanyMatch | null;
};

/**
 * Sign-up checks: a code texted to the owner's mobile, and (for limited
 * companies) picking the company on Companies House.
 */
export function BusinessChecks({
  value,
  onChange,
  mobileCode,
  companyLookup,
}: {
  value: ChecksState;
  onChange: (patch: Partial<ChecksState>) => void;
  mobileCode: boolean;
  companyLookup: boolean;
}) {
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState("");
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<CompanyMatch[] | null>(null);
  const [message, setMessage] = useState<{ tone: "error" | "ok"; text: string } | null>(null);
  const [pending, start] = useTransition();

  function send() {
    setMessage(null);
    start(async () => {
      const r = await sendMobileCode(value.ownerMobile);
      if (!r.ok) return setMessage({ tone: "error", text: r.error });
      if (r.verified) return onChange({ mobileVerified: true });
      setCodeSent(true);
      setMessage({ tone: "ok", text: "Code sent. It can take a minute to arrive." });
    });
  }

  function check() {
    setMessage(null);
    start(async () => {
      const r = await checkMobileCode(value.ownerMobile, code);
      if (!r.ok) return setMessage({ tone: "error", text: r.error });
      onChange({ mobileVerified: true });
    });
  }

  function search() {
    setMessage(null);
    start(async () => {
      const r = await findCompanies(query);
      if (!r.ok) return setMessage({ tone: "error", text: r.error });
      setMatches(r.matches);
    });
  }

  return (
    <div className="space-y-6">
      <h2 className="h1 text-2xl">A couple of quick checks</h2>
      <p className="-mt-4 text-sm text-muted">
        {mobileCode
          ? "Both are required. They keep BoshUp! trusted by customers. Nobody else sees your mobile."
          : "They keep BoshUp! trusted by customers. Nobody else sees your mobile."}
      </p>

      <div>
        <label className="label flex items-center gap-2" htmlFor="om">
          Your mobile
          {mobileCode && !value.mobileVerified && <span className="chip bg-sun-50 py-0.5 text-xs text-amber-900 ring-1 ring-sun-500/50">Required</span>}
        </label>
        {value.mobileVerified ? (
          <p className="flex animate-rise items-center gap-2 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-800">
            <span aria-hidden="true">✓</span> {value.ownerMobile} confirmed
          </p>
        ) : (
          <>
            <div className="flex gap-2">
              <input
                id="om"
                className="input"
                value={value.ownerMobile}
                onChange={(e) => {
                  onChange({ ownerMobile: e.target.value, mobileVerified: false });
                  setCodeSent(false);
                }}
                placeholder="07…"
                inputMode="tel"
                autoComplete="tel"
              />
              {mobileCode && (
                <button type="button" className="btn-navy shrink-0" onClick={send} disabled={pending || value.ownerMobile.trim().length < 10}>
                  {codeSent ? "Send again" : "Text me a code"}
                </button>
              )}
            </div>
            <p className="hint">
              {mobileCode
                ? codeSent
                  ? "Enter the 6-digit code we texted you, then press Confirm."
                  : "We'll text you a 6-digit code to confirm it's yours. You need it to carry on."
                : "BoshUp! texts you here when a booking needs you."}
            </p>
            {mobileCode && codeSent && (
              <div className="mt-3 flex animate-rise gap-2">
                <input
                  className="input max-w-[10rem] text-center font-display text-lg tracking-[0.4em]"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="000000"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  aria-label="6-digit code"
                />
                <button type="button" className="btn-primary" onClick={check} disabled={pending || code.length !== 6}>
                  Confirm
                </button>
              </div>
            )}
          </>
        )}
      </div>

      <fieldset>
        <legend className="label">How is your business set up?</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {LEGAL.map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => onChange({ legalType: l.id, ...(l.id !== "limited" ? { company: null, companyNumber: "" } : {}) })}
              className={`choice ${value.legalType === l.id ? "choice-on" : ""}`}
            >
              <span className="font-semibold">{l.label}</span>
              <span className="block text-muted">{l.hint}</span>
            </button>
          ))}
        </div>
      </fieldset>

      {value.legalType === "limited" && (
        <div className="animate-rise">
          {value.company ? (
            <div className="flex items-start justify-between gap-3 rounded-xl border border-sun-500 bg-sun-50 px-4 py-3 text-sm">
              <span>
                <span className="font-semibold">{value.company.name}</span>
                <span className="block text-muted">
                  No. {value.company.number}
                  {value.company.address ? ` · ${value.company.address}` : ""}
                </span>
              </span>
              <button type="button" className="link shrink-0" onClick={() => onChange({ company: null, companyNumber: "" })}>Change</button>
            </div>
          ) : companyLookup ? (
            <>
              <label className="label" htmlFor="ch">Find your company</label>
              <div className="flex gap-2">
                <input
                  id="ch"
                  className="input"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      search();
                    }
                  }}
                  placeholder="Company name or number"
                />
                <button type="button" className="btn-navy shrink-0" onClick={search} disabled={pending || query.trim().length < 2}>Search</button>
              </div>
              <p className="hint">From Companies House.</p>
              {matches && (
                <div className="mt-3 space-y-2">
                  {matches.length === 0 && <p className="text-sm text-muted">No matches. Try the company number.</p>}
                  {matches.map((m, i) => {
                    const live = ["active", "open", "voluntary-arrangement"].includes(m.status);
                    return (
                      <button
                        key={m.number}
                        type="button"
                        style={{ animationDelay: `${i * 50}ms` }}
                        onClick={() => live && onChange({ company: m, companyNumber: m.number })}
                        disabled={!live}
                        className="choice block w-full animate-rise disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <span className="font-semibold">{m.name}</span>
                        <span className="block text-muted">
                          No. {m.number} · {live ? m.address : m.status.replace(/-/g, " ")}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <>
              <label className="label" htmlFor="cn">Company number</label>
              <input id="cn" className="input max-w-xs uppercase" value={value.companyNumber} onChange={(e) => onChange({ companyNumber: e.target.value })} placeholder="e.g. 12345678" />
            </>
          )}
        </div>
      )}

      {message && (
        <p className={`rounded-xl px-3 py-2 text-sm ${message.tone === "error" ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-800"}`}>{message.text}</p>
      )}
    </div>
  );
}
