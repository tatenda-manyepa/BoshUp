import Link from "next/link";
import { Logo } from "@/components/ui";
import { HeroVideos } from "./hero-videos";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="grid min-h-screen md:grid-cols-[1.05fr_1fr]">
      <section className="relative hidden overflow-hidden bg-brand-700 p-10 text-white md:flex md:flex-col">
        <HeroVideos />
        <div className="absolute inset-0 bg-gradient-to-t from-brand-700 from-10% via-brand-700/60 via-45% to-brand-700/0" aria-hidden="true" />
        <div className="absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-navy-900/60 to-transparent" aria-hidden="true" />
        <Link href="/" className="relative"><Logo tone="dark" /></Link>
        <div className="relative mt-auto max-w-md animate-rise pb-8">
          <p className="eyebrow mb-4 text-sun-500">6:42pm · On the job</p>
          <h2 className="font-display text-5xl font-extrabold leading-[0.98] tracking-[-0.045em]">
            You do the work. <span className="text-sun-500">We&apos;ll get you booked up.</span>
          </h2>
          <p className="mt-5 text-white/70">Up a ladder? Under a sink? BoshUp! answers your WhatsApps and books the job, so you never have to put the tools down.</p>
        </div>
        <p className="relative text-sm text-white/50">BoshUp! by KAI-TEQ</p>
      </section>
      <section className="flex flex-col items-center justify-center px-4 py-10">
        <Link href="/" className="mb-8 md:hidden"><Logo /></Link>
        <div className="card w-full max-w-sm animate-rise p-7">{children}</div>
      </section>
    </main>
  );
}
