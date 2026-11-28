import type { Metadata } from "next";
import { AuthForm } from "../auth-form";
import { signIn } from "../actions";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next } = await searchParams;
  return (
    <>
      <h1 className="h2 mb-1">Welcome back</h1>
      <p className="mb-5 text-sm text-muted">Log in to see what Onnie has booked.</p>
      <AuthForm mode="login" action={signIn} next={typeof next === "string" ? next : undefined} />
    </>
  );
}
