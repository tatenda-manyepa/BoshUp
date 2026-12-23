"use server";
import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/app/app/actions";
import { requireOwner } from "@/lib/auth";
import { opsAlert } from "@/lib/ops-alert";
import { hasAnyPlan } from "@/lib/plans";
import { createAdminClient } from "@/lib/supabase/admin";
import { listVoices, retellConfigured, voiceFor } from "@/lib/voice/retell";
import type { PhoneLine } from "@/lib/voice/rules";
import { buyNumber, phoneConfigured, releaseNumber } from "@/lib/voice/twilio";

const PAGE = "/app/settings/calls";

/** Get the business its number. One each, and only while they have a plan or trial. */
export async function getNumber(): Promise<ActionResult> {
  const { business } = await requireOwner();
  if (!hasAnyPlan(business)) return { ok: false, error: "Pick a plan first." };
  if (!phoneConfigured()) return { ok: false, error: "Call answering isn't open yet." };
  const db = createAdminClient();
  const { data: had } = await db.from("phone_lines").select("number").eq("business_id", business.id).maybeSingle();
  if (had) {
    revalidatePath(PAGE);
    return { ok: true };
  }
  const voice = retellConfigured() ? voiceFor(await listVoices().catch(() => []), business.agent_avatar) : null;
  let bought: { number: string; sid: string };
  try {
    bought = await buyNumber(business.id);
  } catch (err) {
    console.error("Buying a number failed", business.id, err);
    await opsAlert("buy-number", "a business couldn't get its phone number", err);
    return { ok: false, error: "We couldn't get your number just now. Try again in a few minutes." };
  }
  const { error } = await db.from("phone_lines").insert({ business_id: business.id, number: bought.number, twilio_sid: bought.sid, voice_id: voice?.id ?? null, voice_name: voice?.name ?? null });
  if (error) {
    // Two taps at once: keep the first number and hand this one back.
    await releaseNumber(bought.sid).catch((err) => opsAlert("number-release", "a spare phone number couldn't be given up", err));
    if (error.code !== "23505") return { ok: false, error: "We couldn't save your number just now. Try again." };
  }
  revalidatePath(PAGE);
  return { ok: true };
}

export async function saveCalls(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { business } = await requireOwner();
  const wanted = String(form.get("voice_id") ?? "");
  const patch: Partial<PhoneLine> = { ai_on: form.get("ai_on") === "on" };
  if (wanted) {
    const voice = (await listVoices().catch(() => [])).find((v) => v.id === wanted);
    if (!voice) return { ok: false, error: "That voice isn't available any more. Pick another." };
    Object.assign(patch, { voice_id: voice.id, voice_name: voice.name });
  }
  const { error } = await createAdminClient().from("phone_lines").update(patch).eq("business_id", business.id);
  if (error) return { ok: false, error: "Couldn't save that just now. Try again." };
  revalidatePath(PAGE);
  return { ok: true, message: "Saved." };
}

/** Give the number up for good. The owner confirms their divert is off first, or callers would reach nobody. */
export async function giveUpNumber(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { business } = await requireOwner();
  if (form.get("divert_off") !== "on") return { ok: false, error: "Switch your divert off first, then tick the box." };
  const db = createAdminClient();
  const { data: line } = await db.from("phone_lines").select("twilio_sid").eq("business_id", business.id).maybeSingle<{ twilio_sid: string }>();
  if (!line) return { ok: true };
  try {
    await releaseNumber(line.twilio_sid);
  } catch (err) {
    console.error("Giving up a number failed", business.id, err);
    return { ok: false, error: "That didn't go through. Try again in a few minutes." };
  }
  await db.from("phone_lines").delete().eq("business_id", business.id);
  revalidatePath(PAGE);
  return { ok: true };
}
