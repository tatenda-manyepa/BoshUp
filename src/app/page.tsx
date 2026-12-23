import Link from "next/link";
import { Logo } from "@/components/ui";
import { AuthForm } from "./(auth)/auth-form";
import { signIn, signUp } from "./(auth)/actions";
import { HeroVideos } from "./(auth)/hero-videos";
import { ForgotPasswordForm, NewPasswordForm, ResetLinkExpired } from "./(auth)/password-forms";
import { createClient } from "@/lib/supabase/server";
import { LegalFooter } from "@/components/legal-footer";
import { safeNext } from "@/lib/safe-next";

type Mode = "signup" | "login";
const MODES = ["signup", "login", "forgot", "reset"] as const;

/** True when the reset link has signed the person in, so they can set a new password. */
async function hasSession() {
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    return Boolean(data?.claims);
  } catch {
    return false;
  }
}

// The front door: the hero videos, with just "Start free trial" and "Log in".
// Only after picking one does the visitor see the email and password fields.
export default async function Home({ searchParams }: PageProps<"/">) {
  const params = await searchParams;
  const view = MODES.find((m) => m === params.auth) ?? null;
  // The tabs: "Forgot password?" sits under the Log in tab.
  const mode: Mode | null = view === "signup" ? "signup" : view === "login" || view === "forgot" ? "login" : null;
  const next = safeNext(params.next, "") || undefined;
  // From /auth/callback: what happened with the link in the email.
  const notice =
    params.link === "confirmed"
      ? "Your email is confirmed. Log in to carry on."
      : params.link === "expired"
        ? "That link has run out or been used already. Log in to carry on, and we'll send a new one if you need it."
        : undefined;
  const href = (m: Mode) => `/?auth=${m}${next ? `&next=${encodeURIComponent(next)}` : ""}`;

  return (
    <main className="grid min-h-screen md:grid-cols-[1.05fr_1fr]">
      <section className="relative flex min-h-[48svh] flex-col overflow-hidden bg-brand-700 p-6 pb-14 text-white md:min-h-0 md:p-10">
        <HeroVideos />
        <div className="absolute inset-0 bg-gradient-to-t from-brand-700 from-10% via-brand-700/60 via-45% to-brand-700/0" aria-hidden="true" />
        <div className="absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-navy-900/60 to-transparent" aria-hidden="true" />
        <Link href="/" scroll={false} className="relative"><Logo tone="dark" /></Link>
        <div className="relative mt-auto max-w-md animate-rise md:pb-8">
          <p className="eyebrow mb-3 text-sun-500 md:mb-4">6:42pm · On the job</p>
          <h1 className="font-display text-[2.1rem] font-extrabold leading-[0.98] tracking-[-0.045em] md:text-5xl">
            You do the work. <span className="text-sun-500">We&apos;ll get you booked up.</span>
          </h1>
          <p className="mt-5 hidden text-white/70 md:block">Up a ladder? Under a sink? BoshUp! answers your WhatsApps and books the job, so you never have to put the tools down.</p>
        </div>
        <p className="relative hidden text-sm text-white/50 md:block">BoshUp! by KAI-TEQ</p>
      </section>

      <section className="relative z-10 -mt-8 flex flex-col items-center justify-center px-4 pb-10 md:mt-0 md:py-10">
        <div className="card w-full max-w-sm animate-rise p-7">
          {view === "reset" ? (
            (await hasSession()) ? <NewPasswordForm /> : <ResetLinkExpired />
          ) : mode ? (
            <>
              <div className="mb-5 grid grid-cols-2 rounded-full bg-brand-50 p-1 text-sm font-semibold" role="tablist" aria-label="Start free trial or log in">
                {(["signup", "login"] as const).map((m) => (
                  <Link
                    key={m}
                    href={href(m)}
                    scroll={false}
                    replace
                    role="tab"
                    aria-selected={mode === m}
                    className={`rounded-full px-3 py-2 text-center transition duration-300 ${mode === m ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink"}`}
                  >
                    {m === "signup" ? "Start free trial" : "Log in"}
                  </Link>
                ))}
              </div>
              {view === "forgot" ? (
                <ForgotPasswordForm />
              ) : (
                <AuthForm key={mode} mode={mode} action={mode === "signup" ? signUp : signIn} next={next} notice={mode === "login" ? notice : undefined} />
              )}
            </>
          ) : (
            <>
              <h2 className="h1 mb-1 text-2xl">Get booked up with BoshUp!</h2>
              <p className="mb-6 text-sm text-muted">Free for 7 days. No card needed.</p>
              <div className="space-y-3">
                <Link href={href("signup")} scroll={false} className="btn-primary w-full py-3 text-base">
                  Start free trial <span aria-hidden="true">→</span>
                </Link>
                <Link href={href("login")} scroll={false} className="btn-secondary w-full py-3 text-base">
                  Log in
                </Link>
              </div>
            </>
          )}
        </div>
        <LegalFooter className="mt-6" />
      </section>
    </main>
  );
}
