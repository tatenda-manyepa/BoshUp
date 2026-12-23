import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import { loadBusinessContext } from "@/lib/data";
import { canAnswerCustomers } from "@/lib/plans";
import { claudeCanSee, MEDIA_BUCKET, storedMedia } from "@/lib/media";
import type { Conversation, Customer, Message } from "@/lib/types";
import { toClaudeMessages } from "./history";
import { buildSystemPrompt, buildTurnContext, type PendingFeedback } from "./prompt";
import { slotLabel } from "@/lib/availability";
import { automationsFor } from "@/lib/trade-defaults";
import { quoteNotes } from "@/lib/quotes/chat";
import { toolsFor, runTool, type ToolContext } from "./tools";
import { factCheck } from "./fact-check";

const MAX_STEPS = 6;
const HISTORY_LIMIT = 40;
/** Only the latest few photos go to Claude, to keep replies quick and cheap. */
const MAX_IMAGES = 3;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export type AgentResult = {
  reply: string | null;
  actions: string[];
  /** True if a newer customer message arrived while we were thinking. */
  superseded: boolean;
};

type CreateMessage = (params: Anthropic.MessageCreateParamsNonStreaming) => Promise<Anthropic.Message>;

let client: Anthropic | null = null;
const defaultCreate: CreateMessage = (params) => {
  // Netlify stops a WhatsApp reply after 60 seconds, so don't sit on one slow call.
  client ??= new Anthropic({ apiKey: env.anthropicKey(), timeout: 20_000, maxRetries: 2 });
  return client.messages.create(params);
};

/**
 * Work out and store BoshUp!'s reply to the latest customer message in a
 * conversation. Sending it (WhatsApp, test chat) is the caller's job.
 */
export async function runAgent(
  db: SupabaseClient,
  args: { conversationId: string; now?: Date; createMessage?: CreateMessage },
): Promise<AgentResult> {
  const now = args.now ?? new Date();
  const create = args.createMessage ?? defaultCreate;

  const { data: conversation, error: convErr } = await db
    .from("conversations")
    .select("*")
    .eq("id", args.conversationId)
    .single<Conversation>();
  if (convErr || !conversation) throw new Error(`Conversation not found: ${convErr?.message}`);

  const ctx = await loadBusinessContext(db, conversation.business_id);
  // Paused by the owner, or no plan (the 7-day trial ended or the plan was cancelled).
  if (!ctx.business.agent_enabled || conversation.agent_paused || !canAnswerCustomers(ctx.business, now)) {
    return { reply: null, actions: [], superseded: false };
  }

  const { data: customer } = await db.from("customers").select("*").eq("id", conversation.customer_id).single<Customer>();
  if (!customer) throw new Error("Conversation has no customer");

  const { data: rows } = await db
    .from("messages")
    .select("id, direction, author, body, meta, created_at")
    .eq("conversation_id", conversation.id)
    .order("created_at", { ascending: false })
    .limit(HISTORY_LIMIT);
  const history = ((rows ?? []) as Message[]).reverse();
  const lastInboundId = [...history].reverse().find((m) => m.direction === "in")?.id;
  const messages = toClaudeMessages(history, await loadImages(db, history));
  if (!messages) return { reply: null, actions: [], superseded: false };

  const toolCtx: ToolContext = { db, ctx, conversation, customer, now, actions: [] };
  const system: Anthropic.TextBlockParam[] = [
    { type: "text", text: buildSystemPrompt(ctx, now), cache_control: { type: "ephemeral" } },
    { type: "text", text: [buildTurnContext(now, ctx.business.timezone, customer, await pendingFeedback(db, ctx, customer.id, now)), ...(await quoteNotes(db, ctx.business, customer.id, now))].join("\n") },
  ];

  // Everything a reply may rely on, for the fact check: instructions, the chat, and tool results.
  const sources: string[] = [...system.map((b) => b.text), ...history.map((m) => m.body ?? "")];
  const ask = async (maxSteps: number): Promise<string> => {
    for (let step = 0; step < maxSteps; step++) {
      const response = await create({
        model: env.anthropicModel(),
        max_tokens: 700,
        system,
        tools: toolsFor(ctx, now),
        messages,
      });

      const text = response.content
        .filter((c): c is Anthropic.TextBlock => c.type === "text")
        .map((c) => c.text)
        .join("\n")
        .trim();

      if (response.stop_reason !== "tool_use") return text;

      messages.push({ role: "assistant", content: response.content });
      const results: Anthropic.ToolResultBlockParam[] = [];
      for (const block of response.content) {
        if (block.type !== "tool_use") continue;
        let result: Record<string, unknown>;
        try {
          result = await runTool(toolCtx, block.name, (block.input ?? {}) as Record<string, unknown>);
        } catch (err) {
          console.error(`Tool ${block.name} failed`, err);
          result = { ok: false, reason: "internal_error", message: "Something went wrong. Apologise and hand over to the owner." };
        }
        const json = JSON.stringify(result);
        sources.push(json);
        results.push({ type: "tool_result", tool_use_id: block.id, content: json });
      }
      messages.push({ role: "user", content: results });
    }
    return "";
  };

  let reply = await ask(MAX_STEPS);

  // Fact check: a price, time or date that doesn't come from real data gets one chance to be fixed.
  let problems = reply ? factCheck(reply, sources, now) : [];
  if (problems.length) {
    console.warn("Fact check: reply corrected", conversation.id, problems);
    const firstTry = reply;
    toolCtx.actions.push(`fact_check:${problems.length}`);
    messages.push({ role: "assistant", content: reply });
    messages.push({
      role: "user",
      content: `[BoshUp! check, not from the customer] Your reply wasn't sent because ${problems.join("; ")}. Write the reply again using only prices from your services list or a tool result, and only times that check_availability returned. If you're not sure, use a tool or hand over to ${ctx.business.owner_name || "the owner"}. Reply with the corrected message only.`,
    });
    reply = await ask(3);
    const stillWrong = reply ? factCheck(reply, sources, now) : [];
    // Kept for KAI-TEQ's review, so the instructions can be improved.
    await db
      .from("ai_flags")
      .insert({ business_id: ctx.business.id, conversation_id: conversation.id, source: "fact_check", message_body: firstTry.slice(0, 2000), note: `${stillWrong.length ? "Blocked" : "Fixed"}: ${problems.join("; ")}`.slice(0, 1000) })
      .then(({ error }) => error && console.warn("Fact check not recorded", error.message));
    problems = stillWrong;
    if (problems.length) {
      console.warn("Fact check: reply blocked", conversation.id, problems);
      toolCtx.actions.push("fact_check:blocked");
      reply = `Let me check that with ${ctx.business.owner_name || "the owner"} so I give you the right answer. They'll be in touch shortly.`;
      if (!toolCtx.actions.some((a) => a.startsWith("hand_over_to_owner"))) {
        await runTool(toolCtx, "hand_over_to_owner", { reason: "other", summary: `${ctx.business.agent_name || "Jo"} wasn't sure of the facts (${problems.join("; ")}). Please reply to the customer.` }).catch(() => undefined);
      }
    }
  }

  if (!reply) {
    reply = `Sorry, I'm having trouble with that. I've let ${ctx.business.owner_name || "the owner"} know and they'll reply personally.`;
    if (!toolCtx.actions.some((a) => a.startsWith("hand_over_to_owner"))) {
      await runTool(toolCtx, "hand_over_to_owner", { reason: "stuck", summary: "Jo couldn't finish this conversation." });
    }
  }

  // If the customer sent another message while we were working, let the newer run answer.
  const { data: latest } = await db
    .from("messages")
    .select("id")
    .eq("conversation_id", conversation.id)
    .eq("direction", "in")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const superseded = Boolean(latest && lastInboundId && latest.id !== lastInboundId);

  return { reply: superseded ? null : reply, actions: toolCtx.actions, superseded };
}

