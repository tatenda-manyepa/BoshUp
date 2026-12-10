import type { Metadata } from "next";
import { AuthForm } from "../auth-form";
import { signUp } from "../actions";

export const metadata: Metadata = { title: "Start your 7-day free trial" };

export default function SignupPage() {
  return (
    <>
      <h1 className="h1 mb-1 text-2xl">Start your 7-day free trial</h1>
      <p className="mb-5 text-sm text-muted">
        Free for 7 days. No card needed.
      </p>
      <AuthForm mode="signup" action={signUp} />
    </>
  );
}
