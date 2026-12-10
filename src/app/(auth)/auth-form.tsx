"use client";
import Link from "next/link";
import { useActionState } from "react";
import type { AuthState } from "./actions";

export function AuthForm({
  mode,
  action,
  next,
}: {
  mode: "login" | "signup";
  action: (prev: AuthState, data: FormData) => Promise<AuthState>;
  next?: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const isSignup = mode === "signup";
  return (
    <form action={formAction} className="space-y-4">
      {next && <input type="hidden" name="next" value={next} />}
      <div>
        <label className="label" htmlFor="email">Email</label>
        <input className="input" id="email" name="email" type="email" autoComplete="email" required />
      </div>
      <div>
        <label className="label" htmlFor="password">Password</label>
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
          {state.existing && (
            <>
              {" "}
              <Link className="font-semibold underline underline-offset-2" href="/login">Log in instead</Link>
            </>
          )}
        </p>
      )}
      {state.message && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{state.message}</p>}
      <button className="btn-primary w-full" disabled={pending}>
        {pending ? "One moment…" : isSignup ? "Start free trial" : "Log in"}
        {!pending && <span aria-hidden="true">→</span>}
      </button>
      <p className="text-center text-sm text-muted">
        {isSignup ? (
          <>Already have an account? <Link className="link" href="/login">Log in</Link></>
        ) : (
          <>New to BoshUp!? <Link className="link" href="/signup">Start your free trial</Link></>
        )}
      </p>
    </form>
  );
}
