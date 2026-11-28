import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireBusiness } from "@/lib/auth";
import { env } from "@/lib/env";
import { saveConnection } from "@/lib/whatsapp/connection";
import { exchangeCodeForToken, getNumberInfo, GraphError, registerNumber, subscribeApp } from "@/lib/whatsapp/api";

const Body = z.object({
  code: z.string().min(1),
  phone_number_id: z.string().regex(/^\d+$/),
  waba_id: z.string().regex(/^\d+$/),
  coexistence: z.boolean().default(false),
});

/** Finishes Meta Embedded Signup: swaps the code for a token and links the number to this business. */
export async function POST(request: NextRequest) {
  const { business } = await requireBusiness();
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Missing signup details from Meta." }, { status: 400 });
  const { code, phone_number_id, waba_id, coexistence } = parsed.data;

  try {
    const token = await exchangeCodeForToken(code);
    await subscribeApp(waba_id, token);
    // Numbers that stay in the WhatsApp Business app (coexistence) are already registered.
    if (!coexistence) {
      const pin = env.registerPin();
      if (!pin) throw new Error("WHATSAPP_REGISTER_PIN is not set.");
      await registerNumber(phone_number_id, token, pin).catch((err) => {
        // Already-registered numbers return an error we can ignore.
        if (!(err instanceof GraphError) || !/already|registered/i.test(err.message)) throw err;
      });
    }
    const info = await getNumberInfo(phone_number_id, token);
    await saveConnection(business.id, { waba_id, phone_number_id, token, coexistence, ...info });
    return NextResponse.json({ ok: true, display_phone: info.display_phone_number ?? null });
  } catch (err) {
    console.error("WhatsApp connect failed", err);
    const message = err instanceof Error ? err.message : "Connection failed";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
