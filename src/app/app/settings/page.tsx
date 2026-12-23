import type { Metadata } from "next";
import { AssistantFields } from "./assistant-fields";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { requireOwner } from "@/lib/auth";
import { env } from "@/lib/env";
import { hasPro } from "@/lib/plans";
import { PushSetup } from "../push-setup";
import { saveGeneral } from "./actions";
import { PageCard } from "./page-card";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Settings" };

export default async function GeneralSettings() {
  const { business: b, isOwner } = await requireOwner();
  const { data: wa } = isOwner ? await createAdminClient().from("whatsapp_accounts").select("status").eq("business_id", b.id).maybeSingle<{ status: string }>() : { data: null };
  const an = b.agent_name || "Jo";
  const vapid = env.vapidPublicKey();
  return (
    <>
    {isOwner && b.slug && <PageCard base={env.appUrl().replace(/\/$/, "")} slug={b.slug} intro={b.page_intro ?? ""} enabled={b.page_enabled !== false} live={wa?.status === "connected"} />}
    {vapid && (
      <div className="mb-6">
        <PushSetup publicKey={vapid} checklist={hasPro(b)} />
      </div>
    )}
    <ActionForm action={saveGeneral} className="space-y-6">
      <section className="card grid gap-4 sm:grid-cols-2">
        <h2 className="h2 sm:col-span-2">Business</h2>
        <label className="text-sm sm:col-span-2">
          Business name
          <input name="name" defaultValue={b.name} className="input mt-1" required />
          <span className="hint">Shown under the BoshUp! logo and to your customers.</span>
        </label>
        <label className="text-sm">
          Your first name
          <input name="owner_name" defaultValue={b.owner_name ?? ""} className="input mt-1" />
          <span className="hint">How the app and {an} greet you, e.g. &ldquo;Evening, Sam.&rdquo;</span>
        </label>
        <label className="text-sm">
          Your mobile (for alerts)
          <input name="owner_mobile" defaultValue={b.owner_mobile ?? ""} className="input mt-1" inputMode="tel" />
          <span className="hint">For your account checks, and a backup for alerts if app alerts are off.</span>
        </label>
        <AssistantFields name={b.agent_name || "Jo"} avatar={b.agent_avatar || "jo"} />
        <label className="text-sm">
          What you do
          <input name="trade" defaultValue={b.trade ?? ""} className="input mt-1" placeholder="e.g. Tiler" />
        </label>
        <label className="text-sm">
          Where you work
          <select name="work_mode" defaultValue={b.work_mode ?? (b.travel_radius_miles > 0 ? "mobile" : "premises")} className="input mt-1">
            <option value="mobile">I go to customers</option>
            <option value="premises">Customers come to me</option>
            <option value="both">Both ({an} asks each customer, or set it per service)</option>
          </select>
        </label>
        <label className="text-sm">
          Base postcode
          <input name="home_postcode" defaultValue={b.home_postcode ?? ""} className="input mt-1 uppercase" />
        </label>
        <label className="text-sm">
          How far you&apos;ll travel (miles)
          <input name="travel_radius_miles" type="number" min={0} max={200} defaultValue={b.travel_radius_miles} className="input mt-1" />
        </label>
      </section>

      <section className="card">
        <h2 className="h2">Business checks</h2>
        <ul className="mt-3 space-y-2 text-sm">
          <li className="flex items-center gap-2">
            <CheckDot ok={Boolean(b.owner_mobile_verified_at)} />
            {b.owner_mobile_verified_at ? `Mobile ${b.owner_mobile} confirmed by text` : "Mobile not confirmed yet"}
          </li>
          <li className="flex items-center gap-2">
            <CheckDot ok={b.legal_type !== "limited" || Boolean(b.company_checked_at)} />
            {b.legal_type === "limited"
              ? b.company_checked_at
                ? `${b.company_name} (no. ${b.company_number}) checked on Companies House`
                : `Limited company${b.company_number ? ` no. ${b.company_number}` : ""}, not checked yet`
              : b.legal_type === "partnership"
                ? "Partnership"
                : "Sole trader"}
          </li>
        </ul>
      </section>

      <section className="card grid gap-4 sm:grid-cols-2">
        <h2 className="h2 sm:col-span-2">Booking rules</h2>
        <label className="text-sm sm:col-span-2">
          How {an} books
          <select name="booking_mode" defaultValue={b.booking_mode} className="input mt-1">
            <option value="approve">I approve each booking with one tap</option>
            <option value="auto">Book free slots straight in</option>
          </select>
        </label>
        <label className="text-sm">Gap between jobs (minutes)<input name="buffer_minutes" type="number" min={0} max={240} defaultValue={b.buffer_minutes} className="input mt-1" /></label>
        <label className="text-sm">Minimum notice (hours)<input name="min_notice_hours" type="number" min={0} max={336} defaultValue={b.min_notice_hours} className="input mt-1" /></label>
        <label className="text-sm">Book up to (days ahead)<input name="max_days_ahead" type="number" min={1} max={365} defaultValue={b.max_days_ahead} className="input mt-1" /></label>
        <label className="text-sm">
          Start times every
          <select name="slot_step_minutes" defaultValue={b.slot_step_minutes} className="input mt-1">
            <option value={15}>15 minutes</option>
            <option value={30}>30 minutes</option>
            <option value={60}>Hour</option>
          </select>
        </label>
        <p className="hint sm:col-span-2">{an} also allows driving time between jobs when it knows both postcodes.</p>
      </section>

      <section className="card space-y-4">
        <h2 className="h2">What {an} should know</h2>
        <label className="block text-sm">
          FAQs and notes for {an}
          <textarea name="faqs" rows={5} defaultValue={b.faqs ?? ""} className="input mt-1" placeholder="e.g. We take card or bank transfer. Parking: please leave the drive free. We don't do gas work." />
        </label>
        <label className="block text-sm">
          Cancellation policy
          <textarea name="cancellation_policy" rows={2} defaultValue={b.cancellation_policy ?? ""} className="input mt-1" placeholder="e.g. Free to cancel up to 24 hours before. Deposits are kept for later cancellations." />
        </label>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" name="agent_enabled" defaultChecked={b.agent_enabled} />
          {an} replies to customers (untick to pause {an} everywhere)
        </label>
        <label className="flex items-start gap-2 text-sm font-medium">
          <input type="checkbox" name="owner_whatsapp_chat" defaultChecked={b.owner_whatsapp_chat ?? false} className="mt-1" />
          <span>
            Let me text my business WhatsApp number to talk to {an}
            <span className="hint block font-normal">Only if your mobile above is a different number from your business WhatsApp. Messages from it go to {an} as you, never as a customer.</span>
          </span>
        </label>
        <p className="hint">Reminders, checklists, feedback and aftercare are in <Link className="link" href="/app/settings/automations">Automations</Link>.</p>
      </section>
    </ActionForm>
    </>
  );
}

function CheckDot({ ok }: { ok: boolean }) {
  return (
    <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold ${ok ? "bg-emerald-100 text-emerald-800" : "bg-gray-100 text-gray-500"}`} aria-hidden="true">
      {ok ? "✓" : "–"}
    </span>
  );
}
