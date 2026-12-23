import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { Notice } from "@/components/ui";
import { requireOwner } from "@/lib/auth";
import { fmtDayTime } from "@/lib/format";
import type { WhatsAppAccount } from "@/lib/types";
import { connectManually } from "../actions";
import { Disconnect } from "./disconnect";
import { EmbeddedSignup } from "./embedded-signup";
import { Branding } from "./branding";
import { cardUrl, logoUrl } from "@/lib/whatsapp/branding";

export const metadata: Metadata = { title: "WhatsApp" };

export default async function WhatsAppSettings() {
  const { supabase, business } = await requireOwner();
  const { data: account } = await supabase.from("whatsapp_accounts").select("*").eq("business_id", business.id).maybeSingle<WhatsAppAccount>();
  const appId = process.env.NEXT_PUBLIC_META_APP_ID;
  const configId = process.env.NEXT_PUBLIC_META_ES_CONFIG_ID;
  const graphVersion = process.env.WHATSAPP_GRAPH_VERSION || "v24.0";
  const assistant = business.agent_name || "Jo";
  const photo = account?.profile_photo_status;
  const logoTemplates = Object.entries(account?.template_statuses ?? {}).filter(([name]) => name.endsWith("_logo"));

  return (
    <div className="space-y-6">
      {account ? (
        <section className="card">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm text-muted">Connected number</p>
              <p className="text-xl font-bold">{account.display_phone ?? account.phone_number_id}</p>
              <p className="text-sm text-muted">
                {account.verified_name ? `${account.verified_name} · ` : ""}
                {account.coexistence ? "Shared with the WhatsApp Business app · " : ""}
                connected {fmtDayTime(account.connected_at, business.timezone)}
              </p>
            </div>
            <Disconnect assistant={business.agent_name || "Jo"} />
          </div>
          {account.status !== "connected" && (
            <div className="mt-4"><Notice tone="error">{account.last_error ?? "There's a problem with this connection. Reconnect below."}</Notice></div>
          )}
          {account.status !== "connected" && appId && configId && (
            <div className="mt-4"><EmbeddedSignup appId={appId} configId={configId} graphVersion={graphVersion} /></div>
          )}
          {account.status === "connected" && <div className="mt-4">
            <Notice tone="success">{business.agent_name || "Jo"} is answering this number. Message it from another phone to see it work.</Notice>
          </div>}
          <p className="mt-4 text-sm">
            <span className="font-semibold">Reminder message: </span>
            {account.reminder_template_status === "APPROVED"
              ? "approved by WhatsApp. Reminders go out the day before."
              : account.reminder_template_status === "REJECTED"
                ? "WhatsApp turned it down. Reminders still go to customers who messaged in the last 24 hours; we'll be in touch."
                : "waiting for WhatsApp to approve it (usually a few minutes). Until then, reminders only go to customers who messaged in the last 24 hours."}
          </p>
        </section>
      ) : (
        <section className="card space-y-4">
          <div>
            <h2 className="h2">Connect your WhatsApp</h2>
            <p className="mt-1 text-sm text-muted">Takes about 3 minutes. You&apos;ll log in with Facebook and confirm your business number with a code.</p>
          </div>
          {appId && configId ? (
            <EmbeddedSignup appId={appId} configId={configId} graphVersion={graphVersion} />
          ) : (
            <Notice tone="warning">WhatsApp sign-up isn&apos;t switched on yet (NEXT_PUBLIC_META_APP_ID and NEXT_PUBLIC_META_ES_CONFIG_ID are missing).</Notice>
          )}
        </section>
      )}

      <Branding
        businessName={business.name}
        logo={logoUrl(business)}
        card={cardUrl(business).replace(/^https?:\/\/[^/]+/, "")}
        welcomeCard={business.wa_welcome_card !== false}
        assistant={assistant}
      />
      {account && business.logo_path && (
        <section className="card space-y-1 text-sm">
          <p>
            <span className="font-semibold">Profile photo: </span>
            {photo === "SET"
              ? "your logo is your WhatsApp profile photo."
              : photo
                ? `WhatsApp didn't accept it (${photo.replace(/^ERROR:\s*/, "")}). Try a different picture, or set it in WhatsApp Manager.`
                : "not set yet. Add your logo again to set it."}
          </p>
          {logoTemplates.length > 0 && (
            <p>
              <span className="font-semibold">Logo on reminders: </span>
              {logoTemplates.every(([, s]) => s === "APPROVED")
                ? "approved. Reminders and updates show your logo."
                : logoTemplates.some(([, s]) => s === "REJECTED" || s.startsWith("ERROR"))
                  ? "WhatsApp didn't approve it, so reminders go without the logo."
                  : "waiting for WhatsApp to approve it (usually a few minutes). Until then they go without the logo."}
            </p>
          )}
        </section>
      )}

      <details className="card">
        <summary className="cursor-pointer text-sm font-semibold">Connect with IDs instead (for testing with Meta&apos;s test number)</summary>
        <p className="mt-2 text-sm text-muted">
          In Meta&apos;s developer dashboard, open WhatsApp &gt; API Setup. Copy the phone number ID, the WhatsApp Business Account ID and a system user access token.
        </p>
        <ActionForm action={connectManually} submitLabel="Connect" className="mt-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">Phone number ID<input name="phone_number_id" className="input mt-1" inputMode="numeric" /></label>
            <label className="text-sm">WhatsApp Business Account ID<input name="waba_id" className="input mt-1" inputMode="numeric" /></label>
            <label className="text-sm sm:col-span-2">Access token<input name="token" type="password" className="input mt-1" autoComplete="off" /></label>
          </div>
        </ActionForm>
      </details>
    </div>
  );
}
