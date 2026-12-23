import { PLANS, fmtPounds, type PaidPlan } from "@/lib/plans";
import { SubmitButton } from "@/components/submit-button";
import { choosePlan } from "./billing-actions";

/** The three flat plans. Picking one goes to Stripe Checkout. */
export function PlanPicker({ current }: { current?: PaidPlan | null }) {
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {PLANS.map((p, i) => (
        <form
          key={p.id}
          action={choosePlan}
          style={{ animationDelay: `${i * 70}ms` }}
          className={`card relative flex animate-rise flex-col transition duration-300 hover:-translate-y-1 ${p.popular ? "border-sun-500 ring-2 ring-sun-500/40" : ""}`}
        >
          <input type="hidden" name="plan" value={p.id} />
          {p.popular && <span className="chip absolute -top-3 left-5 bg-sun-500 text-ink">Most popular</span>}
          <h3 className="h2">{p.name}</h3>
          <p className="mt-1 font-semibold text-ink">&ldquo;{p.tagline}&rdquo;</p>
          <p className="mt-1 text-sm text-muted">{p.blurb}</p>
          <p className="mt-4 font-display text-4xl font-extrabold tracking-[-0.04em] text-ink">
            {fmtPounds(p.pence)}
            <span className="ml-1 font-sans text-sm font-medium tracking-normal text-muted">a month</span>
          </p>
          <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted">What you get</p>
          <ul className="mt-2 flex-1 space-y-2 text-sm">
            {p.features.map((f) => (
              <li key={f} className={`flex gap-2 ${/The Gaffer|The Books/.test(f) ? "font-semibold text-ink" : ""}`}>
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sun-600" aria-hidden="true" />
                {f}
              </li>
            ))}
          </ul>
          {current === p.id ? (
            <p className="mt-5 rounded-full bg-emerald-100 py-2.5 text-center text-sm font-semibold text-emerald-800">Your plan</p>
          ) : (
            <SubmitButton pendingText="Opening Stripe…" className={`mt-5 w-full ${p.popular ? "btn-primary" : "btn-navy"}`}>{current ? `Switch to ${p.name}` : `Choose ${p.name}`}</SubmitButton>
          )}
        </form>
      ))}
    </div>
  );
}

export function PlanSmallPrint() {
  return (
    <p className="mt-4 text-center text-xs text-muted">
      Flat monthly prices. No extra charges, no per-message fees, cancel any time. Every trade you do is included on every plan.
    </p>
  );
}
