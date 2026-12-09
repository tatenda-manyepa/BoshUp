import type { Metadata } from "next";
import { AuthForm } from "../auth-form";
import { signUp } from "../actions";

export const metadata: Metadata = { title: "Start your free trial" };

export default function SignupPage() {
  return (
    <>
      <h1 className="h1 mb-1 text-2xl">Start your free trial</h1>
      <p className="mb-5 text-sm text-muted">
        No card needed. Your trial stays free until BoshUp! books your first job, then 30 more days.
      </p>
      <AuthForm mode="signup" action={signUp} />
    </>
  );
}
