import { createAdminClient } from "@/lib/supabase/admin";
import { answerCall } from "@/lib/voice/calls";
import { opsAlert } from "@/lib/ops-alert";
import { readTwilio, sayAndHangUp, twiml } from "@/lib/voice/twilio";

export const maxDuration = 30;

/** Twilio asks here what to do with each call to a BoshUp! number. */
export async function POST(request: Request) {
  const params = await readTwilio(request);
  if (!params) return new Response("Invalid signature", { status: 403 });
  try {
    return twiml(await answerCall(createAdminClient(), params));
  } catch (err) {
    console.error("Incoming call failed", params.CallSid, err);
    await opsAlert("voice-incoming", "a phone call couldn't be handled", err);
    return twiml(sayAndHangUp("Sorry, we can't take your call right now. Please try again a little later."));
  }
}
