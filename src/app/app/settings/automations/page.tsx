import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { requireOwner } from "@/lib/auth";
import { fmtDay } from "@/lib/format";
import { access, hasPro } from "@/lib/plans";
import { automationsFor } from "@/lib/trade-defaults";
import { saveAutomations } from "../actions";
import { ResetWords } from "./reset-words";

export const metadata: Metadata = { title: "Automations" };

function Card({
  name,
  title,
  status,
  plans,
  on,
  children,
  i,
}: {
  name: string;
  title: string;
  status: "live" | "soon";
  /** Which plans keep it, shown during the free trial (when everything is on). */
  plans: string | null;
  on: boolean;
  children: React.ReactNode;
  i: number;
}) {
  return (
    <section className="card animate-rise space-y-3" style={{ animationDelay: `${i * 60}ms` }}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h2 className="h2">{title}</h2>
          {status === "live" ? (
            <span className="chip bg-emerald-100 text-emerald-800">Live</span>
          ) : (
            <span className="chip bg-sun-50 text-amber-900 ring-1 ring-sun-500/50">Ready, starts soon</span>
          )}
        </div>
        {/* The plan sits beside the switch, or under it on phones, so the labels line up down the page. */}
        <div className="flex shrink-0 flex-col items-end gap-2 sm:flex-row-reverse sm:items-center sm:gap-3">
          <label className="flex shrink-0 cursor-pointer items-center gap-2 text-sm font-semibold">
            <input type="checkbox" name={name} defaultChecked={on} className="peer sr-only" />
            <span className="relative h-6 w-11 rounded-full bg-gray-200 transition duration-300 after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition after:duration-300 peer-checked:bg-sun-500 peer-checked:after:translate-x-5 peer-focus-visible:ring-4 peer-focus-visible:ring-sun-500/30" aria-hidden="true" />
            <span className="sr-only">{title} on</span>
          </label>
          {plans && <span className="chip whitespace-nowrap bg-brand-50 text-brand-700">{plans}</span>}
        </div>
      </div>
      {children}
    </section>
  );
}

export default async function AutomationsPage() {
  const { business } = await requireOwner();
  const a = automationsFor(business);
  const trade = business.trade ? `your trade (${business.trade.toLowerCase()})` : "your trade";
  const pro = hasPro(business);
  const now = access(business);
  const trial = now.state === "trial" ? now : null;

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        {pro ? "Everything is switched on" : "Reminders are switched on"}, with words written for {trade}. Change anything you like, or switch it off.
      </p>
      {trial && (
        <p className="rounded-2xl border border-sun-500/50 bg-sun-50 px-4 py-3 text-sm text-ink">
          Your free trial includes everything here until {fmtDay(trial.endsAt.toISOString(), business.timezone)}. After that, you keep the ones in your plan, shown by each switch.{" "}
          <Link className="link" href="/app/settings/billing">Compare plans</Link>
        </p>
      )}
      <ActionForm key={JSON.stringify(a)} action={saveAutomations} className="space-y-4">
        <Card i={0} name="reminders_enabled" title="Reminders the day before" status="live" plans={trial ? "Starter and up" : null} on={a.reminders.on}>
          <p className="text-sm text-muted">Customers get a WhatsApp reminder the day before, and can reply to move it.</p>
          <label className="block text-sm">
            Extra note (added when WhatsApp allows)
            <textarea name="reminder_note" rows={2} defaultValue={a.reminders.note} className="input mt-1" maxLength={300} />
          </label>
        </Card>

        {pro && (<>
        <Card i={1} name="checklist_enabled" title="Pre-job checklist" status="live" plans={trial ? "Pro and up" : null} on={a.checklist.on}>
          <p className="text-sm text-muted">Sent to you as an app alert the evening before (or the morning of) each job, with the jobs and this list, so nothing gets left in the van. Turn alerts on in Settings › Business.</p>
          <label className="block text-sm">
            One item per line
            <textarea name="job_checklist" rows={5} defaultValue={a.checklist.items.join("\n")} className="input mt-1" />
          </label>
        </Card>

        <Card i={2} name="feedback_enabled" title="Customer feedback" status="live" plans={trial ? "Pro and up" : null} on={a.feedback.on}>
          <p className="text-sm text-muted">Up to 3 quick questions after each job. Happy customers are asked for a Google review; anything less comes privately to you.</p>
          <label className="block text-sm">
            Your Google review link (optional)
            <input name="google_review_url" type="url" defaultValue={business.google_review_url ?? ""} className="input mt-1" placeholder="https://g.page/r/…/review" />
            <span className="hint">In Google Business Profile, tap &quot;Ask for reviews&quot; and copy the link.</span>
          </label>
          <label className="block text-sm">
            One question per line (up to 3)
            <textarea name="feedback_questions" rows={3} defaultValue={a.feedback.questions.join("\n")} className="input mt-1" />
          </label>
        </Card>

        <Card i={3} name="aftercare_enabled" title="Aftercare message" status="live" plans={trial ? "Pro and up" : null} on={a.aftercare.on}>
          <p className="text-sm text-muted">Advice for your customer an hour or so after the job, in your words, sent with the first feedback question.</p>
          <label className="block text-sm">
            Message
            <textarea name="aftercare_message" rows={3} defaultValue={a.aftercare.message} className="input mt-1" maxLength={1000} />
          </label>
        </Card>
        </>)}
      </ActionForm>
      {!pro && (
        <section className="card animate-rise space-y-3" style={{ animationDelay: "60ms" }}>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="h2">More that runs itself</h2>
            <span className="chip bg-sun-50 text-amber-900 ring-1 ring-sun-500/50">Pro</span>
          </div>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
            <li>Pre-job checklist: what to bring, sent to your phone before each job.</li>
            <li>Customer feedback after each job, with a Google review request for happy customers.</li>
            <li>Automatic payment reminder when a customer hasn&apos;t paid after 3 days.</li>
            <li>Aftercare advice for your customer, in your words.</li>
          </ul>
          <Link className="link text-sm" href="/app/settings/billing">See plans</Link>
        </section>
      )}
      <ResetWords />
    </div>
  );
}
