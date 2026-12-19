"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { requestPasswordReset, updatePassword, verifyResetCode } from "./actions";

/** Step 1: ask for the email, then show only "check your email". */
export function ForgotPasswordForm() {
  // Changing the key starts a fresh form, e.g. after "Use a different email".
  const [attempt, setAttempt] = useState(0);
  return <ForgotInner key={attempt} onRestart={() => setAttempt((n) => n + 1)} />;
}

function ForgotInner({ onRestart }: { onRestart: () => void }) {
  const [state, formAction, pending] = useActionState(requestPasswordReset, {});

  if (state.message === "texted") return <ResetCode phone={state.email ?? ""} onRestart={onRestart} />;

  if (state.message) {
    return (
      <div className="animate-rise" role="status">
        <span className="mb-4 grid h-11 w-11 place-items-center rounded-full bg-sun-500/20 text-xl" aria-hidden="true">✉️</span>
        <h2 className="h1 mb-2 text-2xl">Check your email</h2>
        <p className="text-sm leading-relaxed text-muted">
          If <strong className="text-ink">{state.email}</strong> has a BoshUp! account, we&apos;ve sent it a link to choose a
          new password. Open it on this device.
        </p>
        <p className="hint mt-4">Can&apos;t see it after a few minutes? Check your spam or junk folder.</p>
        <button type="button" className="btn-secondary mt-6 w-full" onClick={onRestart}>
          Use a different email
        </button>
        <BackToLogin />
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-4">
      <div>
        <h2 className="h1 mb-1 text-2xl">Reset your password</h2>
        <p className="text-sm text-muted">Enter your email and we&apos;ll send you a link to choose a new one. Log in with your mobile? Enter that and we&apos;ll text you a code.</p>
      </div>
      <div>
        <label className="label" htmlFor="email">Email or mobile</label>
        <input className="input" id="email" name="email" type="text" inputMode="email" autoComplete="username" required />
      </div>
      {state.error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      <button className="btn-primary w-full" disabled={pending}>
        {pending ? "One moment…" : "Send reset link"}
        {!pending && <span aria-hidden="true">→</span>}
      </button>
      <BackToLogin />
    </form>
  );
}

/** For mobile logins: the code we texted signs them in, then they choose a new password. */
function ResetCode({ phone, onRestart }: { phone: string; onRestart: () => void }) {
  const [state, formAction, pending] = useActionState(verifyResetCode, {});
  return (
    <form action={formAction} className="animate-rise space-y-4">
      <div>
        <h2 className="h1 mb-1 text-2xl">Check your texts</h2>
        <p className="text-sm text-muted">
          If <strong className="text-ink">{phone}</strong> has a BoshUp! login, we&apos;ve texted it a 6-digit code.
        </p>
      </div>
      <input type="hidden" name="phone" value={phone} />
      <div>
        <label className="label" htmlFor="code">Code</label>
        <input className="input text-center text-2xl tracking-[0.5em]" id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required autoFocus />
      </div>
      {state.error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      <button className="btn-primary w-full" disabled={pending}>{pending ? "Checking…" : "Carry on"}</button>
      <button type="button" className="btn-secondary w-full" onClick={onRestart}>Send a new code</button>
      <BackToLogin />
    </form>
  );
}

/** Step 2: the email link signs the person in and lands here. */
export function NewPasswordForm() {
  const [state, formAction, pending] = useActionState(updatePassword, {});
  return (
    <form action={formAction} className="space-y-4">
      <div>
        <h2 className="h1 mb-1 text-2xl">Choose a new password</h2>
        <p className="text-sm text-muted">You&apos;ll go straight into BoshUp! once it&apos;s saved.</p>
      </div>
      <div>
        <label className="label" htmlFor="password">New password</label>
        <input className="input" id="password" name="password" type="password" autoComplete="new-password" minLength={8} required />
        <p className="hint">At least 8 characters.</p>
      </div>
      <div>
        <label className="label" htmlFor="confirm">Type it again</label>
        <input className="input" id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={8} required />
      </div>
      {state.error && (
        <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error}
          {state.expired && (
            <>
              {" "}
              <Link className="font-semibold underline underline-offset-2" href="/?auth=forgot" scroll={false}>
                Send a new link
              </Link>
            </>
          )}
        </p>
      )}
      <button className="btn-primary w-full" disabled={pending}>
        {pending ? "One moment…" : "Save new password"}
        {!pending && <span aria-hidden="true">→</span>}
      </button>
    </form>
  );
}

/** Shown when a reset link was opened but no longer signs anyone in. */
export function ResetLinkExpired() {
  return (
    <div className="animate-rise">
      <h2 className="h1 mb-2 text-2xl">This link has expired</h2>
      <p className="text-sm leading-relaxed text-muted">
        Reset links only work once, for a short time, and on the device that asked for them. Ask for a new one and open it
        straight away.
      </p>
      <Link href="/?auth=forgot" scroll={false} className="btn-primary mt-6 w-full">
        Send a new link <span aria-hidden="true">→</span>
      </Link>
      <BackToLogin />
    </div>
  );
}

function BackToLogin() {
  return (
    <p className="mt-4 text-center text-sm text-muted">
      <Link className="link" href="/?auth=login" scroll={false}>Back to log in</Link>
    </p>
  );
}
