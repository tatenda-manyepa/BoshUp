import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { factCheck } from "@/lib/agent/fact-check";
import { buildTurnContext } from "@/lib/agent/prompt";
import type { ToolContext } from "@/lib/agent/tools";
import { slotLabel } from "@/lib/availability";
import { pageUrl } from "@/lib/business-page";
import { deliver, inServiceWindow, recordOutbound, whatsappConversation } from "@/lib/conversations";
import { loadBusinessContext } from "@/lib/data";
import { env } from "@/lib/env";
import { opsAlert } from "@/lib/ops-alert";
import { alertOwner } from "@/lib/owner-alert";
import { access, whatsappSwitchedOff } from "@/lib/plans";
import { quoteNotes } from "@/lib/quotes/chat";
import { quotesOn } from "@/lib/quotes/rules";
import { sendSms, smsConfigured } from "@/lib/sms";
import type { Business, Conversation, Customer } from "@/lib/types";
import { businessWhatsApp, sendJobTemplate, type JobTemplate } from "@/lib/whatsapp/handoff-template";
import { ensureAgent, getCall, listVoices, registerCall, retellConfigured, voiceFor, type RetellCall } from "./retell";
import { buildVoicePrompt, greeting } from "./prompt";
import { callerNumber, handling, isUkMobile, KEEP_NUMBER_DAYS, MAX_TEXT_BACKS_A_DAY, minutesAlert, minutesLeft, monthStart, nextReset, ownerOf, savedAs, secondsUsed, TEXT_BACK_QUIET_MS, tryNumber, ukDisplay, type CallAction, type PhoneLine, type VoiceCall } from "./rules";
import { retellTools, runVoiceTool } from "./tools";
import { dialAssistant, releaseNumber, sayAndHangUp } from "./twilio";

const DAY = 86_400_000;

export async function lineUsage(db: SupabaseClient, business: Business, now = new Date()): Promise<number> {
  const { data, error } = await db.from("voice_calls").select("mode, plan, seconds").eq("business_id", business.id).eq("mode", "ai").gte("started_at", monthStart(now, business.timezone).toISOString()).limit(5000);
  if (error) throw new Error(`Counting call minutes failed: ${(error as { message: string }).message}`);
  return secondsUsed((data ?? []) as Pick<VoiceCall, "mode" | "plan" | "seconds">[], business.plan);
}

// ---- A call arrives ------------------------------------------------------------

