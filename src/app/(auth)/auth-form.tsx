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
export function AuthForm(props: { mode: Mode; action: Action; next?: string }) {
  // Changing the key starts a fresh form, e.g. after "Use a different email".
  const [attempt, setAttempt] = useState(0);
  return <AuthFormInner key={attempt} {...props} onRestart={() => setAttempt((n) => n + 1)} />;
}

function AuthFormInner({
  mode,
  action,
  next,
  onRestart,
}: {
  mode: Mode;
  action: Action;
  next?: string;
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
      {next && <input type="hidden" name="next" value={next} />}
      <div>
        <label className="label" htmlFor="email">Email</label>
        <input className="input" id="email" name="email" type="email" autoComplete="email" required />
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
