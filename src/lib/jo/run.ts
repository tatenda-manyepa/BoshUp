import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import { loadBusinessContext } from "@/lib/data";
import { buildJoPrompt, featureTips, joTurnContext, type JoFacts } from "./prompt";
import { JO_TOOLS, runJoTool } from "./tools";

const MAX_STEPS = 5;

export type JoTurn = { role: "user" | "assistant"; body: string };

type CreateMessage = (params: Anthropic.MessageCreateParamsNonStreaming) => Promise<Anthropic.Message>;

let client: Anthropic | null = null;
const defaultCreate: CreateMessage = async (params) => {
  client ??= new Anthropic({ apiKey: env.anthropicKey() });
  // If the model declines, the API retries on a suitable fallback model instead of failing.
  const response = await client.beta.messages.create({
    ...(params as Anthropic.Beta.MessageCreateParamsNonStreaming),
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
  });
  return response as unknown as Anthropic.Message;
};

/** Jo's reply to the owner's latest message, given the chat so far (oldest first, ending with the owner's message). */
export async function runJo(
  db: SupabaseClient,
  args: { businessId: string; history: JoTurn[]; facts: JoFacts; now?: Date; createMessage?: CreateMessage; actions?: string[] },
): Promise<string> {
  const now = args.now ?? new Date();
  const create = args.createMessage ?? defaultCreate;
  const ctx = await loadBusinessContext(db, args.businessId);

  // Claude needs turns that alternate, starting with the owner.
  const messages: Anthropic.MessageParam[] = [];
  for (const turn of args.history) {
    const last = messages[messages.length - 1];
    if (!messages.length && turn.role === "assistant") continue;
    if (last && last.role === turn.role) last.content = `${last.content as string}\n\n${turn.body}`;
    else messages.push({ role: turn.role, content: turn.body });
  }
  if (!messages.length || messages[messages.length - 1].role !== "user") throw new Error("Jo needs a message from the owner");

  const system: Anthropic.TextBlockParam[] = [
    { type: "text", text: buildJoPrompt(ctx, { ...args.facts, tips: args.facts.tips ?? featureTips(ctx, args.facts) }), cache_control: { type: "ephemeral" } },
    { type: "text", text: joTurnContext(now, ctx.business.timezone) },
  ];

  for (let step = 0; step < MAX_STEPS; step++) {
    const response = await create({ model: env.joModel(), max_tokens: 2000, output_config: { effort: "low" }, system, tools: JO_TOOLS, messages });
    if (response.stop_reason === "refusal") return "Sorry, I can't help with that one. For anything safety-critical, check with a qualified person or the manufacturer.";
    const text = response.content
      .filter((c): c is Anthropic.TextBlock => c.type === "text")
      .map((c) => c.text)
      .join("\n")
      .trim();
    if (response.stop_reason !== "tool_use") return text || "Sorry, I didn't catch that. Could you ask again?";

    messages.push({ role: "assistant", content: response.content });
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const block of response.content) {
      if (block.type !== "tool_use") continue;
      let result: Record<string, unknown>;
      try {
        result = await runJoTool({ db, ctx, now, actions: args.actions }, block.name, (block.input ?? {}) as Record<string, unknown>);
      } catch (err) {
        console.error(`Jo tool ${block.name} failed`, err);
        result = { ok: false, reason: "internal_error" };
      }
      results.push({ type: "tool_result", tool_use_id: block.id, content: JSON.stringify(result) });
    }
    messages.push({ role: "user", content: results });
  }
  return "Sorry, that took me too long to work out. Could you ask it a different way?";
}
