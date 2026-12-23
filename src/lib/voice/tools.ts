import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { runTool, TOOLS, toolsFor, type ToolContext } from "@/lib/agent/tools";
import { whatsappConversation } from "@/lib/conversations";
import type { BusinessContext } from "@/lib/data";
import { env } from "@/lib/env";
import { toE164 } from "@/lib/format";
import type { CallAction } from "./rules";

/** What the assistant can do on a call: everything it does on WhatsApp that makes sense out loud. */
const ON_CALLS = ["check_availability", "book_appointment", "save_customer_details", "get_my_bookings", "move_booking", "cancel_booking", "hand_over_to_owner"];
const SLOW: Record<string, string> = {
  check_availability: "Say you're just checking the diary.",
  book_appointment: "Say you're just putting that in the diary.",
  move_booking: "Say you're just changing that now.",
};

type Schema = { type: "object"; properties?: Record<string, unknown>; required?: string[] };

/** The same tools as WhatsApp, in Retell's format, each answered by /api/voice/tools. */
export function retellTools(ctx: BusinessContext, now: Date, quotes: boolean): unknown[] {
  const url = `${env.appUrl().replace(/\/$/, "")}/api/voice/tools`;
  const names = quotes ? [...ON_CALLS, "request_quote"] : ON_CALLS;
  const list = (quotes ? toolsFor(ctx, now) : TOOLS).filter((t) => names.includes(t.name));
  return [
    { type: "end_call", name: "end_call", description: "Hang up, once you've both said goodbye, or on a sales call or recorded message." },
    ...list.map((t) => {
      const schema = t.input_schema as Schema;
      const properties: Record<string, unknown> = { ...schema.properties };
      delete properties.quote_id;
      if (t.name === "save_customer_details") properties.phone = { type: "string", description: "Only when their number is withheld: the number they gave you" };
      return {
        type: "custom",
        name: t.name,
        description: t.name === "hand_over_to_owner" ? "Take a message for the owner: emergencies, complaints, anything outside the services or rules, or when they ask for a person. You can carry on helping afterwards." : t.description,
        url,
        method: "POST",
        parameters: { type: "object", properties, ...(schema.required ? { required: schema.required } : {}) },
        speak_after_execution: true,
        speak_during_execution: t.name in SLOW,
        ...(t.name in SLOW ? { execution_message_type: "prompt", execution_message_description: SLOW[t.name] } : {}),
        timeout_ms: 20_000,
      };
    }),
  ];
}

type Json = Record<string, unknown>;

/** Links can't be read out: they go in the message after the call. */
function forSpeaking(result: Json, canText: boolean): Json {
  if (!("deposit_link" in result)) return result;
  const rest = { ...result };
  delete rest.deposit_link;
  const status = String(result.tell_customer ?? "").split(" Include this link")[0];
  return { ...rest, tell_customer: `${status} ${canText ? `The link to pay the ${result.deposit} comes in the message after this call.` : `The owner will arrange how to pay the ${result.deposit}.`}` };
}

const DID: Record<string, CallAction["kind"]> = { book_appointment: "booked", move_booking: "moved", cancel_booking: "cancelled", hand_over_to_owner: "message", request_quote: "quote" };

/** Run one tool for a live call. Returns what to tell the assistant, and what was done (if anything). */
export async function runVoiceTool(db: SupabaseClient, t: ToolContext, name: string, args: Json, canText: boolean): Promise<{ result: Json; action: CallAction | null }> {
  if (!ON_CALLS.includes(name) && name !== "request_quote") return { result: { ok: false, reason: "unknown_tool" }, action: null };
  let ctx = t;
  if (name === "save_customer_details" && typeof args.phone === "string" && !t.customer.phone && t.conversation.channel !== "test") {
    const phone = toE164(args.phone);
    if (!phone) return { result: { ok: false, reason: "invalid_phone", message: "That doesn't sound like a full UK number. Ask them to say it again." }, action: null };
    const { error } = await db.from("customers").update({ phone }).eq("id", t.customer.id);
    // Already another customer's number. Don't join them up on a caller's word: just note it for the owner.
    if (error) args = { ...args, notes: [args.notes, `Call back on ${phone}`].filter(Boolean).join(". ") };
    else t.customer.phone = phone;
  }
  if (name === "request_quote" && t.conversation.channel !== "test") {
    // Quotes carry on in the WhatsApp chat, where photos arrive and the quote is sent.
    const chat = await whatsappConversation(db, t.ctx.business.id, t.customer);
    if (!chat) return { result: { ok: false, reason: "no_whatsapp", message: "Use hand_over_to_owner instead." }, action: null };
    ctx = { ...t, conversation: chat };
  }
  const result = await runTool(ctx, name, args);
  const kind = DID[name];
  const action = result.ok && kind ? { kind, ...(typeof result.booking_id === "string" ? { booking_id: result.booking_id } : name === "cancel_booking" ? { booking_id: String(args.booking_id) } : {}) } : null;
  return { result: forSpeaking(result, canText), action };
}
