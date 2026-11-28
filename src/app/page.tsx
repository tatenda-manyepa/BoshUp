import Link from "next/link";
import { Logo } from "@/components/ui";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col px-5 py-6">
      <header className="flex items-center justify-between">
        <Logo />
        <nav className="flex items-center gap-3 text-sm">
          <Link href="/login" className="font-semibold text-muted hover:text-ink">Log in</Link>
          <Link href="/signup" className="btn-primary">Start free trial</Link>
        </nav>
      </header>

      <section className="grid flex-1 items-center gap-10 py-16 md:grid-cols-2">
        <div>
          <p className="chip mb-4 bg-sun-400/30 text-amber-900">For anyone who takes bookings by phone</p>
          <h1 className="text-4xl font-bold leading-tight tracking-tight md:text-5xl">Missed a call? Onnie&apos;s on it.</h1>
          <p className="mt-4 text-lg text-muted">
            Onnie answers your WhatsApps while you work, asks the right questions, and books jobs into real free slots in your diary.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/signup" className="btn-primary px-6 py-3 text-base">Start free trial</Link>
          </div>
          <p className="mt-3 text-sm text-muted">No card. Free until Onnie books your first job, then 30 more days.</p>
        </div>
        <div className="mx-auto w-full max-w-sm rounded-[2rem] border-8 border-ink bg-[#ece5dd] p-4 shadow-xl" aria-hidden="true">
          <div className="space-y-2 text-sm">
            <p className="ml-auto max-w-[80%] rounded-xl bg-[#dcf8c6] px-3 py-2">Hi, can you service my boiler this week? It&apos;s a Worcester. M14 5RT</p>
            <p className="max-w-[85%] rounded-xl bg-white px-3 py-2">Hi, I&apos;m Onnie, Dave&apos;s AI assistant. Yes! A boiler service is £80–£110. I can do Thu 9am, Thu 1pm or Fri 10am. Which suits?</p>
            <p className="ml-auto max-w-[80%] rounded-xl bg-[#dcf8c6] px-3 py-2">Thursday 9 please. I&apos;m Sam</p>
            <p className="max-w-[85%] rounded-xl bg-white px-3 py-2">Lovely, Sam. You&apos;re booked for <strong>Thu 14 Jan, 9am</strong> at M14 5RT. Dave will confirm shortly.</p>
          </div>
        </div>
      </section>

      <footer className="border-t border-line py-6 text-sm text-muted">Onnie by KAI-TEQ</footer>
    </main>
  );
}
