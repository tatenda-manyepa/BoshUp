import "server-only";

/**
 * Text messages through Twilio (the same account Supabase uses for sign-in
 * codes). Off until all three are set in Netlify: TWILIO_ACCOUNT_SID,
 * TWILIO_AUTH_TOKEN and TWILIO_MESSAGING_SERVICE_SID (the "BoshUp" service,
 * whose alpha sender shows as BoshUp).
 */
const cfg = () => ({
  sid: process.env.TWILIO_ACCOUNT_SID || "",
  token: process.env.TWILIO_AUTH_TOKEN || "",
  service: process.env.TWILIO_MESSAGING_SERVICE_SID || "",
});

export const smsConfigured = () => {
  const c = cfg();
  return Boolean(c.sid && c.token && c.service);
};

/** Send one text to an E.164 number (+44…). Returns false if texts are off or it failed. */
export async function sendSms(toE164: string, body: string): Promise<boolean> {
  const c = cfg();
  if (!c.sid || !c.token || !c.service) return false;
  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(c.sid)}/Messages.json`, {
      method: "POST",
      headers: { Authorization: `Basic ${Buffer.from(`${c.sid}:${c.token}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ To: toE164, MessagingServiceSid: c.service, Body: body.slice(0, 600) }),
    });
    if (!res.ok) console.error("SMS failed", res.status, await res.text());
    return res.ok;
  } catch (err) {
    console.error("SMS failed", err);
    return false;
  }
}
