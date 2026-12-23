import { createAdminClient } from "@/lib/supabase/admin";
import { afterDial } from "@/lib/voice/calls";
import { readTwilio, twiml } from "@/lib/voice/twilio";

export const maxDuration = 30;

/** The call to the assistant ended, or never connected. */
export async function POST(request: Request) {
  const params = await readTwilio(request);
  if (!params) return new Response("Invalid signature", { status: 403 });
  try {
    return twiml(await afterDial(createAdminClient(), params));
  } catch (err) {
    console.error("After-call step failed", params.CallSid, err);
    return twiml("<Hangup/>");
  }
}
