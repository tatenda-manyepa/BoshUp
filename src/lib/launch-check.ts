import { DateTime } from "luxon";

/**
 * What's wrong with the launch settings, or null. Checked by the 15-minute job:
 * a launch day in Netlify means customers are coming, and on Stripe's sandbox
 * keys they'd sign up without any real money arriving.
 */
export function launchProblem(launchDate: string, stripeKey: string | undefined): string | null {
  const date = launchDate.trim();
  if (!date) return null;
  if (!DateTime.fromFormat(date, "yyyy-MM-dd").isValid) return "LAUNCH_DATE in Netlify can't be read. Write it like 2027-02-01.";
  const key = (stripeKey ?? "").trim();
  if (/^(sk|rk)_live_/.test(key)) return null;
  const now = /_test_/.test(key) ? "BoshUp! is still using Stripe's sandbox (test) key" : key ? "STRIPE_SECRET_KEY in Netlify doesn't look like a live Stripe key" : "BoshUp! has no Stripe key";
  return `The launch date is set to ${date}, but ${now}, so no real payments can be taken. Follow "Stripe live mode" on the launch checklist, then redeploy.`;
}
