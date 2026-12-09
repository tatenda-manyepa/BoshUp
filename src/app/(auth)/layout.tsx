import Link from "next/link";
import { Logo } from "@/components/ui";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="grid min-h-screen md:grid-cols-[1.05fr_1fr]">
      <section className="relative hidden overflow-hidden bg-brand-700 p-10 text-white md:flex md:flex-col md:justify-between">
        <video
          className="absolute inset-0 h-full w-full object-cover motion-reduce:hidden"
          src="/videos/hero-1b.mp4"
          poster="/videos/hero-1b.jpg"
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          aria-hidden="true"
        />
        <div
          className="absolute inset-0 hidden bg-cover bg-center motion-reduce:block"
          style={{ backgroundImage: "url(/videos/hero-1b.jpg)" }}
          aria-hidden="true"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-brand-700/95 via-brand-700/80 to-brand-700/45" aria-hidden="true" />
        <div className="absolute inset-0 bg-gradient-to-t from-navy-900/70 via-transparent to-navy-900/30" aria-hidden="true" />
        <Link href="/" className="relative"><Logo tone="dark" /></Link>
        <div className="relative max-w-md animate-rise">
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
