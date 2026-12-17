import type { Metadata } from "next";
import Link from "next/link";
import { Section } from "@/components/legal-section";
import { COMPANY, PRIVACY_VERSION, companiesHouseUrl } from "@/lib/legal";

export const metadata: Metadata = { title: "Privacy policy" };

// DRAFT for solicitor review. Not legal advice.
// When this changes in a way that matters, bump PRIVACY_VERSION in src/lib/legal.ts.

const updated = new Date(`${PRIVACY_VERSION}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

const SUPPLIERS: [string, string, string][] = [
  ["Supabase", "Database, logins and file storage", "UK (London)"],
  ["Netlify", "Hosting the app", "USA and worldwide"],
  ["Meta (WhatsApp)", "Sending and receiving WhatsApp messages", "USA and EU"],
  ["Anthropic", "The AI that writes BoshUp!'s replies", "USA"],
  ["Stripe", "Taking payment for BoshUp! plans", "UK, EU and USA"],
  ["Twilio", "Texting sign-up codes", "USA"],
  ["Resend", "Sending account emails", "USA"],
  ["Google Workspace", "Our own email", "UK, EU and USA"],
];

export default function PrivacyPage() {
  return (
    <>
      <p className="eyebrow mb-2">BoshUp! by {COMPANY.name}</p>
      <h1 className="h1">Privacy policy</h1>
      <p className="mt-2 text-sm text-muted">Last updated {updated}</p>

      <div className="mt-8">
        <Section id="who" n={1} title="Who we are">
          <p>
            BoshUp! is run by {COMPANY.name}, company number {COMPANY.number}, registered in England and Wales (<a href={companiesHouseUrl}>Companies House</a>
            {COMPANY.registeredOffice ? `, registered office ${COMPANY.registeredOffice}` : ""}).
            {COMPANY.icoNumber ? ` We are registered with the Information Commissioner's Office under number ${COMPANY.icoNumber}.` : ""} For anything about your data, email <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>.
          </p>
          <p>This policy covers three groups of people:</p>
          <ul>
            <li><strong>Business owners</strong> who use BoshUp!. We are the controller of your account data.</li>
            <li><strong>Customers</strong> who message a business that uses BoshUp!. The business is the controller of your data and we process it for them, so their own privacy notice also applies. Section 4 explains what we do with it.</li>
            <li><strong>People who report a business</strong> through our <Link href="/report">report form</Link>. We are the controller of your report.</li>
          </ul>
        </Section>

        <Section id="owners" n={2} title="Business owners: what we collect and why">
          <ul>
            <li><strong>Account details</strong>: your name, email, password (stored scrambled), mobile number, business name, trade, postcode and, for a limited company, its Companies House details. We use these to run your account and to check that your business is genuine (lawful basis: performing our contract with you, and our legitimate interest in preventing fraud).</li>
            <li><strong>Your settings and bookings</strong>: services, prices, hours, diary and chats, so BoshUp! can work for you (contract).</li>
            <li><strong>Billing</strong>: your plan and payment history. Stripe holds your card details; we never see the full number (contract, and our legal duty to keep accounts).</li>
            <li><strong>Usage and security logs</strong>: when you log in and what fails, to keep BoshUp! secure and fix problems (legitimate interests).</li>
            <li><strong>Emails from us</strong>: we&apos;ll email you about your account, billing and changes to our terms. We&apos;ll only send marketing if you agree, and you can stop it any time.</li>
          </ul>
        </Section>

        <Section id="checks" n={3} title="Fraud prevention">
          <p>To protect customers, we check mobile numbers, postcodes and company details, and we look into reports about businesses. If we suspect fraud we may switch off BoshUp! for a business, suspend its account, and share relevant information with the police, Action Fraud, Trading Standards, Meta or payment providers where the law allows (legitimate interests in preventing fraud, and legal obligations).</p>
        </Section>

        <Section id="customers" n={4} title="Customers of businesses that use BoshUp!">
          <p>When you message a business on WhatsApp and it uses BoshUp!, we process on its behalf: your name and number as WhatsApp shares them, your messages, anything you send (photos, voice notes, videos, documents), and booking details such as the job, address or postcode and time. BoshUp!&apos;s AI reads your messages and recent photos to reply and book the job for the business.</p>
          <p>The business decides how long it keeps this, and you should contact it to use your data rights. If you can&apos;t reach it, contact us and we&apos;ll pass your request on or help.</p>
        </Section>

        <Section id="reporters" n={5} title="People who report a business">
          <p>We keep what you tell us in your report, and your name and contact details if you give them, to investigate the business and, if needed, take action or pass it to the authorities (legitimate interests in preventing fraud and harm). We store a scrambled code made from your internet connection for one purpose: to stop the form being flooded. We don&apos;t tell the business who reported it unless the law requires us to.</p>
        </Section>

        <Section id="suppliers" n={6} title="Who we share data with">
          <p>We don&apos;t sell personal data. We use these suppliers to run BoshUp!, each under a contract that protects the data:</p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line text-muted">
                  <th className="py-2 pr-4 font-semibold">Supplier</th>
                  <th className="py-2 pr-4 font-semibold">What for</th>
                  <th className="py-2 font-semibold">Where</th>
                </tr>
              </thead>
              <tbody>
                {SUPPLIERS.map(([name, what, where]) => (
                  <tr key={name} className="border-b border-line/60">
                    <td className="py-2 pr-4 font-medium text-ink">{name}</td>
                    <td className="py-2 pr-4">{what}</td>
                    <td className="py-2">{where}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>We also look up company numbers on the public Companies House register and postcodes on postcodes.io. Where data goes outside the UK, we rely on the UK&apos;s adequacy regulations (including the UK–US data bridge) or the UK International Data Transfer Addendum to protect it.</p>
        </Section>

        <Section id="retention" n={7} title="How long we keep data">
          <ul>
            <li>Account data: while your account is open, then up to 6 years for tax and legal records, and to deal with any claims.</li>
            <li>Chats and bookings: while your account is open. We delete them within 90 days of the account closing, unless the law or an open investigation needs us to keep them.</li>
            <li>Reports: up to 6 years after we close the report, in case of later fraud or legal claims.</li>
          </ul>
        </Section>

        <Section id="rights" n={8} title="Your rights">
          <p>You can ask us to see, correct, delete or move your data, to restrict or object to how we use it, and to withdraw any consent you gave. Email <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>; we&apos;ll reply within a month. Some rights have limits, for example we may need to keep data to prevent fraud.</p>
          <p>If you&apos;re unhappy with how we&apos;ve handled your data, please tell us first. You can also complain to the Information Commissioner&apos;s Office at ico.org.uk or on 0303 123 1113.</p>
        </Section>

        <Section id="security" n={9} title="Security and cookies">
          <p>Data is encrypted in transit and stored with access controls, so each business can only see its own data. We use only the cookies needed to keep you logged in; we don&apos;t use advertising or tracking cookies.</p>
        </Section>

        <Section id="changes" n={10} title="Changes to this policy">
          <p>We&apos;ll update this page when things change and email account holders about important changes. The date at the top shows the last update.</p>
        </Section>
      </div>
    </>
  );
}
