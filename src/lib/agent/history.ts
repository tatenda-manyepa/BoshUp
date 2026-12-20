import type Anthropic from "@anthropic-ai/sdk";
import type { Message } from "@/lib/types";
import { withButtons } from "@/lib/whatsapp/buttons";

type HistoryMessage = Pick<Message, "direction" | "author" | "body"> & { id?: string; meta?: Record<string, unknown> | null };

/**
 * Turn stored chat messages into Claude's user/assistant turns.
 * Customer messages are "user"; BoshUp!'s and the owner's replies are "assistant".
 * Consecutive messages from the same side are merged, and the history must
 * start with the customer. Returns null when the last word isn't the
 * customer's (nothing to answer).
 * Photos the customer sent (images, by message id) go in after the message
 * that carried them, so Claude can look at them.
 */
export function toClaudeMessages(messages: HistoryMessage[], images?: Map<string, Anthropic.ImageBlockParam>): Anthropic.MessageParam[] | null {
  type Turn = { role: "user" | "assistant"; text: string; blocks: Anthropic.ContentBlockParam[] };
  const turns: Turn[] = [];
  const flush = (t: Turn) => {
    if (t.text) t.blocks.push({ type: "text", text: t.text });
    t.text = "";
  };
  for (const m of messages) {
    const image = m.direction === "in" && m.id ? images?.get(m.id) : undefined;
    if (m.author === "system" || (!m.body.trim() && !image)) continue;
    const role = m.direction === "in" ? "user" : "assistant";
    const text = m.author === "owner" ? `(Message sent personally by the owner) ${m.body}` : m.author === "agent" ? withButtons(m.body, m.meta?.buttons) : m.body;
    let last = turns.at(-1);
    if (!last || last.role !== role) {
      last = { role, text: "", blocks: [] };
      turns.push(last);
    }
    if (text.trim()) last.text = last.text ? `${last.text}\n${text}` : text;
    if (image) {
      flush(last);
      last.blocks.push(image);
    }
  }
  while (turns.length && turns[0].role !== "user") turns.shift();
  if (!turns.length || turns.at(-1)!.role !== "user") return null;
  return turns.map((t) => {
    if (!t.blocks.length) return { role: t.role, content: t.text };
    flush(t);
    return { role: t.role, content: t.blocks };
  });
}
