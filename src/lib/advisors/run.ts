import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import { loadBusinessContext } from "@/lib/data";
import type { Business } from "@/lib/types";
import { DateTime } from "luxon";
import { hasAdvisors, hasOwnerJo } from "@/lib/plans";
import { pushToUsers } from "@/lib/push";
import {
  ADVISORS,
  MAX_NOTE,
  mondayBrief,
  advisorFacts,
  computeFigures,
  offLimits,
  plainNote,
  suggestions,
  unsupportedNumbers,
  type Advisor,
  type AdvisorBooking,
  type Figures,
  type Suggestion,
} from "./insights";

const DAY = 86_400_000;

export type AdvisorNote = { advisor: Advisor; body: string; by_ai: boolean; created_at: string };
export type Insights = { figures: Figures; suggestions: Suggestion[]; notes: Partial<Record<Advisor, AdvisorNote>> };

/** Work out the figures and suggestions from the business's own data (nothing leaves BoshUp! for this). */
export async function loadInsights(db: SupabaseClient, business: Business, now = new Date()): Promise<Insights> {
  const t = now.getTime();
  const [ctx, bookings, chats, feedback, timeOff, decided, notes] = await Promise.all([
    loadBusinessContext(db, business.id),
    db
      .from("bookings")
      .select(
        "id, starts_at, status, source, created_by, created_at, customer_id, assigned_to, sub_name, payment_status, quoted_pence, amount_due_pence, paid_pence, payment_requested_at, paid_at, deposit_status, deposit_pence, deposit_paid_at, customers(name), services(name, duration_minutes, price_from_pence, deposit_pence, typical_cost_pence)",
      )
      .eq("business_id", business.id)
      .gte("starts_at", new Date(t - 400 * DAY).toISOString())
      .lte("starts_at", new Date(t + 15 * DAY).toISOString())
      .limit(4000)
      .returns<AdvisorBooking[]>(),
    db.from("conversations").select("id", { count: "exact", head: true }).eq("business_id", business.id).neq("channel", "test").gte("created_at", new Date(t - 30 * DAY).toISOString()),
    db.from("job_feedback").select("rating, created_at").eq("business_id", business.id).gte("created_at", new Date(t - 90 * DAY).toISOString()).returns<{ rating: number | null; created_at: string }[]>(),
    db.from("time_off").select("starts_at, ends_at").eq("business_id", business.id).lt("starts_at", new Date(t + 15 * DAY).toISOString()).gt("ends_at", now.toISOString()).returns<{ starts_at: string; ends_at: string }[]>(),
    // Suggestions the owner already acted on or set aside in the last 30 days stay hidden.
    db.from("advisor_actions").select("suggestion_key").eq("business_id", business.id).gte("created_at", new Date(t - 30 * DAY).toISOString()).returns<{ suggestion_key: string }[]>(),
    db.from("advisor_notes").select("advisor, body, by_ai, created_at").eq("business_id", business.id).is("question", null).gte("created_at", new Date(t - 7 * DAY).toISOString()).order("created_at", { ascending: false }).limit(10).returns<AdvisorNote[]>(),
  ]);
  const input = {
    bookings: bookings.data ?? [],
    chatsLast30: chats.count ?? 0,
    feedback: feedback.data ?? [],
    hours: ctx.hours,
    timeOff: timeOff.data ?? [],
    bufferMinutes: business.buffer_minutes ?? 0,
    timezone: business.timezone,
    hasReviewLink: Boolean(business.google_review_url),
    unpricedServices: ctx.services.filter((s) => s.price_from_pence == null).map((s) => s.name),
    vatRegistered: Boolean(business.vat_registered),
    taxPotPct: business.tax_pot_pct ?? null,
    now,
  };
  const figures = computeFigures(input);
  const hidden = new Set((decided.data ?? []).map((d) => d.suggestion_key));
  const latest: Partial<Record<Advisor, AdvisorNote>> = {};
  for (const n of notes.data ?? []) latest[n.advisor] ??= n;
  return { figures, suggestions: suggestions(figures, input).filter((s) => !hidden.has(s.key)), notes: latest };
}

type CreateMessage = (params: Anthropic.MessageCreateParamsNonStreaming) => Promise<Anthropic.Message>;
let client: Anthropic | null = null;
const defaultCreate: CreateMessage = async (params) => {
  client ??= new Anthropic({ apiKey: env.anthropicKey() });
  const response = await client.beta.messages.create({
    ...(params as Anthropic.Beta.MessageCreateParamsNonStreaming),
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
  });
  return response as unknown as Anthropic.Message;
};

function instructions(advisor: Advisor, business: Business): string {
  const owner = business.owner_name || "the owner";
  const trade = (business.trade || business.business_type.replace(/_/g, " ")).toLowerCase();
  const who =
    advisor === "penny"
      ? `You are Penny, known as The Books, the money advisor inside BoshUp! for ${business.name}, a UK ${trade} business run by ${owner}. You're calm, clear and encouraging about money.`
      : `You are Frank, known as The Gaffer, the growth advisor inside BoshUp! for ${business.name}, a UK ${trade} business run by ${owner}. You talk like a straight, friendly site boss: practical, upbeat, no waffle.`;
  return `${who}

Say one thing to ${owner}, the way a trusted colleague would in passing: one or two short sentences, under 30 words in all. Pick the single most useful point in the figures or suggestions and what it means for them. They already see the figures, a chart and the suggestions beside your words, so don't list or repeat numbers: use one at most, or none. Don't open with a greeting or their name.

Rules:
- Use only the numbers in the figures, exactly as given. Amounts ending in _pence are pence: write them as whole pounds (8000 is £80). Never work out new numbers, totals, averages or forecasts.
- Only talk about the suggestions listed. Don't invent new ones, products or facts.
- General information only. Never advise on investments, pensions, savings products, loans, credit, borrowing or mortgages. For tax, VAT or accounts, just say it's worth checking with an accountant.
- Don't promise results. Say "could" or "usually", not "will".
- Plain UK English, warm and brief. No headings, lists, emojis or markdown.`;
}

