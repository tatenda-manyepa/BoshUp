"use client";
import { useEffect, useState, useTransition } from "react";
import { removePushSubscription, savePushSubscription, sendTestAlert } from "./push-actions";

type State = "loading" | "unsupported" | "ios_install" | "blocked" | "off" | "on";

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isInstalled() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function deviceName() {
  const ua = navigator.userAgent;
  if (/iphone/i.test(ua)) return "iPhone";
  if (/ipad/i.test(ua)) return "iPad";
  if (/android/i.test(ua)) return "Android phone";
  if (/mac/i.test(ua)) return "Mac";
  if (/windows/i.test(ua)) return "Windows computer";
  return "This device";
}

/**
 * "Get alerts on this phone": turns on phone notifications from the app for
 * new booking requests, customers who need the owner, and the pre-job
 * checklist. On iPhone the app must be added to the Home Screen first.
 */
export function PushSetup({ publicKey, compact = false, checklist = false }: { publicKey: string; compact?: boolean; /** The pre-job checklist is on their plan (Pro). */ checklist?: boolean }) {
  const [state, setState] = useState<State>("loading");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        return setState(isIos() && !isInstalled() ? "ios_install" : "unsupported");
      }
      if (Notification.permission === "denied") return setState("blocked");
      const reg = await navigator.serviceWorker.register("/sw.js");
      const sub = await reg.pushManager.getSubscription();
      setState(sub ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, []);

  function turnOn() {
    setMessage(null);
    start(async () => {
      try {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          setState(permission === "denied" ? "blocked" : "off");
          return;
        }
        const reg = await navigator.serviceWorker.register("/sw.js");
        await navigator.serviceWorker.ready;
        const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) }));
        const r = await savePushSubscription({ ...sub.toJSON(), device: deviceName() });
        if (!r.ok) return setMessage(r.error);
        setState("on");
        const t = await sendTestAlert();
        setMessage(t.ok ? "Done. We've sent a test alert." : t.error);
      } catch {
        setMessage("Couldn't turn alerts on here. Try again, or use another browser.");
      }
    });
  }

  function turnOff() {
    setMessage(null);
    start(async () => {
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await removePushSubscription(sub.endpoint);
        await sub.unsubscribe();
      }
      setState("off");
    });
  }

  if (state === "loading") return null;
  // On Today, only nudge when there's something to do.
  if (compact && (state === "on" || state === "unsupported" || state === "blocked")) return null;

  return (
    <section className={`card animate-rise ${compact ? "mb-6 flex flex-wrap items-center justify-between gap-3" : "space-y-3"}`}>
      <div className="min-w-0">
        <h2 className="h2">{state === "on" ? "Alerts are on for this device" : "Get alerts on this phone"}</h2>
        <p className="mt-1 text-sm text-muted">
          {state === "ios_install" ? (
            <>
              On iPhone, first add BoshUp! to your Home Screen: tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>. Open it from there and turn alerts on. Needs iOS 16.4 or later.
            </>
          ) : state === "blocked" ? (
            "Notifications are blocked for BoshUp! in this browser. Allow them in your browser or phone settings, then come back."
          ) : state === "unsupported" ? (
            "This browser can't show alerts. Try Chrome on Android, or BoshUp! added to your iPhone Home Screen."
          ) : state === "on" ? (
            checklist ? "You'll get a notification for new booking requests, customers who need you, and your pre-job checklist." : "You'll get a notification for new booking requests and customers who need you."
          ) : (
            `${checklist ? "New booking requests, customers who need you, and your pre-job checklist" : "New booking requests and customers who need you"}, straight to your phone. Free, and no WhatsApp needed.`
          )}
        </p>
        {message && <p className="mt-2 text-sm font-medium text-ink">{message}</p>}
      </div>
      {state === "off" && (
        <button type="button" className="btn-primary shrink-0" onClick={turnOn} disabled={pending}>
          {pending ? "Turning on…" : "Turn on alerts"}
        </button>
      )}
      {state === "on" && !compact && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary px-3 py-1.5" disabled={pending} onClick={() => start(async () => { const t = await sendTestAlert(); setMessage(t.ok ? "Test alert sent." : t.error); })}>
            Send a test
          </button>
          <button type="button" className="btn-secondary px-3 py-1.5" onClick={turnOff} disabled={pending}>
            Turn off on this device
          </button>
        </div>
      )}
    </section>
  );
}
