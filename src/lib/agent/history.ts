import type Anthropic from "@anthropic-ai/sdk";
import type { Message } from "@/lib/types";

/**
 * Turn stored chat messages into Claude's user/assistant turns.
 * Customer messages are "user"; BoshUp!'s and the owner's replies are "assistant".
 * Consecutive messages from the same side are merged, and the history must
 * start with the customer. Returns null when the last word isn't the
 * customer's (nothing to answer).
 */
export function toClaudeMessages(messages: Pick<Message, "direction" | "author" | "body">[]): Anthropic.MessageParam[] | null {
  const turns: { role: "user" | "assistant"; text: string }[] = [];
  for (const m of messages) {
    if (m.author === "system" || !m.body.trim()) continue;
    const role = m.direction === "in" ? "user" : "assistant";
    const text = m.author === "owner" ? `(Message sent personally by the owner) ${m.body}` : m.body;
    const last = turns.at(-1);
    if (last && last.role === role) last.text += `\n${text}`;
    else turns.push({ role, text });
  }
  while (turns.length && turns[0].role !== "user") turns.shift();
  if (!turns.length || turns.at(-1)!.role !== "user") return null;
  return turns.map((t) => ({ role: t.role, content: t.text }));
}
