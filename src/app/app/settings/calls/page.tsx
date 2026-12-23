import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Notice } from "@/components/ui";
import { requireOwner } from "@/lib/auth";
import { fmtDayTime } from "@/lib/format";
import { hasPro } from "@/lib/plans";
import { smsConfigured } from "@/lib/sms";
import { lineUsage } from "@/lib/voice/calls";
import { listVoices, retellConfigured } from "@/lib/voice/retell";
import { CALL_MINUTES, divertCodes, handling, minutesLeft, nextReset, tryNumber, ukDisplay, type PhoneLine, type VoiceCall } from "@/lib/voice/rules";
import { phoneConfigured } from "@/lib/voice/twilio";
import { giveUpNumber, saveCalls } from "./actions";
import { DialCode, GetNumber, VoicePicker } from "./parts";

export const metadata: Metadata = { title: "Calls" };

type CallRow = Pick<VoiceCall, "id" | "caller" | "mode" | "status" | "is_test" | "seconds" | "actions" | "summary" | "followup" | "conversation_id" | "started_at"> & { customers: { name: string | null } | null };

const length = (s: number) => (s < 60 ? `${s} sec` : `${Math.round(s / 60)} min`);
const DID = { booked: "Booked a job", moved: "Moved a booking", cancelled: "Cancelled a booking", quote: "Asked for a quote", message: "Left you a message" } as const;

function outcome(c: CallRow): string {
  if (c.status === "live") return "On the phone now";
  const did = [...new Set((c.actions ?? []).map((a) => DID[a.kind]))];
  if (did.length) return did.join(", ");
  if (c.mode === "text_back" && c.is_test) return "Heard the missed-call message";
  if (c.mode === "text_back") return c.followup === "whatsapp" ? "Messaged on WhatsApp" : c.followup === "sms" ? "Sent a text" : "Missed, not messaged";
  return "Didn't book";
}

