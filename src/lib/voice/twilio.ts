import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

/** Phone numbers and incoming calls, through the same Twilio account as BoshUp!'s texts. */
const cfg = () => ({ sid: process.env.TWILIO_ACCOUNT_SID || "", token: process.env.TWILIO_AUTH_TOKEN || "" });

/** Everything needed to buy numbers and answer calls. */
export const phoneConfigured = () => Boolean(cfg().sid && cfg().token && process.env.TWILIO_VOICE_BUNDLE_SID);

async function twilio<T>(method: "GET" | "POST" | "DELETE", path: string, form?: Record<string, string>): Promise<T> {
  const c = cfg();
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(c.sid)}/${path}`, {
    method,
    headers: { Authorization: `Basic ${Buffer.from(`${c.sid}:${c.token}`).toString("base64")}`, ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
    body: form ? new URLSearchParams(form) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => ({}))) as { message?: string; code?: number } & T;
  if (!res.ok) throw new Error(`Twilio ${res.status}: ${json.message ?? "request failed"}${json.code ? ` (${json.code})` : ""}`);
  return json;
}

/** Buy a UK number that sends its calls to BoshUp!. */
export async function buyNumber(businessId: string): Promise<{ number: string; sid: string }> {
  const { available_phone_numbers: found } = await twilio<{ available_phone_numbers: { phone_number: string }[] }>("GET", "AvailablePhoneNumbers/GB/Local.json?VoiceEnabled=true&PageSize=5");
  let last: unknown = new Error("Twilio has no UK numbers free");
  for (const n of found ?? []) {
    try {
      const bought = await twilio<{ sid: string; phone_number: string }>("POST", "IncomingPhoneNumbers.json", {
        PhoneNumber: n.phone_number,
        FriendlyName: `BoshUp ${businessId}`,
        VoiceUrl: `${env.appUrl()}/api/voice/incoming`,
        VoiceMethod: "POST",
        BundleSid: process.env.TWILIO_VOICE_BUNDLE_SID || "",
        ...(process.env.TWILIO_VOICE_ADDRESS_SID ? { AddressSid: process.env.TWILIO_VOICE_ADDRESS_SID } : {}),
      });
      return { number: bought.phone_number, sid: bought.sid };
    } catch (err) {
      last = err; // someone else may have just taken it: try the next
    }
  }
  throw last;
}

export async function releaseNumber(sid: string): Promise<void> {
  try {
    await twilio("DELETE", `IncomingPhoneNumbers/${encodeURIComponent(sid)}.json`);
  } catch (err) {
    if (!String(err).includes("Twilio 404")) throw err; // already gone is fine
  }
}

/** Is this request really from Twilio? Its signature covers our address and every field sent. */
export function verifyTwilio(path: string, params: Record<string, string>, signature: string | null, token = cfg().token): boolean {
  if (!token || !signature) return false;
  const data = Object.keys(params).sort().reduce((s, k) => s + k + params[k], `${env.appUrl().replace(/\/$/, "")}${path}`);
  const want = Buffer.from(createHmac("sha1", token).update(data, "utf8").digest("base64"));
  const got = Buffer.from(signature);
  return want.length === got.length && timingSafeEqual(want, got);
}

/** Read and check one of Twilio's call webhooks. Null means it isn't genuine. */
export async function readTwilio(request: Request): Promise<Record<string, string> | null> {
  const params = Object.fromEntries(new URLSearchParams(await request.text()));
  const url = new URL(request.url);
  return verifyTwilio(`${url.pathname}${url.search}`, params, request.headers.get("x-twilio-signature")) ? params : null;
}

const xml = (s: string) => s.replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);
export const twiml = (inner: string) => new Response(`<?xml version="1.0" encoding="UTF-8"?><Response>${inner}</Response>`, { headers: { "Content-Type": "text/xml" } });

/** Say something, then hang up. */
export const sayAndHangUp = (words: string) => `<Say voice="Polly.Amy-Neural" language="en-GB">${xml(words)}</Say><Hangup/>`;

/** Join the caller to the assistant. When that ends (or fails), Twilio asks /api/voice/after what to do. */
export const dialAssistant = (retellCallId: string) =>
  `<Dial answerOnBridge="true" timeout="10" action="${xml(`${env.appUrl().replace(/\/$/, "")}/api/voice/after`)}" method="POST"><Sip>sip:${xml(retellCallId)}@sip.retellai.com;transport=tcp</Sip></Dial>`;
