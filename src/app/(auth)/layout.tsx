import Link from "next/link";
import { Logo } from "@/components/ui";
import { HeroVideos } from "./hero-videos";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="grid min-h-screen md:grid-cols-[1.05fr_1fr]">
      <section className="relative flex min-h-[48svh] flex-col overflow-hidden bg-brand-700 p-6 pb-14 text-white md:min-h-0 md:p-10">
        <HeroVideos />
        <div className="absolute inset-0 bg-gradient-to-t from-brand-700 from-10% via-brand-700/60 via-45% to-brand-700/0" aria-hidden="true" />
        <div className="absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-navy-900/60 to-transparent" aria-hidden="true" />
        <Link href="/" className="relative"><Logo tone="dark" /></Link>
        <div className="relative mt-auto max-w-md animate-rise md:pb-8">
          <p className="eyebrow mb-3 text-sun-500 md:mb-4">6:42pm · On the job</p>
          <h2 className="font-display text-[2.1rem] font-extrabold leading-[0.98] tracking-[-0.045em] md:text-5xl">
            You do the work. <span className="text-sun-500">We&apos;ll get you booked up.</span>
          </h2>
          <p className="mt-5 hidden text-white/70 md:block">Up a ladder? Under a sink? BoshUp! answers your WhatsApps and books the job, so you never have to put the tools down.</p>
        </div>
        <p className="relative hidden text-sm text-white/50 md:block">BoshUp! by KAI-TEQ</p>
      </section>
      <section className="relative z-10 -mt-8 flex flex-col items-center justify-center px-4 pb-10 md:mt-0 md:py-10">
        <div className="card w-full max-w-sm animate-rise p-7">{children}</div>
      </section>
    </main>
  );
}
