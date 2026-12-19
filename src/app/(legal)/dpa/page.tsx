import type { Metadata } from "next";
import Link from "next/link";
import { Section } from "@/components/legal-section";
import { COMPANY, DPA_VERSION, companiesHouseUrl } from "@/lib/legal";
import { SUPPLIERS } from "../privacy/suppliers";

export const metadata: Metadata = { title: "Data processing terms" };

// DRAFT for solicitor review. Not legal advice. Written to meet UK GDPR Article 28(3).
// When this changes in a way that matters, bump DPA_VERSION in src/lib/legal.ts.

const updated = new Date(`${DPA_VERSION}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

export default function DpaPage() {
  return (
    <>
      <p className="eyebrow mb-2">BoshUp! by {COMPANY.name}</p>
      <h1 className="h1">Data processing terms</h1>
      <p className="mt-2 text-sm text-muted">Last updated {updated}</p>
      <p className="mt-4 text-[15px] leading-relaxed text-ink/85">
        These terms are part of the <Link className="link" href="/terms">BoshUp! terms of service</Link>. They cover how {COMPANY.name} handles your customers&apos; personal data for you. You agree to them when you agree to the terms of service. If anything here conflicts with the terms of service about your customers&apos; personal data, these terms win.
      </p>

      <div className="mt-8">
        <Section id="roles" n={1} title="Who does what">
          <p>
            <strong>You</strong> (the business using BoshUp!) are the <strong>controller</strong> of your customers&apos; personal data. <strong>{COMPANY.name}</strong> (company number{" "}
            <a href={companiesHouseUrl}>{COMPANY.number}</a>) is your <strong>processor</strong>: we handle that data only to provide BoshUp! to you.
          </p>
          <p>For your own account details (your name, email, mobile and billing), we are the controller. Our <Link href="/privacy">privacy policy</Link> explains that.</p>
        </Section>

        <Section id="details" n={2} title="What we process, and why">
          <ul>
            <li><strong>Subject matter and purpose:</strong> answering your customers on WhatsApp (and, if you use them, phone and other channels), booking them into your diary, sending reminders, checklists, follow-ups and deposit links, and showing all of this to you and your team in the app.</li>
            <li><strong>Duration:</strong> while your account is open, then as section 9 says.</li>
            <li><strong>People:</strong> your customers and people who contact your business, and any subcontractors you pass jobs to.</li>
            <li><strong>Data:</strong> names, phone numbers and WhatsApp IDs, postcodes and addresses, messages, photos, voice notes and files they send, booking details, feedback, and whether a deposit was paid (not card details: Stripe handles those directly).</li>
            <li><strong>Special category data:</strong> BoshUp! isn&apos;t designed for it. Customers sometimes share health details (for example with a massage therapist). If they do, we protect it in the same way, and you are responsible for having a lawful basis to use it.</li>
          </ul>
        </Section>

        <Section id="instructions" n={3} title="Only on your instructions">
          <p>We process your customers&apos; data only on your documented instructions. Those instructions are these terms, the terms of service and how you set up and use BoshUp!. The only exception is where the law requires us to do something else, and then we&apos;ll tell you first unless the law forbids it. If we think an instruction breaks data protection law, we&apos;ll tell you.</p>
        </Section>

        <Section id="security" n={4} title="Confidentiality and security">
          <p>Everyone at {COMPANY.name} who can access your customers&apos; data is bound to keep it confidential. We keep it secure with measures that suit the risk, including:</p>
          <ul>
            <li>data held in the UK (London) by our database provider, encrypted in transit and at rest;</li>
            <li>row-level security, so each business can only reach its own data, and team members only through the owner&apos;s account;</li>
            <li>secret keys kept on the server only, never in the app or the browser;</li>
            <li>photos and files in private storage, shown only to signed-in members of the business;</li>
            <li>access by our staff only when needed to support you or keep BoshUp! safe, and logged.</li>
          </ul>
        </Section>

        <Section id="subprocessors" n={5} title="Our suppliers (sub-processors)">
          <p>You allow us to use the suppliers below. Each is bound by a written contract with data protection terms at least as protective as these. We&apos;ll give you at least 14 days&apos; notice by email before adding or replacing one, so you can object. If you object on reasonable data protection grounds and we can&apos;t resolve it, you can close your account and we&apos;ll refund any month you&apos;ve paid for and not used. We remain responsible to you for our suppliers.</p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line"><th className="py-2 pr-4">Supplier</th><th className="py-2 pr-4">What for</th><th className="py-2">Where</th></tr>
              </thead>
              <tbody>
                {SUPPLIERS.map(([name, what, where]) => (
                  <tr key={name} className="border-b border-line/60"><td className="py-2 pr-4 font-semibold">{name}</td><td className="py-2 pr-4">{what}</td><td className="py-2">{where}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>Deposits are paid into <strong>your own</strong> Stripe account. For those payments, Stripe works for you, under your agreement with Stripe.</p>
        </Section>

        <Section id="transfers" n={6} title="Data leaving the UK">
          <p>Some suppliers process data outside the UK (see the table). Where they do, we rely on UK adequacy regulations or put in place the UK International Data Transfer Agreement or the UK Addendum to the EU Standard Contractual Clauses, with any extra safeguards needed.</p>
        </Section>

        <Section id="help" n={7} title="Helping you">
          <ul>
            <li><strong>People&apos;s rights:</strong> you can see your customers and their chats in the app. If you need to correct, delete or copy someone&apos;s data to answer a request, email us and we&apos;ll do it promptly. If a customer contacts us directly, we&apos;ll pass it to you.</li>
            <li><strong>Data protection impact assessments</strong> and consultations with the ICO: we&apos;ll give you the information you reasonably need about BoshUp!.</li>
          </ul>
        </Section>

        <Section id="breaches" n={8} title="If something goes wrong">
          <p>If we become aware of a personal data breach affecting your customers&apos; data, we&apos;ll tell you without undue delay, and within 48 hours where we can. We&apos;ll say what happened, what data and people it affects, and what we&apos;re doing about it, and we&apos;ll help you meet your own duty to tell the ICO and the people affected.</p>
        </Section>

        <Section id="end" n={9} title="When you leave">
          <p>When you close your account, we delete your customers&apos; data within 30 days, unless the law requires us to keep some of it. You can ask us for a copy of it within those 30 days. Backups are overwritten in the normal course within a further 30 days.</p>
        </Section>

        <Section id="audits" n={10} title="Showing that we comply">
          <p>We&apos;ll give you the information you reasonably need to show that we meet these terms, and answer reasonable written questions. If that isn&apos;t enough, or a regulator requires it, you (or an independent auditor bound by confidentiality) can audit us once a year with 30 days&apos; notice, at your cost, in a way that doesn&apos;t expose other customers&apos; data.</p>
        </Section>

        <Section id="liability" n={11} title="Liability">
          <p>Each of us is liable under these terms as the terms of service say, including its limits, except where data protection law doesn&apos;t allow a limit.</p>
        </Section>

        <Section id="contact" n={12} title="Contact">
          <p>Questions about these terms or your customers&apos; data: <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>.</p>
        </Section>
      </div>
    </>
  );
}
