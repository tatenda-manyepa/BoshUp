"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import type { AuthState } from "./actions";

type Mode = "login" | "signup";
type Action = (prev: AuthState, data: FormData) => Promise<AuthState>;

/**
 * The email and password form. After a sign-up that needs the email
 * confirmed, the fields go away and only the "check your email" step shows.
 */
export function AuthForm(props: { mode: Mode; action: Action; next?: string; notice?: string }) {
  // Changing the key starts a fresh form, e.g. after "Use a different email".
  const [attempt, setAttempt] = useState(0);
  return <AuthFormInner key={attempt} {...props} onRestart={() => setAttempt((n) => n + 1)} />;
}

function AuthFormInner({
  mode,
  action,
  next,
  notice,
  onRestart,
}: {
  mode: Mode;
  action: Action;
  next?: string;
  notice?: string;
  onRestart: () => void;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const isSignup = mode === "signup";

  if (isSignup && state.message) {
    return (
      <div className="animate-rise" role="status">
        <span className="mb-4 grid h-11 w-11 place-items-center rounded-full bg-sun-500/20 text-xl" aria-hidden="true">✉️</span>
        <h2 className="h1 mb-2 text-2xl">Check your email</h2>
        <p className="text-sm leading-relaxed text-muted">
          We&apos;ve sent a confirmation link to{" "}
          {state.email ? <strong className="text-ink">{state.email}</strong> : "your email address"}. Open it to set up
          BoshUp! and start your free trial.
        </p>
        <p className="hint mt-4">Can&apos;t see it after a few minutes? Check your spam or junk folder.</p>
        <button type="button" className="btn-secondary mt-6 w-full" onClick={onRestart}>
          Use a different email
        </button>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-4">
      <div>
        <h2 className="h1 mb-1 text-2xl">{isSignup ? "Start your 7-day free trial" : "Welcome back"}</h2>
        <p className="text-sm text-muted">
          {isSignup ? "Free for 7 days. No card needed." : "Log in to see what BoshUp! has booked."}
        </p>
      </div>
      {notice && !state.error && <p className="rounded-xl bg-sun-50 px-3 py-2 text-sm text-amber-900" role="status">{notice}</p>}
      {next && <input type="hidden" name="next" value={next} />}
      <div>
        <label className="label" htmlFor="email">{isSignup ? "Email" : "Email or mobile"}</label>
        <input
          className="input"
          id="email"
          name="email"
          type={isSignup ? "email" : "text"}
          inputMode="email"
          autoComplete={isSignup ? "email" : "username"}
          required
        />
      </div>
      <div>
        <div className="flex items-baseline justify-between">
          <label className="label" htmlFor="password">Password</label>
          {!isSignup && (
            <Link className="text-sm font-semibold text-muted underline-offset-2 transition duration-200 hover:text-ink hover:underline" href="/?auth=forgot" scroll={false}>
              Forgot password?
            </Link>
          )}
        </div>
        <input
          className="input"
          id="password"
          name="password"
          type="password"
          autoComplete={isSignup ? "new-password" : "current-password"}
          minLength={8}
          required
        />
        {isSignup && <p className="hint">At least 8 characters.</p>}
      </div>
      {isSignup && (
        <label className="flex cursor-pointer items-start gap-2.5 text-sm leading-snug text-muted">
          <input type="checkbox" name="terms" required className="mt-0.5 h-4 w-4 shrink-0 accent-brand-700" />
          <span>
            I agree to the{" "}
            <Link className="font-semibold text-ink underline underline-offset-2" href="/terms" target="_blank">terms of service</Link>{" "}
            and{" "}
            <Link className="font-semibold text-ink underline underline-offset-2" href="/privacy" target="_blank">privacy policy</Link>, for my business.
          </span>
        </label>
      )}
      {state.error && (
        <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error}
          {state.reset && (
            <>
              {" "}
              <Link className="font-semibold underline underline-offset-2" href="/?auth=forgot" scroll={false}>
                Reset password
              </Link>
            </>
          )}
          {state.existing && (
            <>
              {" "}
              <Link className="font-semibold underline underline-offset-2" href="/?auth=login" scroll={false}>
                Log in instead
              </Link>
            </>
          )}
        </p>
      )}
      <button className="btn-primary w-full" disabled={pending}>
        {pending ? "One moment…" : isSignup ? "Start free trial" : "Log in"}
        {!pending && <span aria-hidden="true">→</span>}
      </button>
    </form>
  );
}
