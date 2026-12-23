import Link from "next/link";
import { Logo } from "@/components/ui";
import { bookOnWhatsApp, outwardCode } from "@/lib/business-page";
import { priceText } from "@/lib/templates";
import type { Business, Service } from "@/lib/types";
import { logoUrl } from "@/lib/whatsapp/branding";

export type PageService = Pick<Service, "id" | "name" | "description" | "duration_minutes" | "price_from_pence" | "price_to_pence" | "price_note" | "deposit_pence" | "pay_in_full">;

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "B";

/** The public page itself: logo, services and prices, Book on WhatsApp. */
export function BusinessPageView({ b, services, phone }: { b: Business; services: PageService[]; phone: string | null }) {
  const logo = logoUrl(b);
  const assistant = b.agent_name || "Jo";
  const area = outwardCode(b.home_postcode);
  const where = b.work_mode === "premises" ? `Based in ${area ?? "the area"}` : b.work_mode === "both" ? `Visits and appointments${area ? ` around ${area}` : ""}` : `Comes to you${area ? ` around ${area}` : ""}`;
  const book = bookOnWhatsApp(phone, b.name);

  return (
    <main className="min-h-screen bg-canvas">
      <header className="bg-brand-700 text-white">
        <div className="mx-auto max-w-2xl px-5 pb-10 pt-8 md:pt-12">
          <div className="flex items-center gap-4">
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt={`${b.name} logo`} width={72} height={72} className="h-[72px] w-[72px] rounded-2xl bg-white object-cover shadow-lg" />
            ) : (
              <span className="flex h-[72px] w-[72px] items-center justify-center rounded-2xl bg-sun-500 font-display text-2xl font-extrabold text-ink shadow-lg" aria-hidden="true">
                {initials(b.name)}
              </span>
            )}
            <div>
              <h1 className="font-display text-3xl font-extrabold leading-tight tracking-[-0.03em] md:text-4xl">{b.name}</h1>
              <p className="mt-1 text-sm text-white/75">
                {b.trade ? `${b.trade} · ` : ""}
                {where}
              </p>
            </div>
          </div>
          {b.page_intro && <p className="mt-6 max-w-xl text-[15px] leading-relaxed text-white/90">{b.page_intro}</p>}
          {book ? (
            <div className="mt-7">
              <a href={book} className="btn-primary px-6 py-3 text-base" target="_blank" rel="noopener noreferrer">
                Book on WhatsApp
              </a>
              <p className="mt-3 text-xs text-white/70">Book any time with {assistant}, our AI assistant. Day or night, it answers in seconds.</p>
            </div>
          ) : (
            <p className="mt-7 inline-flex rounded-full bg-white/10 px-4 py-2 text-sm text-white/85">Online booking opens soon.</p>
          )}
        </div>
      </header>

      <section className="mx-auto max-w-2xl px-5 py-8">
        <p className="eyebrow">Services and prices</p>
        {services.length ? (
          <div className="mt-4 space-y-3">
            {services.map((s) => {
              const link = bookOnWhatsApp(phone, b.name, s.name);
              return (
                <div key={s.id} className="card flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold">{s.name}</p>
                    <p className="text-sm text-muted">
                      {priceText(s)} · {s.duration_minutes} min
                      {s.deposit_pence > 0 ? (s.pay_in_full ? " · paid when booking" : ` · £${(s.deposit_pence / 100).toFixed(2).replace(/\.00$/, "")} deposit`) : ""}
                    </p>
                    {s.description && <p className="mt-1 text-sm">{s.description}</p>}
                  </div>
                  {link && (
                    <a href={link} className="btn-secondary px-3 py-1.5 text-sm" target="_blank" rel="noopener noreferrer">
                      Book
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="mt-4 text-sm text-muted">Message us on WhatsApp for prices.</p>
        )}

        <div className="mt-8 grid gap-3 text-sm sm:grid-cols-3">
          <div className="card py-4">
            <p className="font-semibold">Quick answers</p>
            <p className="mt-1 text-muted">{assistant} replies straight away and books you in.</p>
          </div>
          <div className="card py-4">
            <p className="font-semibold">Reminders</p>
            <p className="mt-1 text-muted">A WhatsApp reminder the day before. Reply STOP any time.</p>
          </div>
          <div className="card py-4">
            <p className="font-semibold">Pay securely</p>
            <p className="mt-1 text-muted">By card, Apple Pay or Google Pay, straight to {b.name}.</p>
          </div>
        </div>
        {b.cancellation_policy && (
          <div className="mt-6 text-sm text-muted">
            <p className="font-semibold text-ink">Cancellations</p>
            <p className="mt-1">{b.cancellation_policy}</p>
          </div>
        )}
      </section>

      <footer className="mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-6 text-xs text-muted">
        <Link href="/" aria-label="BoshUp!">
          <Logo className="origin-left scale-75" />
        </Link>
        <span>
          Booking page by BoshUp! · <Link className="hover:underline" href="/privacy">Privacy</Link> · <Link className="hover:underline" href={`/report?b=${b.id}`}>Report this business</Link>
        </span>
      </footer>
    </main>
  );
}
