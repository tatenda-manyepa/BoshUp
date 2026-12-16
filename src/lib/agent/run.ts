import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import { loadBusinessContext } from "@/lib/data";
import { canAnswerCustomers } from "@/lib/plans";
import { claudeCanSee, MEDIA_BUCKET, storedMedia } from "@/lib/media";
import type { Conversation, Customer, Message } from "@/lib/types";
import { toClaudeMessages } from "./history";
import { buildSystemPrompt, buildTurnContext } from "./prompt";
import { TOOLS, runTool, type ToolContext } from "./tools";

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
  client ??= new Anthropic({ apiKey: env.anthropicKey() });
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
    { type: "text", text: buildSystemPrompt(ctx), cache_control: { type: "ephemeral" } },
    { type: "text", text: buildTurnContext(now, ctx.business.timezone, customer) },
  ];

  let reply = "";
  for (let step = 0; step < MAX_STEPS; step++) {
    const response = await create({
      model: env.anthropicModel(),
      max_tokens: 700,
      system,
      tools: TOOLS,
      messages,
    });

    const text = response.content
      .filter((c): c is Anthropic.TextBlock => c.type === "text")
      .map((c) => c.text)
      .join("\n")
      .trim();

    if (response.stop_reason !== "tool_use") {
      reply = text;
      break;
    }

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
      results.push({ type: "tool_result", tool_use_id: block.id, content: JSON.stringify(result) });
    }
    messages.push({ role: "user", content: results });
  }

  if (!reply) {
    reply = `Sorry, I'm having trouble with that. I've let ${ctx.business.owner_name || "the owner"} know and they'll reply personally.`;
    if (!toolCtx.actions.some((a) => a.startsWith("hand_over_to_owner"))) {
      await runTool(toolCtx, "hand_over_to_owner", { reason: "stuck", summary: "BoshUp! couldn't finish this conversation." });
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
