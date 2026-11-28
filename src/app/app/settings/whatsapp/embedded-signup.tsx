"use client";
import Script from "next/script";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

declare global {
  interface Window {
    FB?: {
      init: (o: Record<string, unknown>) => void;
      login: (cb: (r: { authResponse?: { code?: string } }) => void, o: Record<string, unknown>) => void;
    };
    fbAsyncInit?: () => void;
  }
}

type Session = { phone_number_id?: string; waba_id?: string };

/**
 * Meta Embedded Signup: the owner logs in with Facebook, picks or creates their
 * WhatsApp Business account and number, and Meta hands us a one-time code.
 */
export function EmbeddedSignup({ appId, configId, graphVersion }: { appId: string; configId: string; graphVersion: string }) {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const session = useRef<Session>({});
  const coexistence = useRef(false);

  useEffect(() => {
    window.fbAsyncInit = () => {
      window.FB?.init({ appId, autoLogAppEvents: true, xfbml: false, version: graphVersion });
      setReady(true);
    };
    if (window.FB) window.fbAsyncInit();

    function onMessage(event: MessageEvent) {
      if (!event.origin.endsWith("facebook.com")) return;
      try {
        const data = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
        if (data?.type !== "WA_EMBEDDED_SIGNUP") return;
        if (String(data.event).startsWith("FINISH")) {
          session.current = { phone_number_id: data.data?.phone_number_id, waba_id: data.data?.waba_id };
        } else if (data.event === "CANCEL") {
          setBusy(false);
          setError(data.data?.current_step ? `Setup stopped at "${data.data.current_step}". You can start again.` : null);
        } else if (data.event === "ERROR") {
          setBusy(false);
          setError(data.data?.error_message ?? "Meta reported an error.");
        }
      } catch {
        // Not a message for us.
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [appId, graphVersion]);

  async function finish(code: string) {
    // Meta's session message can arrive just after the login callback.
    for (let i = 0; i < 20 && !session.current.phone_number_id; i++) await new Promise((r) => setTimeout(r, 250));
    const { phone_number_id, waba_id } = session.current;
    if (!phone_number_id || !waba_id) {
      setBusy(false);
      setError("Meta didn't send the number details. Please try again.");
      return;
    }
    const res = await fetch("/api/whatsapp/connect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, phone_number_id, waba_id, coexistence: coexistence.current }),
    });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) setError(json.error ?? "Couldn't connect.");
    else router.refresh();
  }

  function launch(useCoexistence: boolean) {
    if (!window.FB) return;
    setError(null);
    setBusy(true);
    coexistence.current = useCoexistence;
    session.current = {};
    window.FB.login(
      (response) => {
        const code = response.authResponse?.code;
        if (code) void finish(code);
        else setBusy(false);
      },
      {
        config_id: configId,
        response_type: "code",
        override_default_response_type: true,
        extras: {
          setup: {},
          sessionInfoVersion: "3",
          ...(useCoexistence ? { featureType: "whatsapp_business_app_onboarding" } : {}),
        },
      },
    );
  }

  return (
    <div className="space-y-3">
      <Script src="https://connect.facebook.net/en_US/sdk.js" strategy="afterInteractive" crossOrigin="anonymous" />
      <div className="grid gap-3 sm:grid-cols-2">
        <button className="rounded-xl border border-brand-500 bg-brand-50 p-4 text-left disabled:opacity-50" disabled={!ready || busy} onClick={() => launch(true)}>
          <span className="font-semibold">Keep my WhatsApp Business app</span>
          <span className="block text-sm text-muted">Use your current business number. You can still reply from the app on your phone.</span>
        </button>
        <button className="rounded-xl border border-line p-4 text-left disabled:opacity-50" disabled={!ready || busy} onClick={() => launch(false)}>
          <span className="font-semibold">Use a new number</span>
          <span className="block text-sm text-muted">A number not on WhatsApp yet, e.g. a new SIM or landline.</span>
        </button>
      </div>
      {busy && <p className="text-sm text-muted">Finish the steps in the Facebook window…</p>}
      {!ready && <p className="text-sm text-muted">Loading Facebook…</p>}
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