/** Twilio has a call for one of our numbers. Returns what it should do, as TwiML. */
export async function answerCall(db: SupabaseClient, p: Record<string, string>, now = new Date()): Promise<string> {
  const trying = Boolean(p.To) && p.To === tryNumber();
  const line = trying ? await tryLine(db, callerNumber(p.From)) : (await db.from("phone_lines").select("*").eq("number", p.To ?? "").maybeSingle<PhoneLine>()).data;
  if (!line) {
    return sayAndHangUp(trying ? "Hi, this is BoshUp. To hear your own assistant, please ring from the mobile number saved in your BoshUp settings, with your number showing. Goodbye." : "Sorry, this number isn't in use.");
  }
  // Twilio can ask twice about the same call.
  const { data: seen } = await db.from("voice_calls").select("*").eq("twilio_call_sid", p.CallSid).maybeSingle<VoiceCall>();
  if (seen) return seen.retell_call_id && seen.mode === "ai" ? dialAssistant(seen.retell_call_id) : sayAndHangUp("Thanks for calling. Goodbye.");

  const ctx = await loadBusinessContext(db, line.business_id);
  const b = ctx.business;
  const used = await lineUsage(db, b, now);
  const how = handling(b, line, used, now);
  if (how === "off") return sayAndHangUp(`Sorry, ${b.name} can't take your call right now. Please try again later.`);
  if (!trying && !line.first_call_at) await db.from("phone_lines").update({ first_call_at: now.toISOString() }).eq("business_id", b.id);

  const caller = callerNumber(p.From);
  const isTest = Boolean(caller && b.owner_mobile && caller.replace(/\D/g, "") === b.owner_mobile.replace(/\D/g, "").replace(/^0/, "44"));
  const row = { business_id: b.id, twilio_call_sid: p.CallSid, caller, is_test: isTest, plan: b.plan, started_at: now.toISOString() };

  if (how === "ai" && retellConfigured()) {
    try {
      const { conversation, customer } = await openConversation(db, b, caller, isTest, p.CallSid, now);
      const wa = await businessWhatsApp(db, b.id);
      const mobile = isUkMobile(caller) && !isTest && !customer.opted_out_at;
      const canText = mobile && (smsConfigured() || wa?.account.template_statuses?.job_update === "APPROVED");
      const quotes = quotesOn(b, now) && Boolean(isTest || (mobile && wa));
      const turn = [buildTurnContext(now, b.timezone, customer), ...(await quoteNotes(db, b, customer.id, now)).map((n) => n.replace(/https?:\/\/\S+/g, "the link they were sent"))];
      const voice = line.voice_id ?? voiceFor(await listVoices(), b.agent_avatar)?.id;
      if (!voice) throw new Error("No British voice available at Retell");
      const callId = await registerCall({
        agentId: await ensureAgent(db, voice),
        voiceId: voice,
        prompt: buildVoicePrompt(ctx, turn, { canText, quotes, numberKnown: Boolean(caller) }),
        greeting: greeting(ctx),
        tools: retellTools(ctx, now, quotes),
        keywords: [b.name, b.owner_name, b.agent_name, ...ctx.services.map((s) => s.name)].filter((w): w is string => Boolean(w)).slice(0, 40),
        timezone: b.timezone,
        from: caller,
        to: p.To,
      });
      const { error } = await db.from("voice_calls").insert({ ...row, mode: "ai", retell_call_id: callId, conversation_id: conversation.id, customer_id: customer.id });
      if (error) throw new Error(`Saving the call failed: ${(error as { message: string }).message}`);
      return dialAssistant(callId);
    } catch (err) {
      // The caller still gets a message back rather than silence.
      console.error("Assistant couldn't take the call", p.CallSid, err);
      await opsAlert("voice", "the assistant couldn't take a phone call (the caller was messaged instead)", err);
    }
  }
  const { error } = await db.from("voice_calls").insert({ ...row, mode: "text_back", status: "done", ended_at: now.toISOString() });
  if (error) console.error("Missed call not saved", p.CallSid, error);
  return textBack(db, b, p.CallSid, caller, isTest, now);
}

type AnsweringLine = Pick<PhoneLine, "business_id" | "ai_on" | "voice_id" | "first_call_at">;

/**
 * Someone rang the shared try-it number. The mobile they ring from says whose
 * assistant to put on, so owners can hear it before they have a number.
 */
async function tryLine(db: SupabaseClient, caller: string | null): Promise<AnsweringLine | null> {
  if (!isUkMobile(caller)) return null;
  const { data, error } = await db.from("businesses").select("id, created_at, owner_mobile_verified_at").in("owner_mobile", savedAs(caller)).limit(20);
  if (error) throw new Error(`Finding who rang failed: ${(error as { message: string }).message}`);
  const owner = ownerOf((data ?? []) as Pick<Business, "id" | "created_at" | "owner_mobile_verified_at">[]);
  if (!owner) return null;
  const { data: own } = await db.from("phone_lines").select("business_id, ai_on, voice_id, first_call_at").eq("business_id", owner.id).maybeSingle<AnsweringLine>();
  return own ?? { business_id: owner.id, ai_on: true, voice_id: null, first_call_at: null };
}

/** The joined call ended, or never connected. If the assistant didn't pick up, message the caller instead. */
export async function afterDial(db: SupabaseClient, p: Record<string, string>, now = new Date()): Promise<string> {
  if (p.DialCallStatus === "completed" || p.DialCallStatus === "answered") return "<Hangup/>";
  const { data: call } = await db
    .from("voice_calls")
    .update({ mode: "text_back", status: "done", ended_at: now.toISOString() })
    .eq("twilio_call_sid", p.CallSid)
    .eq("status", "live")
    .select("*")
    .maybeSingle<VoiceCall>();
  if (!call) return "<Hangup/>";
  await opsAlert("voice-connect", "a phone call didn't reach the assistant (the caller was messaged instead)", new Error(`Dial status ${p.DialCallStatus}`));
  const { data: business } = await db.from("businesses").select("*").eq("id", call.business_id).maybeSingle<Business>();
  if (!business) return "<Hangup/>";
  return textBack(db, business, call.twilio_call_sid, call.caller, call.is_test, now);
}