/**
 * Penny's or the Gaffer's note, in words, from the computed figures. Checked: any
 * number not in the figures, or regulated advice, gets one retry, then the plain note.
 */
export async function writeNote(
  db: SupabaseClient,
  business: Business,
  advisor: Advisor,
  insights: Pick<Insights, "figures" | "suggestions">,
  createMessage: CreateMessage = defaultCreate,
  question?: string,
): Promise<AdvisorNote> {
  const facts = advisorFacts(advisor, insights.figures, insights.suggestions);
  const ask = question
    ? `\n\n${business.owner_name || "The owner"} asks: "${question}"\nThis time, answer that in 1 to 3 short sentences using only these figures. If the figures can't answer it, say so plainly and say where they could look instead (their bank, Stripe, their accountant).`
    : "";
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: `Figures for ${business.name} (JSON):\n${JSON.stringify(facts)}${ask}` }];
  let body: string | null = null;
  let problem: string | null = null;
  try {
    for (let attempt = 0; attempt < 2 && body == null; attempt++) {
      const response = await createMessage({ model: env.joModel(), max_tokens: 1500, output_config: { effort: "low" }, system: instructions(advisor, business), messages });
      if (response.stop_reason === "refusal") break;
      const text = response.content.filter((c): c is Anthropic.TextBlock => c.type === "text").map((c) => c.text).join("\n").trim();
      const bad = unsupportedNumbers(text, facts);
      problem = !text ? "empty" : !question && text.length > MAX_NOTE ? "too long: keep it under 30 words" : bad.length ? `numbers not in the figures: ${bad.join(", ")}` : offLimits(text) ? "regulated advice" : null;
      if (!problem) body = text;
      else {
        messages.push({ role: "assistant", content: text || "(empty)" }, { role: "user", content: `That note can't be shown: ${problem}. Write it again following the rules, using only numbers from the figures.` });
      }
    }
  } catch (err) {
    console.error(`${ADVISORS[advisor].name} note failed`, err);
  }
  const fallback = question
    ? "Sorry, I couldn't answer that reliably from your figures. Have a look at the numbers on this page, or ask your accountant."
    : plainNote(advisor, insights.figures, insights.suggestions);
  const note = { business_id: business.id, advisor, body: body ?? fallback, by_ai: body != null, check_note: body ? null : problem, facts, question: question ?? null };
  const { data, error } = await db.from("advisor_notes").insert(note).select("advisor, body, by_ai, created_at").single<AdvisorNote>();
  if (error) console.error("Advisor note not saved", error.message);
  return data ?? { advisor, body: note.body, by_ai: note.by_ai, created_at: new Date().toISOString() };
}

/**
 * The Monday report: from 8am on Monday (the business's time), Penny and Frank each
 * write their note and the owner gets one app alert. A few businesses per run, so
 * each 15-minute run stays short; the rest follow on the next runs.
 */
export async function sendMondayReports(db: SupabaseClient, now = new Date(), perRun = 3): Promise<{ sent: number }> {
  const { data } = await db
    .from("businesses")
    .select("*")
    .in("plan", ["trial", "pro", "growth"])
    .eq("onboarding_complete", true)
    .is("suspended_at", null)
    .limit(500)
    .returns<Business[]>();
  let sent = 0;
  for (const business of data ?? []) {
    if (sent >= perRun) break;
    const local = DateTime.fromJSDate(now, { zone: business.timezone || "Europe/London" });
    if (local.weekday !== 1 || local.hour < 8 || !hasOwnerJo(business, now)) continue;
    const since = local.startOf("day").toUTC().toISO()!;
    const { count } = await db.from("advisor_notes").select("id", { count: "exact", head: true }).eq("business_id", business.id).gte("created_at", since);
    if (count) continue;
    const insights = await loadInsights(db, business, now);
    let body: string;
    if (hasAdvisors(business, now)) {
      // Growth: The Books and The Gaffer each write their note.
      const [penny] = await Promise.all([writeNote(db, business, "penny", insights), writeNote(db, business, "gaffer", insights)]);
      const ideas = insights.suggestions.length;
      body = `${penny.body.slice(0, 140)}${penny.body.length > 140 ? "…" : ""}${ideas ? ` ${ideas} suggestion${ideas === 1 ? "" : "s"} from Penny and Frank.` : ""}`;
    } else {
      // Pro: JobBrief, the plain Monday summary (no AI).
      body = mondayBrief(insights.figures);
      await db.from("advisor_notes").insert({ business_id: business.id, advisor: "penny", body, by_ai: false, check_note: "jobbrief", facts: {} });
    }
    await pushToUsers(db, business.id, [business.owner_id], { title: "Your Monday Brief", body, url: "/app/money", tag: "monday-report" }).catch((err) =>
      console.error("Monday report alert failed", err),
    );
    sent++;
  }
  return { sent };
}