/** The latest job this customer was asked about in the last week, if they haven't answered every question yet. */
async function pendingFeedback(db: SupabaseClient, ctx: Awaited<ReturnType<typeof loadBusinessContext>>, customerId: string, now: Date): Promise<PendingFeedback | null> {
  const questions = automationsFor(ctx.business).feedback.questions;
  if (!questions.length) return null;
  const { data: booking } = await db
    .from("bookings")
    .select("id, starts_at, service_id, followup_sent_at")
    .eq("business_id", ctx.business.id)
    .eq("customer_id", customerId)
    .eq("followup_status", "sent")
    .gte("followup_sent_at", new Date(now.getTime() - 7 * 86_400_000).toISOString())
    .order("followup_sent_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!booking) return null;
  const { data: fb } = await db.from("job_feedback").select("answers").eq("booking_id", booking.id).maybeSingle();
  const answered = Array.isArray(fb?.answers) ? fb.answers.length : 0;
  if (answered >= questions.length) return null;
  return {
    booking_id: booking.id,
    service: ctx.services.find((s) => s.id === booking.service_id)?.name ?? "appointment",
    when: slotLabel(Date.parse(booking.starts_at), ctx.business.timezone),
    questions,
    answered,
  };
}

/** The customer's latest photos, ready for Claude to look at. Any that fail to load are skipped. */
async function loadImages(db: SupabaseClient, history: Message[]): Promise<Map<string, Anthropic.ImageBlockParam>> {
  const images = new Map<string, Anthropic.ImageBlockParam>();
  const wanted = history
    .filter((m) => m.direction === "in")
    .map((m) => ({ id: m.id, media: storedMedia(m.meta) }))
    .filter((m) => m.media?.kind === "image" && claudeCanSee(m.media.mime) && m.media.size <= MAX_IMAGE_BYTES)
    .slice(-MAX_IMAGES);
  await Promise.all(
    wanted.map(async ({ id, media }) => {
      try {
        const { data, error } = await db.storage.from(MEDIA_BUCKET).download(media!.path);
        if (error || !data) return;
        const base64 = Buffer.from(await data.arrayBuffer()).toString("base64");
        images.set(id, { type: "image", source: { type: "base64", media_type: media!.mime as "image/jpeg", data: base64 } });
      } catch (err) {
        console.error("Loading photo for Claude failed", id, err);
      }
    }),
  );
  return images;
}