/** The customer and this caller's phone conversation, made if they're new. The owner trying it out stays out of the Inbox. */
async function openConversation(db: SupabaseClient, b: Business, caller: string | null, isTest: boolean, callSid: string, now: Date): Promise<{ conversation: Conversation; customer: Customer }> {
  const phone = isTest ? null : caller;
  const channel = isTest ? "test" : "voice";
  const externalId = isTest ? "call-owner" : (caller ?? `withheld-${callSid}`);
  const { data: had } = await db.from("conversations").select("*").eq("business_id", b.id).eq("channel", channel).eq("external_id", externalId).maybeSingle<Conversation>();
  let customer: Customer | null = null;
  if (phone) customer = (await db.from("customers").select("*").eq("business_id", b.id).eq("phone", phone).maybeSingle<Customer>()).data;
  if (!customer && had?.customer_id) customer = (await db.from("customers").select("*").eq("id", had.customer_id).maybeSingle<Customer>()).data;
  if (!customer) {
    const { data, error } = await db.from("customers").insert({ business_id: b.id, phone }).select("*").single<Customer>();
    customer = data;
    if (error?.code === "23505" && phone) customer = (await db.from("customers").select("*").eq("business_id", b.id).eq("phone", phone).maybeSingle<Customer>()).data;
    if (!customer) throw new Error(`Saving the caller failed: ${error?.message}`);
  }
  const { data: conversation, error } = await db
    .from("conversations")
    .upsert({ business_id: b.id, channel, external_id: externalId, customer_id: customer.id, last_message_at: now.toISOString(), last_inbound_at: now.toISOString() }, { onConflict: "business_id,channel,external_id" })
    .select("*")
    .single<Conversation>();
  if (error || !conversation) throw new Error(`Saving the call's conversation failed: ${error?.message}`);
  return { conversation, customer };
}

// ---- During the call -----------------------------------------------------------

/** The assistant wants to check the diary, book, and so on. Only while the call is live. */
export async function callTool(db: SupabaseClient, retellCallId: string, name: string, args: Record<string, unknown>, now = new Date()): Promise<Record<string, unknown>> {
  const { data: call } = await db.from("voice_calls").select("*").eq("retell_call_id", retellCallId).eq("status", "live").maybeSingle<VoiceCall>();
  if (!call?.conversation_id || !call.customer_id) return { ok: false, reason: "call_over" };
  const [ctx, { data: conversation }, { data: customer }] = await Promise.all([
    loadBusinessContext(db, call.business_id),
    db.from("conversations").select("*").eq("id", call.conversation_id).maybeSingle<Conversation>(),
    db.from("customers").select("*").eq("id", call.customer_id).maybeSingle<Customer>(),
  ]);
  if (!conversation || !customer) return { ok: false, reason: "call_over" };
  const t: ToolContext = { db, ctx, conversation, customer, now, actions: [] };
  const canText = !call.is_test && isUkMobile(customer.phone) && !customer.opted_out_at;
  const { result, action } = await runVoiceTool(db, t, name, args, canText);
  if (action) {
    const { data: latest } = await db.from("voice_calls").select("actions").eq("id", call.id).maybeSingle<{ actions: CallAction[] }>();
    await db.from("voice_calls").update({ actions: [...(latest?.actions ?? []), action] }).eq("id", call.id);
  }
  return result;
}

// ---- After the call ------------------------------------------------------------

/** Retell says a call has ended, or its summary is ready. Safe to receive more than once. */
export async function callEvent(db: SupabaseClient, event: string, c: RetellCall, now = new Date()): Promise<void> {
  const { data: call } = await db.from("voice_calls").select("*").eq("retell_call_id", c.call_id).maybeSingle<VoiceCall>();
  if (!call) return;
  const summary = c.call_analysis?.call_summary?.trim().slice(0, 1000);
  if (event === "call_analyzed" && summary) await db.from("voice_calls").update({ summary }).eq("id", call.id);
  if (call.status !== "live") return;
  await finishCall(db, call, c, now);
}

