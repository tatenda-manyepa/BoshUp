import type { Metadata } from "next";
import Link from "next/link";
import { Section } from "@/components/legal-section";
import { COMPANY, TERMS_VERSION, companiesHouseUrl } from "@/lib/legal";

export const metadata: Metadata = { title: "Terms of service" };

// DRAFT for solicitor review before deposits or paid plans go live. Not legal advice.
// When this changes in a way that matters, bump TERMS_VERSION in src/lib/legal.ts.

const updated = new Date(`${TERMS_VERSION}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

export default function TermsPage() {
  const office = COMPANY.registeredOffice ? (
    <>with its registered office at {COMPANY.registeredOffice}</>
  ) : (
    <>with its registered office as shown on the <a href={companiesHouseUrl}>Companies House register</a></>
  );

  return (
    <>
      <p className="eyebrow mb-2">BoshUp! by {COMPANY.name}</p>
      <h1 className="h1">Terms of service</h1>
      <p className="mt-2 text-sm text-muted">Last updated {updated}</p>

      <div className="mt-6 rounded-2xl border border-sun-500/50 bg-sun-50 px-5 py-4 text-[15px] leading-relaxed text-amber-950">
        <p className="font-semibold">The short version</p>
        <ul className="mt-2 ml-5 list-disc space-y-1">
          <li>BoshUp! is a software tool that answers your WhatsApp messages and manages your bookings. It is not a marketplace, and we don&apos;t vouch for, employ or recommend any business that uses it.</li>
          <li>You are responsible for your work, your prices and how you treat your customers.</li>
          <li>We never hold your customers&apos; money. Any deposit or payment goes straight to you.</li>
          <li>BoshUp!&apos;s assistants use AI, which can make mistakes. Keep your details accurate, check your chats, and treat job tips and business insights as general information, not professional advice.</li>
          <li>Fraud and dishonesty are banned. If we suspect them, we can switch off BoshUp! on your WhatsApp and suspend your account straight away.</li>
        </ul>
      </div>

      <div className="mt-8">
        <Section id="about" n={1} title="About these terms">
          <p>
            BoshUp! is provided by {COMPANY.name} (&ldquo;KAI-TEQ&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;), a company registered in England and Wales under company number {COMPANY.number}, {office}. You can contact us at <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>.
          </p>
          <p>
            These terms apply to every business that creates a BoshUp! account (&ldquo;you&rdquo;). By ticking the box when you sign up, or by using BoshUp!, you agree to them on behalf of your business. If you don&apos;t agree, don&apos;t use BoshUp!.
          </p>
          <p>
            BoshUp! is for businesses only. You confirm that you are at least 18, that you are using BoshUp! for your trade, business or profession and not as a consumer, and that you have authority to agree to these terms for your business.
          </p>
        </Section>

        <Section id="what" n={2} title="What BoshUp! is, and what it isn't">
          <p>BoshUp! is software. It helps you reply to customers on your own WhatsApp Business number, take bookings, send reminders and keep track of jobs. Some of its replies are written by artificial intelligence, following the services, prices, hours and other details you give it.</p>
          <p>BoshUp! is not a marketplace or directory, and KAI-TEQ is not your agent, employer, partner or guarantor. In particular:</p>
          <ul>
            <li>Any contract for work is between you and your customer only. KAI-TEQ is not a party to it.</li>
            <li>We don&apos;t carry out, supervise, inspect or guarantee any work, and we don&apos;t recommend you to customers.</li>
            <li>The checks we run when you sign up (see section 3) help keep BoshUp! safe. Passing them is not an endorsement, a licence or a guarantee of your work, and you must not say that it is.</li>
          </ul>
        </Section>

        <Section id="account" n={3} title="Your account and our checks">
          <p>You must give us true, accurate and up-to-date information about yourself and your business, and keep it up to date. When you sign up we may check, for example, your mobile number (by sending a code), your business postcode, and, for a limited company, that the company is active on the Companies House register. We may repeat these checks or ask for more information at any time.</p>
          <p>You must keep your login details secure and not share your account. You are responsible for everything done through your account, including by anyone you let use it.</p>
        </Section>

        <Section id="responsibilities" n={4} title="Your responsibilities to your customers">
          <p>You alone are responsible for:</p>
          <ul>
            <li>the quality, safety and legality of your work, and for doing what you agree to do;</li>
            <li>your prices, quotes, deposits, cancellation terms and refunds;</li>
            <li>holding any licences, registrations, qualifications and insurance your work needs (for example Gas Safe registration for gas work);</li>
            <li>meeting your obligations under consumer law, including the Consumer Rights Act 2015 and, where they apply, customers&apos; cancellation rights under the Consumer Contracts Regulations 2013;</li>
            <li>the information you give BoshUp! (services, prices, hours, areas, policies) and checking that it is accurate. BoshUp! repeats what you tell it; it can still make mistakes, so check your chats and bookings and correct anything that is wrong.</li>
          </ul>
          <p>Any complaint, claim or dispute about your work is between you and your customer. You must deal with it promptly and fairly.</p>
        </Section>

        <Section id="payments" n={5} title="Payments and deposits">
          <p>KAI-TEQ never receives, holds or handles money that your customers pay you. If you take a deposit or payment, it must go directly to you, through your own payment provider account (such as your own Stripe account) or your own bank account.</p>
          <p>Refunds, chargebacks and disputes about customer payments are between you, your customer and your payment provider. We are not responsible for them, and we can&apos;t make or reverse a customer payment.</p>
          <p>You must not ask for or take a deposit or payment unless you genuinely intend, and are able, to do the work it is for.</p>
        </Section>

        <Section id="whatsapp" n={6} title="WhatsApp and other services">
          <p>BoshUp! works through WhatsApp, which is run by Meta. By connecting your number you also agree to, and must follow, the WhatsApp Business Terms of Service, the WhatsApp Business Messaging Policy and the WhatsApp Commerce Policy. In particular, you must only message people who have contacted you or agreed to hear from you.</p>
          <p>Meta can restrict or block a number at any time, and other services we rely on (for example for payments, text messages and AI) have their own rules and outages. We aren&apos;t responsible for what those services do, but we&apos;ll help where we can.</p>
        </Section>

        <Section id="acceptable-use" n={7} title="What you must not do">
          <p>You must not use BoshUp!, or let anyone else use it, to:</p>
          <ul>
            <li>commit fraud or any other crime, or help anyone else to;</li>
            <li>take deposits or payments for work you don&apos;t intend to do, can&apos;t do, or don&apos;t do without a good reason and a prompt refund;</li>
            <li>mislead customers about who you are, your business, your qualifications, your reviews or your prices, or pretend to be another business or person;</li>
            <li>send spam, or messages to people who haven&apos;t contacted you or agreed to hear from you;</li>
            <li>send abusive, threatening, harassing, discriminatory or sexually explicit messages;</li>
            <li>offer anything illegal, or anything WhatsApp&apos;s Commerce Policy doesn&apos;t allow;</li>
            <li>collect or use people&apos;s personal data unlawfully;</li>
            <li>attack, overload, copy, reverse engineer or get round the security of BoshUp!, or resell it without our written agreement.</li>
          </ul>
        </Section>

        <Section id="reports" n={8} title="Reports about your business">
          <p>Anyone can tell us about a business that uses BoshUp! through our <Link href="/report">Report a business</Link> page. We look at every report. We may contact you about it and ask for information, and you agree to answer honestly and promptly.</p>
          <p>Where the law allows, we may share information about you, your account and your messages with the police, Action Fraud, Trading Standards, Meta, payment providers or anyone else with a legal right to it, to prevent or investigate fraud or harm.</p>
        </Section>

        <Section id="suspension" n={9} title="Suspending or closing your account">
          <p>We can, at any time and without notice, switch off BoshUp! on your WhatsApp number, suspend your account, or close it, if we reasonably believe that:</p>
          <ul>
            <li>you have broken these terms, in particular section 5 or 7;</li>
            <li>you, or someone using your account, may be acting fraudulently or dishonestly, or putting customers at risk;</li>
            <li>information you gave us is false, or you failed or refused our checks;</li>
            <li>we need to look into a report about your business;</li>
            <li>the law, a court, a regulator, the police, Meta or a payment provider requires it; or</li>
            <li>continuing would expose your customers, other users or KAI-TEQ to harm or legal risk.</li>
          </ul>
          <p>While BoshUp! is switched off or suspended it won&apos;t answer or send messages for you, and you may not be able to use the app. Your own WhatsApp number stays yours. We will usually tell you why and give you a chance to respond, unless the law, an investigation or the risk of harm means we can&apos;t.</p>
          <p>If we suspend you and then find you did nothing wrong, we&apos;ll lift the suspension and credit you for the time you were suspended. If you did break these terms, we won&apos;t refund any fees, and we may close your account.</p>
        </Section>

        <Section id="plans" n={10} title="Free trial, plans and billing">
          <p>New accounts get a 7-day free trial with no card needed. After that, BoshUp! keeps working only on a paid plan. Plans are billed monthly in advance through Stripe, at the price shown when you choose the plan, and renew each month until you cancel.</p>
          <p>You can change or cancel your plan at any time in Settings. Cancelling takes effect at the end of the month you&apos;ve paid for. We don&apos;t refund part months, except where the law says we must or section 9 says we will.</p>
          <p>We may change our prices by giving you at least 30 days&apos; notice by email. If you don&apos;t want to pay the new price, you can cancel before it starts.</p>
        </Section>

        <Section id="data" n={11} title="Your data and your customers' data">
          <p>When BoshUp! handles your customers&apos; personal data (their names, numbers, messages, photos and bookings), you are the controller of that data and KAI-TEQ is your processor. We will:</p>
          <ul>
            <li>only use it to provide BoshUp! to you, on your instructions, and as the law requires;</li>
            <li>keep it confidential and secure, and make sure our staff and suppliers do too;</li>
            <li>use only the suppliers listed in our <Link href="/privacy">privacy policy</Link> (and tell you before we add new ones), on terms that protect the data;</li>
            <li>help you respond to people exercising their data rights, and tell you without undue delay if we become aware of a breach affecting your customers&apos; data;</li>
            <li>delete or return it when you close your account, unless the law requires us to keep it.</li>
          </ul>
          <p>Our <Link href="/dpa">data processing terms</Link> set this out in full and form part of these terms.</p>
          <p>You must have a lawful basis for the data you put into BoshUp! and tell your customers how you use their data. Our <Link href="/privacy">privacy policy</Link> explains how we use your own data.</p>
        </Section>

        <Section id="ip" n={12} title="Our software and your content">
          <p>KAI-TEQ owns BoshUp! and everything in it. We give you a non-exclusive, non-transferable right to use it for your business while your account is open. You keep ownership of your content (your business details, services and messages), and give us permission to use it only to run and improve BoshUp! for you.</p>
        </Section>

        <Section id="ai" n={13} title="AI assistants and their answers">
          <p>BoshUp!&apos;s assistants (the one that answers your customers, the one that helps you in the app, and any advisors on your plan) use artificial intelligence. AI can get things wrong, even with the checks we build in. In particular:</p>
          <ul>
            <li>The customer assistant only knows what you tell it. Keep your services, prices, hours, area and notes accurate and up to date, and read your chats. You can take over any chat at any time, and you are responsible for what is agreed with your customers, including anything the assistant says on your behalf.</li>
            <li>We check the assistant&apos;s replies for prices, times and dates that don&apos;t match your details, and stop or correct them. These checks reduce mistakes but can&apos;t catch every one. If you spot a wrong answer, tap <strong>Wrong answer?</strong> in the chat or email us, and put it right with your customer.</li>
            <li>Job guidance (tools, parts, materials, steps or shops) is general information to help you prepare. It is not professional, safety, technical or regulatory advice. Always follow the manufacturer&apos;s instructions, the regulations that apply to your trade, and your own training and judgement. Never rely on it for work you aren&apos;t qualified or registered to do.</li>
            <li>Business insights and suggestions (for example about your money, prices or growth) are worked out from your own data in BoshUp! and are for general information only. They are not financial, tax, investment, legal or accounting advice, and we are not regulated to give that. Assistants suggest; nothing changes until you approve it.</li>
            <li>Never ask an assistant to do anything dangerous, unlawful or misleading.</li>
          </ul>
          <p>We keep a record of assistant replies and the checks run on them so we can investigate problems and improve BoshUp!. See the <Link href="/privacy">privacy policy</Link>.</p>
        </Section>

        <Section id="availability" n={14} title="Availability and changes">
          <p>We work hard to keep BoshUp! running, but we can&apos;t promise it will always be available, error-free or that it will win you bookings. We may change, add or remove features. If we make a change that significantly reduces what your paid plan includes, we&apos;ll tell you and you can cancel.</p>
        </Section>

        <Section id="liability" n={15} title="Our liability to you">
          <p>Nothing in these terms limits our liability for death or personal injury caused by our negligence, for fraud, or for anything else the law doesn&apos;t allow us to limit.</p>
          <p>Otherwise:</p>
          <ul>
            <li>we are not liable for your work, your dealings with your customers, or anything your customers do;</li>
            <li>we are not liable for decisions you make, or work you carry out, based on what an AI assistant says (see section 13), except to the extent the loss is caused by our own negligence or breach of these terms;</li>
            <li>we are not liable for loss of profit, revenue, business, bookings, goodwill or data, or for any indirect or consequential loss;</li>
            <li>our total liability to you in any 12 months is limited to the greater of the fees you paid us in those 12 months and £100.</li>
          </ul>
        </Section>

        <Section id="indemnity" n={16} title="Your liability to us">
          <p>You will compensate KAI-TEQ for any claims, losses, fines and reasonable costs (including legal costs) we suffer because of your work, your dealings with your customers, the content you put into BoshUp!, or your breach of these terms or the law.</p>
        </Section>

        <Section id="changes" n={17} title="Changes to these terms">
          <p>We may update these terms. If a change matters, we&apos;ll email you at least 30 days before it takes effect, and you can cancel before then if you don&apos;t agree. We can make changes needed for legal, safety or security reasons sooner. The date at the top shows when they last changed.</p>
        </Section>

        <Section id="general" n={18} title="General">
          <ul>
            <li>These terms are the whole agreement between you and us about BoshUp!.</li>
            <li>You can&apos;t transfer your rights under them without our written agreement. We may transfer ours to another company that takes over BoshUp!.</li>
            <li>Nobody else has any right to enforce these terms under the Contracts (Rights of Third Parties) Act 1999.</li>
            <li>If a court decides part of these terms can&apos;t be enforced, the rest still applies. If we don&apos;t enforce a right straight away, we can still enforce it later.</li>
            <li>These terms are governed by the law of England and Wales, and the courts of England and Wales have exclusive jurisdiction.</li>
          </ul>
          <p>Questions? Email <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>.</p>
        </Section>
      </div>
    </>
  );
}
