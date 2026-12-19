"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { finishJoin, sendJoinCode } from "./actions";

/** A quick sign-up just for invited team members: no trial, no plan, no card. */
export function JoinForm({ token, email, phone, name, business, smsOn }: { token: string; email: string; phone: string; name: string; business: string; smsOn: boolean }) {
  const [pending, start] = useTransition();
  const [step, setStep] = useState<"details" | "code">("details");
  const [error, setError] = useState<{ text: string; existing?: boolean } | null>(null);
  const [f, setF] = useState({ name, email, phone, password: "", terms: false, code: "", channel: (smsOn && phone && !email ? "sms" : "email") as "email" | "sms" });
  const [sentTo, setSentTo] = useState("");
  const loginHref = `/?auth=login&next=${encodeURIComponent(`/join/${token}`)}`;

  const sendCode = () =>
    start(async () => {
      setError(null);
      const r = await sendJoinCode(token, f);
      if (!r.ok) return setError({ text: r.error });
      setSentTo(r.sentTo);
      setStep("code");
    });

  const finish = () =>
    start(async () => {
      setError(null);
      const r = await finishJoin(token, f);
      if (r && !r.ok) setError({ text: r.error, existing: r.existing });
    });

  return (
    <div className="mt-6">
      {step === "details" ? (
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            sendCode();
          }}
        >
          <div>
            <label className="label" htmlFor="join-email">Your email <span className="font-normal text-muted">(optional)</span></label>
            <input
              className="input"
              id="join-email"
              type="email"
              autoComplete="email"
              value={f.email}
              onChange={(e) => setF({ ...f, email: e.target.value, channel: !e.target.value.trim() && smsOn ? "sms" : f.channel })}
              maxLength={200}
            />
            <p className="hint">You can log in with your mobile or this email. No email? Leave it blank.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="join-name">Your first name</label>
              <input className="input" id="join-name" autoComplete="given-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={40} required />
            </div>
            <div>
              <label className="label" htmlFor="join-phone">Your mobile</label>
              <input className="input" id="join-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="07…" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} maxLength={20} required />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="join-password">Choose a password</label>
            <input className="input" id="join-password" type="password" autoComplete="new-password" minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required />
            <p className="hint">At least 8 characters.</p>
          </div>
          <fieldset>
            <legend className="label">Send my code by</legend>
            <div className="mt-1 grid grid-cols-2 gap-2">
              {(["email", "sms"] as const).map((ch) => {
                const off = (ch === "sms" && !smsOn) || (ch === "email" && !f.email.trim());
                return (
                  <button
                    key={ch}
                    type="button"
                    disabled={off}
                    aria-pressed={f.channel === ch}
                    onClick={() => setF({ ...f, channel: ch })}
                    className={`rounded-xl border px-3 py-2.5 text-sm font-semibold transition duration-200 ${f.channel === ch ? "border-ink bg-ink text-white" : "border-line bg-white text-ink hover:border-ink/40"} ${off ? "cursor-not-allowed opacity-40" : ""}`}
                  >
                    {ch === "email" ? "Email" : "Text message"}
                  </button>
                );
              })}
            </div>
            {!smsOn && <p className="hint">Codes by text are coming soon, so add your email for now.</p>}
          </fieldset>
          <label className="flex cursor-pointer items-start gap-2.5 text-sm leading-snug text-muted">
            <input type="checkbox" checked={f.terms} onChange={(e) => setF({ ...f, terms: e.target.checked })} required className="mt-0.5 h-4 w-4 shrink-0 accent-brand-700" />
            <span>
              I agree to the <Link className="font-semibold text-ink underline underline-offset-2" href="/terms" target="_blank">terms of service</Link> and{" "}
              <Link className="font-semibold text-ink underline underline-offset-2" href="/privacy" target="_blank">privacy policy</Link>.
            </span>
          </label>
          <button className="btn-primary" disabled={pending}>{pending ? "Sending…" : f.channel === "sms" ? "Text me a code" : "Email me a code"}</button>
        </form>
      ) : (
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            finish();
          }}
        >
          <div className="rounded-xl bg-sun-50 px-4 py-3 text-sm text-ink">
            {f.channel === "sms" ? (
              <>We&apos;ve texted a 6-digit code to <span className="font-semibold">{sentTo}</span>. It proves the number is yours.</>
            ) : (
              <>We&apos;ve emailed a 6-digit code to <span className="font-semibold">{sentTo}</span>. It proves the email is yours. If you can&apos;t see it, check your junk folder.</>
            )}
          </div>
          <div>
            <label className="label" htmlFor="join-code">Code</label>
            <input
              className="input text-center text-2xl tracking-[0.5em]"
              id="join-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={f.code}
              onChange={(e) => setF({ ...f, code: e.target.value.replace(/\D/g, "") })}
              autoFocus
              required
            />
          </div>
          <button className="btn-primary" disabled={pending || f.code.length !== 6}>{pending ? "Joining…" : `Join ${business}`}</button>
          <div className="flex justify-between text-sm">
            <button type="button" className="font-semibold text-muted hover:text-ink" onClick={() => setStep("details")}>← Change my details</button>
            <button type="button" className="font-semibold text-muted hover:text-ink" disabled={pending} onClick={sendCode}>Send a new code</button>
          </div>
        </form>
      )}
      {error && (
        <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
          {error.text}
          {error.existing && (
            <>
              {" "}
              <Link className="font-semibold underline underline-offset-2" href={loginHref}>Log in</Link>
            </>
          )}
        </p>
      )}
    </div>
  );
}