async function finishCall(db: SupabaseClient, call: VoiceCall, c: RetellCall, now: Date): Promise<void> {
  const ctx = await loadBusinessContext(db, call.business_id);
  const b = ctx.business;
  // The words first: they can be saved twice without harm.
  const lines = (c.transcript_object ?? []).filter((l) => l.content?.trim() && (l.role === "agent" || l.role === "user"));
  const start = Date.parse(call.started_at);
  if (call.conversation_id) {
    for (const [i, l] of lines.entries()) {
      const { error } = await db.from("messages").insert({
        business_id: b.id,
        conversation_id: call.conversation_id,
        direction: l.role === "user" ? "in" : "out",
        author: l.role === "user" ? "customer" : "agent",
        body: l.content.trim().slice(0, 4000),
        wa_message_id: `call:${c.call_id}:${i}`,
        meta: { kind: "call", call_id: call.id },
        created_at: new Date(start + i * 1000).toISOString(),
      });
      if (error && error.code !== "23505") throw new Error(`Saving the call's words failed: ${error.message}`);
    }
    await db.from("conversations").update({ last_message_at: now.toISOString() }).eq("id", call.conversation_id);
  }

  // Nothing can stop a wrong word mid-call, so check afterwards and tell KAI-TEQ.
  const said = lines.filter((l) => l.role === "agent").map((l) => l.content).join("\n");
  const heard = lines.filter((l) => l.role === "user").map((l) => l.content);
  const results = (c.transcript_with_tool_calls ?? []).filter((l) => l.role === "tool_call_result").map((l) => l.content ?? "");
  const facts = [buildVoicePrompt(ctx, [], { canText: true, quotes: true, numberKnown: true }), ...heard, ...results];
  const problems = said ? factCheck(said, facts, now) : [];
  const check_note = problems.length ? problems.join("; ").slice(0, 500) : null;

  const seconds = Math.max(0, Math.round((c.duration_ms ?? 0) / 1000));
  // Whoever changes it from live to done sends the message: once, however often we're told.
  const { data: mine } = await db.from("voice_calls").update({ status: "done", seconds, check_note, ended_at: now.toISOString() }).eq("id", call.id).eq("status", "live").select("*").maybeSingle<VoiceCall>();
  if (!mine) return;
  if (check_note) {
    const { error } = await db.from("ai_flags").insert({ business_id: b.id, conversation_id: call.conversation_id, source: "fact_check", message_body: said.slice(0, 2000), note: `Phone call: ${check_note}`.slice(0, 1000) });
    if (error) console.warn("Call check not recorded", (error as { message: string }).message);
  }
  await warnAboutMinutes(db, b, now).catch((err) => console.error("Minutes warning failed", b.id, err));
  if (!mine.is_test) await followUp(db, b, mine, now);
}

