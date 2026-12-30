import type { Metadata } from "next";
import Link from "next/link";
import { Section } from "@/components/legal-section";
import { env } from "@/lib/env";
import { COMPANY } from "@/lib/legal";

export const metadata: Metadata = { title: "Help" };

const FAQS: { id: string; q: string; a: React.ReactNode }[] = [
  {
    id: "start",
    q: "How do I get started?",
    a: (
      <p>
        <Link href="/signup">Start your free trial</Link>, pick your trade, check the services, prices and hours we fill in, and you&apos;re set up in about 5 minutes. Then use <strong>Practise with Jo</strong> (Settings) to chat as a customer would, and connect your WhatsApp number so Jo can answer real customers.
      </p>
    ),
  },
  {
    id: "practise",
    q: "What's the difference between Practise with Jo and connecting WhatsApp?",
    a: (
      <p>
        Practise with Jo is a private test chat inside the app: you play the customer, and test bookings don&apos;t count. Connecting WhatsApp (Settings › WhatsApp) links your real business number, so Jo replies to your actual customers.
      </p>
    ),
  },
  {
    id: "jo",
    q: "Who is Jo?",
    a: (
      <>
        <p>Jo is your assistant. On WhatsApp, Jo books your customers in using your own services, prices, hours and area. You can rename Jo in Settings › Business.</p>
        <p>
          On Pro, Jo is also your own assistant: tap <strong>Ask Jo</strong> in the app. Jo can get you ready for each job, find the nearest merchant or tip, and run your diary (&ldquo;what&apos;s on tomorrow?&rdquo;, &ldquo;approve Sam&rdquo;, &ldquo;I&apos;m off Friday&rdquo;). Customers talk to Jo on WhatsApp; you get alerts from the app (Settings › Business › Turn on alerts).
        </p>
      </>
    ),
  },
  {
    id: "quotes",
    q: "How do quotes from photos work?",
    a: (
      <p>
        A customer sends photos and says what they need. Jo drafts a quote using only your own prices, and it waits on Today for you to check. Nothing is sent until you tap <strong>Approve and send</strong>. The customer can accept on their phone and pick a time. Add your prices in Settings › Quotes. Quotes come with every plan.
      </p>
    ),
  },
  {
    id: "pass-on",
    q: "Can I pass a job to another tradesperson?",
    a: (
      <p>
        Yes, on every plan. In the Diary, tap <strong>Pass on</strong> next to the job, then <strong>Another tradesperson</strong>. They get the details and a yes or no button, and you get an alert when they answer. They only see the customer&apos;s contact details once they say yes, and they don&apos;t need BoshUp!. On Growth and the free trial you can also have a team, with their own logins and diaries.
      </p>
    ),
  },
  {
    id: "booking-page",
    q: "Is my booking page a website?",
    a: (
      <p>
        No. It&apos;s one simple page on BoshUp!&apos;s address with your logo, services, prices and a Book on WhatsApp button. Use it as a link to share in messages and on social media. If you already have a website, keep it and add the link there. Copy the link or change the page in Settings › Business.
      </p>
    ),
  },
  {
    id: "calls",
    q: "What happens when I miss a call?",
    a: (
      <>
        <p>You keep your number. In Settings › Calls you get a BoshUp! number and a short code to dial, which sends only the calls you can&apos;t take to BoshUp!.</p>
        <p>
          On Pro, Growth and the free trial, Jo answers, checks your diary and books the job. Pro has 200 minutes a month and Growth 500. On Starter, or when your minutes run out, callers get a message back instead so they can still book. There&apos;s never an extra charge. Your phone network may count the diverted calls as normal calls from your plan.
        </p>
      </>
    ),
  },
  {
    id: "messages",
    q: "What does Jo send to customers on its own?",
    a: (
      <p>
        A reminder the day before each job. On Pro, Growth and the free trial, Jo also sends a short follow-up after the job with your aftercare advice and feedback questions, asks happy customers for a Google review if you add your link, and sends one polite reminder if a payment link is still unpaid after 3 days. You can change the words or switch the reminder and follow-up off in Settings › Automations. Customers can reply STOP at any time to stop these messages, and START to turn them back on.
      </p>
    ),
  },
  {
    id: "control",
    q: "What if Jo gets something wrong?",
    a: (
      <p>
        Jo only offers the services, prices, hours and areas you&apos;ve set, and by default you approve every booking with one tap. Anything Jo isn&apos;t sure about, emergencies and complaints are handed to you. You can take over any chat in the Inbox at any time.
      </p>
    ),
  },
  {
    id: "trades",
    q: "I do more than one trade. Is that OK?",
    a: (
      <p>
        Yes, on every plan. Add each trade&apos;s services (Settings › Services), say which trade each belongs to, and where it happens if you work both at customers&apos; homes and your own place. Pro shows which trade earns most on the Money screen.
      </p>
    ),
  },
  {
    id: "plans",
    q: "How much is it, and can I cancel?",
    a: (
      <p>
        Starter £29, Pro £59 and Growth £99 a month, with no extra charges on any plan. Every account starts with a 7-day free trial, no card needed. Plans are monthly and you can cancel any time in Settings › Billing.
      </p>
    ),
  },
  {
    id: "data",
    q: "What happens to my customers' data?",
    a: (
      <p>
        It&apos;s used only to run your bookings, and never sold. Read our <Link href="/privacy">privacy notice</Link> and <Link href="/terms">terms</Link>. If you think a business using BoshUp! has treated you unfairly, <Link href="/report">report it to us</Link>.
      </p>
    ),
  },
];

export default function HelpPage() {
  const wa = env.supportWhatsapp().replace(/[^\d]/g, "");
  return (
    <>
      <p className="eyebrow mb-2">BoshUp! by {COMPANY.name}</p>
      <h1 className="h1">Help</h1>
      <p className="mt-2 text-[15px] text-muted">Quick answers, and how to reach a real person.</p>

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <a href={`mailto:${COMPANY.email}`} className="card block transition duration-300 hover:-translate-y-0.5">
          <p className="text-sm text-muted">Email us</p>
          <p className="font-display text-lg font-bold">{COMPANY.email}</p>
          <p className="mt-1 text-xs text-muted">We reply within one working day.</p>
        </a>
        {wa ? (
          <a href={`https://wa.me/${wa}`} className="card block transition duration-300 hover:-translate-y-0.5" target="_blank" rel="noopener noreferrer">
            <p className="text-sm text-muted">WhatsApp us</p>
            <p className="font-display text-lg font-bold">+{wa}</p>
            <p className="mt-1 text-xs text-muted">Weekdays, 9am to 5pm.</p>
          </a>
        ) : (
          <div className="card">
            <p className="text-sm text-muted">Already signed up?</p>
            <p className="font-display text-lg font-bold">Ask Jo in the app</p>
            <p className="mt-1 text-xs text-muted">Jo knows how every screen and setting works.</p>
          </div>
        )}
      </div>

      <div className="mt-8">
        {FAQS.map((f, i) => (
          <Section key={f.id} id={f.id} n={i + 1} title={f.q}>
            {f.a}
          </Section>
        ))}
      </div>
    </>
  );
}