function RecentCalls({ calls, timezone, className }: { calls: CallRow[]; timezone: string; className: string }) {
  return (
    <section className={`card ${className}`}>
      <h2 className="h2">Recent calls</h2>
      {calls.length ? (
        <ul className="mt-3 divide-y divide-line">
          {calls.map((c) => (
            <li key={c.id} className="flex items-start justify-between gap-4 py-3 text-sm">
              <span className="min-w-0 flex-1">
                {c.conversation_id && !c.is_test ? (
                  <Link className="link font-semibold" href={`/app/inbox/${c.conversation_id}`}>{c.customers?.name || (c.caller ? ukDisplay(c.caller) : "Withheld number")}</Link>
                ) : (
                  <span className="font-semibold">{c.is_test ? "You, testing" : c.caller ? ukDisplay(c.caller) : "Withheld number"}</span>
                )}
                <span className="block">{outcome(c)}</span>
                {c.summary && <span className="mt-0.5 block text-muted">{c.summary}</span>}
              </span>
              <span className="shrink-0 text-right text-xs text-muted">{fmtDayTime(c.started_at, timezone)}{c.mode === "ai" && c.status === "done" ? <><br />{length(c.seconds)}</> : null}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-muted">Calls show here once your divert is on.</p>
      )}
    </section>
  );
}

export default async function CallsPage() {
  const { supabase, business } = await requireOwner();
  const [{ data: line }, { data: calls }, { data: wa }] = await Promise.all([
    supabase.from("phone_lines").select("*").eq("business_id", business.id).maybeSingle<PhoneLine>(),
    supabase.from("voice_calls").select("id, caller, mode, status, is_test, seconds, actions, summary, followup, conversation_id, started_at, customers(name)").eq("business_id", business.id).order("started_at", { ascending: false }).limit(20).returns<CallRow[]>(),
    supabase.from("whatsapp_accounts").select("status").eq("business_id", business.id).maybeSingle<{ status: string }>(),
  ]);
  const an = business.agent_name || "Jo";
  const pro = hasPro(business);

  if (!line) {
    const number = tryNumber();
    const canTry = Boolean(number) && (!pro || retellConfigured());
    const left = canTry && pro ? minutesLeft(business.plan, await lineUsage(supabase, business)) : 0;
    return (
      <>
      {number && canTry && (
        <section className="card mb-6">
          <h2 className="h2">{pro ? `Hear ${an} answer your phone` : "Hear what your callers hear"}</h2>
          {business.owner_mobile ? (
            <>
              <p className="mt-1 text-sm text-muted">
                {pro ? `Ring this number and pretend to be a customer. ${an} answers as ${business.name}, with your services and your diary.` : "Ring this number to hear the message people get when you can't pick up."}
              </p>
              <a href={`tel:${number}`} className="btn-primary mt-4 inline-flex">Ring {ukDisplay(number)}</a>
              <p className="hint mt-3">Ring from your mobile ending {business.owner_mobile.slice(-3)}, with your number showing. That&apos;s how we know it&apos;s you. <Link className="link" href="/app/settings">Change your mobile</Link></p>
              {pro && <p className="hint">Anything you book is marked Test. It uses your call minutes: {left} left{business.plan === "trial" ? " in your free trial" : " this month"}.</p>}
            </>
          ) : (
            <p className="mt-1 text-sm text-muted">Add your mobile first, so we know it&apos;s you when you ring. <Link className="link" href="/app/settings">Add your mobile</Link></p>
          )}
        </section>
      )}
      <section className="card">
        <h2 className="h2">Never lose a missed call</h2>
        <p className="mt-1 text-sm text-muted">
          {pro
            ? `You keep your own number. When you can't pick up, ${an} answers, checks your diary and books the job.`
            : "You keep your own number. When you can't pick up, the caller gets a message straight away so they can still book."}
        </p>
        <ul className="mt-4 list-disc space-y-1 pl-5 text-sm">
          <li>Your phone still rings first. Only the calls you miss are passed on.</li>
          {pro && <li>{CALL_MINUTES[business.plan]} minutes of calls {business.plan === "trial" ? "in your free trial" : "a month"}, with nothing extra to pay.</li>}
          {pro && <li>When the minutes run out, callers get a message back instead.</li>}
        </ul>
        {!pro && <p className="mt-4 text-sm text-muted">Want {an} to answer and book for you? <Link className="link" href="/app/settings/billing">See Pro</Link></p>}
        {phoneConfigured() ? <GetNumber /> : <div className="mt-4"><Notice>{canTry ? "Sending your missed calls here opens soon." : "Call answering opens soon."} You&apos;ll be able to switch it on here.</Notice></div>}
      </section>
      {Boolean(calls?.length) && <RecentCalls calls={calls!} timezone={business.timezone} className="mt-6" />}
      </>
    );
  }

  const now = new Date();
  const used = pro ? await lineUsage(supabase, business, now) : 0;
  const total = CALL_MINUTES[business.plan];
  const how = handling(business, line, used, now);
  const codes = divertCodes(line.number);
  const voices = pro && retellConfigured() ? await listVoices().catch(() => []) : [];
  const usedPct = total ? Math.min(100, Math.round((used / (total * 60)) * 100)) : 0;
  const trial = business.plan === "trial";
  const reset = nextReset(now, business.timezone);
  const today = how === "ai" ? `${an} answers the calls you miss.` : !line.ai_on ? "Callers get a message back." : !business.agent_enabled ? `${an} is switched off, so callers get a message back.` : `Your minutes are used up, so callers get a message back${trial ? "" : ` until ${reset}`}.`;

  return (
    <>
      {wa?.status !== "connected" && !smsConfigured() && (
        <div className="mb-6"><Notice tone="warning">Callers can&apos;t be messaged until WhatsApp is connected. <Link className="link" href="/app/settings/whatsapp">Connect WhatsApp</Link></Notice></div>
      )}
      <section className="card mb-6">
        <h2 className="h2">Send your missed calls to BoshUp!</h2>
        <div className="mt-3">
          {line.first_call_at ? (
            <Notice tone="success">Your first call came through on {fmtDayTime(line.first_call_at, business.timezone)}.</Notice>
          ) : (
            <Notice tone="warning">Nothing has come through yet. Follow these steps, then test it.</Notice>
          )}
        </div>
        <ol className="mt-5 space-y-5 text-sm">
          <li>
            <p className="font-semibold">1. On the phone customers ring, dial this code and press call</p>
            <p className="mb-2 mt-0.5 text-muted">It passes on calls when you don&apos;t answer, you&apos;re on another call or you have no signal.</p>
            <DialCode code={codes.all} />
          </li>
          <li>
            <p className="font-semibold">2. Test it</p>
            <p className="mt-0.5 text-muted">Ring yourself from another phone and don&apos;t pick up. You can also ring {ukDisplay(line.number)} from your own mobile: {how === "ai" ? `${an} answers, and anything you book is marked Test.` : "you'll hear what your customers hear."}</p>
          </li>
        </ol>
        <details className="mt-5 text-sm">
          <summary className="cursor-pointer font-semibold">Code didn&apos;t work?</summary>
          <p className="mb-3 mt-2 text-muted">Some networks want them one at a time. Dial each of these:</p>
          <div className="space-y-2">{codes.each.map((c) => <DialCode key={c.code} code={c.code} label={c.when} />)}</div>
          <p className="mt-3 text-muted">On a landline, ask your provider to divert unanswered calls to {ukDisplay(line.number)}. Some pay-as-you-go plans don&apos;t allow diverts. Your network may count diverted calls as normal calls from your plan.</p>
        </details>
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-semibold">Switch it off</summary>
          <p className="mb-3 mt-2 text-muted">Dial this to stop passing calls on. You keep your BoshUp! number, so you can switch it back on.</p>
          <DialCode code={codes.off} />
        </details>
      </section>

      <section className="card mb-6">
        <h2 className="h2">Who answers</h2>
        {pro ? (
          <>
            <p className="mt-1 text-sm text-muted">{today}</p>
            <div className="mt-4 max-w-md">
              <div className="flex justify-between gap-3 text-sm">
                <span className="font-semibold">{minutesLeft(business.plan, used)} of {total} minutes left</span>
                {!trial && <span className="text-muted">Starts again {reset}</span>}
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-canvas" role="progressbar" aria-label="Call minutes used" aria-valuenow={usedPct} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full rounded-full bg-sun-500 transition-all duration-500" style={{ width: `${usedPct}%` }} />
              </div>
              <p className="hint">There&apos;s never an extra charge.{business.plan === "pro" ? <> Growth has {CALL_MINUTES.growth} minutes. <Link className="link" href="/app/settings/billing">See plans</Link></> : null}</p>
            </div>
            <ActionForm action={saveCalls} className="mt-5">
              <label className="flex items-start gap-3 text-sm">
                <input type="checkbox" name="ai_on" className="mt-1" defaultChecked={line.ai_on} />
                <span>
                  <span className="font-semibold">Let {an} answer calls</span>
                  <br />
                  <span className="text-muted">When this is off, callers get a message back instead. {an} always says it&apos;s an AI and that the call is recorded.</span>
                </span>
              </label>
              {voices.length > 0 && <VoicePicker voices={voices} current={line.voice_id} />}
            </ActionForm>
          </>
        ) : (
          <p className="mt-1 text-sm text-muted">Callers hear a short message and get one on their phone, so they can still book. On Pro, {an} answers and books for you. <Link className="link" href="/app/settings/billing">See Pro</Link></p>
        )}
      </section>

      <RecentCalls calls={calls ?? []} timezone={business.timezone} className="mb-6" />

      <details className="card text-sm">
        <summary className="cursor-pointer font-semibold">Give up my BoshUp! number</summary>
        <p className="mt-2 text-muted">You can&apos;t get the same number back. Switch your divert off first by dialling {codes.off}, or missed callers won&apos;t reach anyone.</p>
        <ActionForm action={giveUpNumber} submitLabel="Give up the number" className="mt-3">
          <label className="flex items-start gap-3"><input type="checkbox" name="divert_off" className="mt-1" /><span>I&apos;ve switched my divert off</span></label>
        </ActionForm>
      </details>
    </>
  );
}