/** Message the caller about what was agreed, or say sorry if they were cut off, and tell the owner when nothing came of it. */
async function followUp(db: SupabaseClient, b: Business, call: VoiceCall, now: Date): Promise<void> {
  const { data: customer } = call.customer_id ? await db.from("customers").select("*").eq("id", call.customer_id).maybeSingle<Customer>() : { data: null };
  if (!customer) return;
  const owner = b.owner_name || "the owner";
  const actions = call.actions ?? [];
  let how: VoiceCall["followup"] = "none";
  const last = new Map<string, CallAction["kind"]>();
  for (const a of actions) if (a.booking_id) last.set(a.booking_id, a.kind);
  for (const [id, kind] of last) {
    const { data: bk } = await db.from("bookings").select("id, starts_at, status, service_id, deposit_status, deposit_pence, deposit_url").eq("id", id).eq("business_id", b.id).maybeSingle<{ id: string; starts_at: string; status: string; service_id: string | null; deposit_status: string; deposit_pence: number | null; deposit_url: string | null }>();
    if (!bk) continue;
    const { data: service } = bk.service_id ? await db.from("services").select("name").eq("id", bk.service_id).maybeSingle<{ name: string }>() : { data: null };
    const when = slotLabel(Date.parse(bk.starts_at), b.timezone);
    const what = service?.name.toLowerCase() ?? "booking";
    const waiting = bk.status === "pending" ? ` ${owner} will confirm it shortly.` : "";
    const pay = kind !== "cancelled" && bk.deposit_status === "requested" && bk.deposit_url ? ` Pay £${((bk.deposit_pence ?? 0) / 100).toFixed(2).replace(/\.00$/, "")} here to secure it: ${env.appUrl().replace(/\/$/, "")}/deposit/${bk.id}` : "";
    const update = kind === "cancelled" ? `it's cancelled, as you asked on the phone.` : `it's ${bk.status === "pending" ? "requested" : kind === "moved" ? "moved to" : "booked"}${bk.status === "pending" ? " for" : kind === "moved" ? "" : " for"} ${when}.${waiting}${pay}`;
    how = await reachCaller(db, b, customer, "job_update", [firstName(customer), what, b.name, update], `Hi ${firstName(customer)}, an update about your ${what} with ${b.name}: ${update}`, call, now);
  }
  if (!last.size) {
    const quote = actions.some((a) => a.kind === "quote");
    const passed = quote || actions.some((a) => a.kind === "message");
    if (passed) {
      const said = quote ? `${owner} is checking your quote and it'll come to you here.` : `${owner} has your message and will be in touch.`;
      how = await reachCaller(db, b, customer, "call_followup", [firstName(customer), b.name, said, quote ? "add photos or anything else that helps" : "add anything else"], `Hi ${firstName(customer)}, thank you for calling ${b.name}. ${said}`, call, now);
    } else if (!(await messagedLately(db, call, now))) {
      how = await reachCaller(db, b, customer, "call_followup", [firstName(customer), b.name, "We can still help if you were cut off or have more to ask.", "book or ask a question"], `Hi ${firstName(customer)}, thank you for calling ${b.name}. We can still help if you were cut off or have more to ask.`, call, now);
      // A few seconds is usually a wrong number or a sales call.
      if (call.seconds >= 20) {
        await alertOwner(db, b, { title: `${customer.name || (call.caller ? ukDisplay(call.caller) : "Someone")} rang, but didn't book`, body: how === "none" ? "Have a look at what they said, and ring them back if it's worth it." : `${b.agent_name || "Jo"} has sent them a message. Tap to see what they said.`, url: `/app/inbox/${call.conversation_id}`, tag: `call-${call.id}` }).catch(() => undefined);
      }
    }
  }
  await db.from("voice_calls").update({ followup: how }).eq("id", call.id);
}

const firstName = (c: Pick<Customer, "name">) => c.name?.trim().split(/\s+/)[0] || "there";

/** This caller already had a message about a call in the last half hour. */
async function messagedLately(db: SupabaseClient, call: Pick<VoiceCall, "twilio_call_sid" | "business_id" | "caller">, now: Date): Promise<boolean> {
  if (!call.caller) return false;
  const { data } = await db.from("voice_calls").select("twilio_call_sid").eq("business_id", call.business_id).eq("caller", call.caller).in("followup", ["whatsapp", "sms"]).gte("started_at", new Date(now.getTime() - TEXT_BACK_QUIET_MS).toISOString()).limit(5);
  return (data ?? []).some((c) => c.twilio_call_sid !== call.twilio_call_sid);
}

/**
 * Message someone who rang: on WhatsApp if it's connected, otherwise (or if
 * WhatsApp can't reach them) by text. Returns how it went.
 */
