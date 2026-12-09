import Link from "next/link";
import { Logo } from "@/components/ui";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col px-4 py-4 md:px-5">
      <header className="flex items-center justify-between rounded-[22px] border border-line bg-white/80 px-5 py-3 backdrop-blur">
        <Logo />
        <nav className="flex items-center gap-4 text-sm">
          <Link href="/login" className="font-semibold text-muted transition duration-200 hover:text-ink">Log in</Link>
          <Link href="/signup" className="btn-primary">
            Start free trial <span aria-hidden="true">→</span>
          </Link>
        </nav>
      </header>

      <section className="relative mt-4 grid flex-1 items-center gap-10 overflow-hidden rounded-[22px] bg-brand-700 px-6 py-14 text-white md:grid-cols-[1.2fr_1fr] md:px-12">
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-sun-500/10 blur-3xl" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-32 left-10 h-96 w-96 rounded-full bg-brand-500/70 blur-3xl" aria-hidden="true" />
        <div className="relative animate-rise">
          <p className="eyebrow mb-5 text-sun-500">6:42pm · On the job</p>
          <h1 className="font-display text-5xl font-extrabold leading-[0.95] tracking-[-0.05em] md:text-7xl">
            You do the work. <span className="text-sun-500">We&apos;ll get you booked up.</span>
          </h1>
          <p className="mt-6 max-w-lg text-lg leading-relaxed text-white/75">
            BoshUp! answers your WhatsApps while you work, asks the right questions, and books jobs into real free slots in your diary.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/signup" className="btn-primary px-7 py-3.5 text-base">
              Start free trial <span aria-hidden="true">→</span>
            </Link>
            <Link href="/login" className="btn border border-white/20 bg-white/10 px-7 py-3.5 text-base text-white backdrop-blur hover:-translate-y-0.5 hover:bg-white/20">
              Log in
            </Link>
          </div>
          <p className="mt-4 text-sm text-white/55">No card. Free until BoshUp! books your first job, then 30 more days.</p>
        </div>
        <div className="relative mx-auto w-full max-w-sm animate-rise overflow-hidden rounded-[2rem] border-8 border-navy-900 bg-[#ece5dd] shadow-[0_30px_60px_-20px_rgba(0,0,0,0.6)] [animation-delay:150ms]" aria-hidden="true">
          <div className="flex items-center gap-3 bg-[#075e54] px-4 py-3">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-sun-500 font-display text-sm font-extrabold text-ink">B!</span>
            <div>
              <p className="text-sm font-semibold">Dave&apos;s Plumbing</p>
              <p className="text-[11px] text-white/70">answered by BoshUp!</p>
            </div>
          </div>
          <div className="space-y-2 p-4 text-sm text-ink">
            <p className="ml-auto max-w-[80%] animate-pop rounded-xl bg-wa-bubble px-3 py-2 [animation-delay:400ms]">Hi, can you service my boiler this week? It&apos;s a Worcester. M14 5RT</p>
            <p className="max-w-[85%] animate-pop rounded-xl bg-white px-3 py-2 [animation-delay:900ms]">Hi, I&apos;m BoshUp!, Dave&apos;s AI assistant. Yes! A boiler service is £80–£110. I can do Thu 9am, Thu 1pm or Fri 10am. Which suits?</p>
            <p className="ml-auto max-w-[80%] animate-pop rounded-xl bg-wa-bubble px-3 py-2 [animation-delay:1400ms]">Thursday 9 please. I&apos;m Sam</p>
            <p className="max-w-[85%] animate-pop rounded-xl bg-white px-3 py-2 [animation-delay:1900ms]">Lovely, Sam. You&apos;re booked for <strong>Thu 14 Jan, 9am</strong> at M14 5RT. Dave will confirm shortly. 👍</p>
          </div>
        </div>
      </section>

      <footer className="py-6 text-sm text-muted">BoshUp! by KAI-TEQ</footer>
    </main>
  );
}