async function reachCaller(db: SupabaseClient, b: Business, customer: Customer, template: JobTemplate, params: [string, string, string, string], text: string, call: Pick<VoiceCall, "id" | "conversation_id">, now: Date): Promise<"whatsapp" | "sms" | "none"> {
  if (!customer.phone || customer.opted_out_at || whatsappSwitchedOff(b)) return "none";
  const wa = await businessWhatsApp(db, b.id);
  const sms = isUkMobile(customer.phone) && smsConfigured() ? `${text}${await replyLine(db, b, Boolean(wa))}` : null;
  if (wa) {
    const chat = await whatsappConversation(db, b.id, customer);
    if (chat && inServiceWindow(chat, now) && (await deliver(db, chat, "agent", text)).ok) return "whatsapp";
    const id = await sendJobTemplate(db, b.id, customer.phone, template, params);
    if (id) {
      // If WhatsApp turns out not to reach them, the text goes instead (see recordFailedDelivery).
      if (chat) await recordOutbound(db, chat, "agent", `${text} Reply here if you have any questions.`, { waMessageId: id === "sent" ? null : id, meta: { kind: "call_followup", call_id: call.id, ...(sms ? { sms_instead: { to: customer.phone, text: sms } } : {}) } });
      return "whatsapp";
    }
  }
  if (!sms || !(await sendSms(customer.phone, sms))) return "none";
  if (call.conversation_id) await recordOutbound(db, { id: call.conversation_id, business_id: b.id }, "agent", sms, { meta: { kind: "sms", call_id: call.id } });
  return "sms";
}

/** Texts come from "BoshUp" and can't be answered, so say where to go. */
async function replyLine(db: SupabaseClient, b: Business, connected: boolean): Promise<string> {
  if (connected) {
    const { data } = await db.from("whatsapp_accounts").select("display_phone").eq("business_id", b.id).maybeSingle<{ display_phone: string | null }>();
    const digits = data?.display_phone?.replace(/\D/g, "");
    if (digits) return ` Message us on WhatsApp: https://wa.me/${digits}`;
  }
  return b.slug && b.page_enabled !== false ? ` More here: ${pageUrl(env.appUrl(), b.slug)}` : "";
}

/** Nobody could take the call: say so, and message the caller so they can book. */
async function textBack(db: SupabaseClient, b: Business, callSid: string, caller: string | null, isTest: boolean, now: Date): Promise<string> {
  const sorry = `Hi, you've reached ${b.name}. We can't get to the phone right now.`;
  const set = (followup: string) => db.from("voice_calls").update({ followup }).eq("twilio_call_sid", callSid);
  if (isTest) {
    await set("none");
    return sayAndHangUp(`${sorry} This is where your customers hear that a message is on its way. You won't get one, because you're ringing from your own number.`);
  }
  if (await messagedLately(db, { twilio_call_sid: callSid, business_id: b.id, caller }, now)) return sayAndHangUp(`${sorry} We've already sent you a message, so please reply to that. Thanks for calling.`);
  let how: "whatsapp" | "sms" | "none" = "none";
  try {
    const { data: today } = await db.from("voice_calls").select("id").eq("business_id", b.id).in("followup", ["whatsapp", "sms"]).gte("started_at", new Date(now.getTime() - DAY).toISOString()).limit(MAX_TEXT_BACKS_A_DAY);
    if (caller && (today?.length ?? 0) < MAX_TEXT_BACKS_A_DAY) {
      const { conversation, customer } = await openConversation(db, b, caller, false, callSid, now);
      const { data: call } = await db.from("voice_calls").update({ conversation_id: conversation.id, customer_id: customer.id }).eq("twilio_call_sid", callSid).select("*").maybeSingle<VoiceCall>();
      await recordOutbound(db, conversation, "system", "Missed call");
      const said = "Sorry we missed you.";
      how = await reachCaller(db, b, customer, "call_followup", [firstName(customer), b.name, said, "book or ask a question"], `Hi ${firstName(customer)}, thank you for calling ${b.name}. ${said} Tell us what you need and we'll help.`, call ?? { id: callSid, conversation_id: conversation.id }, now);
    }
  } catch (err) {
    console.error("Missed call message failed", callSid, err);
    await opsAlert("text-back", "a missed caller couldn't be messaged", err);
  }
  await set(how);
  if (how !== "none") return sayAndHangUp(`${sorry} We're sending you a message now, so you can tell us what you need. Thanks for calling.`);
  await alertOwner(db, b, { title: "You missed a call", body: `${caller ? ukDisplay(caller) : "A withheld number"} rang and couldn't be messaged.${caller ? " Ring them back when you can." : ""}`, url: "/app/settings/calls", tag: `missed-${callSid}` }).catch(() => undefined);
  return sayAndHangUp(`${sorry} Please try again a little later. Thanks for calling.`);
}

async function warnAboutMinutes(db: SupabaseClient, b: Business, now: Date) {
  const { data: line } = await db.from("phone_lines").select("minutes_alert").eq("business_id", b.id).maybeSingle<{ minutes_alert: string | null }>();
  if (!line) return;
  const used = await lineUsage(db, b, now);
  const due = minutesAlert(b.plan, used, now, b.timezone, line.minutes_alert);
  if (!due) return;
  await db.from("phone_lines").update({ minutes_alert: due.key }).eq("business_id", b.id);
  const an = b.agent_name || "Jo";
  const more = b.plan === "pro" ? " Growth has 500 minutes a month." : "";
  await alertOwner(db, b, {
    title: due.out ? "Your call minutes are used up" : "Most of your call minutes are used",
    body: due.out
      ? `Callers now get a message back instead of talking to ${an}. There's nothing extra to pay.${b.plan === "trial" ? "" : ` Your minutes start again on ${nextReset(now, b.timezone)}.`}${more}`
      : `${minutesLeft(b.plan, used)} minutes left. When they run out, callers get a message back instead. There's nothing extra to pay.${more}`,
    url: "/app/settings/calls",
    tag: "call-minutes",
  });
}

// ---- The 15-minute job ---------------------------------------------------------

/**
 * Calls whose ending we never heard about are finished from Retell's own
 * record, and numbers are given up a month after a plan ends.
 */
export async function keepCallsTidy(db: SupabaseClient, now = new Date()): Promise<{ finished: number; warned: number; released: number }> {
  const run = { finished: 0, warned: 0, released: 0 };
  const { data: stuck } = await db.from("voice_calls").select("*").eq("status", "live").lt("started_at", new Date(now.getTime() - 15 * 60_000).toISOString()).order("started_at").limit(5).returns<VoiceCall[]>();
  for (const call of stuck ?? []) {
    try {
      const c: RetellCall = call.retell_call_id ? await getCall(call.retell_call_id) : { call_id: "" };
      await finishCall(db, call, c, now);
      run.finished++;
    } catch (err) {
      console.error("Finishing a call failed", call.id, err);
      // Give up after a day, so it isn't tried for ever.
      if (now.getTime() - Date.parse(call.started_at) > DAY) await db.from("voice_calls").update({ status: "done", ended_at: now.toISOString() }).eq("id", call.id);
    }
  }
  const { data: lines } = await db.from("phone_lines").select("*").order("created_at").limit(1000).returns<PhoneLine[]>();
  if (!lines?.length) return run;
  const { data: owners } = await db.from("businesses").select("*").in("id", lines.map((l) => l.business_id)).returns<Business[]>();
  for (const line of lines) {
    const b = owners?.find((o) => o.id === line.business_id);
    if (!b) continue;
    const ended = access(b, now).state === "ended";
    if (!ended) {
      if (line.ending_at) await db.from("phone_lines").update({ ending_at: null }).eq("business_id", b.id);
    } else if (!line.ending_at) {
      await db.from("phone_lines").update({ ending_at: now.toISOString() }).eq("business_id", b.id);
      await alertOwner(db, b, { title: "Switch off your call divert", body: `BoshUp! isn't answering your missed calls now your plan has ended. Dial ##004# to send them back to your voicemail. We'll keep your number for ${KEEP_NUMBER_DAYS} days in case you come back.`, url: "/app", tag: "call-divert" }).catch(() => undefined);
      run.warned++;
    } else if (now.getTime() - Date.parse(line.ending_at) > KEEP_NUMBER_DAYS * DAY) {
      try {
        await releaseNumber(line.twilio_sid);
        await db.from("phone_lines").delete().eq("business_id", b.id);
        run.released++;
      } catch (err) {
        console.error("Giving up a number failed", b.id, err);
        await opsAlert("number-release", "a phone number couldn't be given up", err);
      }
    }
  }
  return run;
}
