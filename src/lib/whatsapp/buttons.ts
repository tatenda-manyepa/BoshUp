/**
 * Tap-to-reply choices. The assistant ends a message with a line like
 *   [buttons: Tue 9am | Wed 2pm | Another day]
 * and we send it as WhatsApp buttons (up to 3 short ones) or a pick list
 * (up to 10). The customer's tap comes back as the choice's words, so the
 * conversation reads the same either way.
 */
const MARKER = /\[buttons:\s*([^\]\n]*)\]/gi;

export type SplitReply = { text: string; buttons: string[] };

export function splitButtons(reply: string): SplitReply {
  let buttons: string[] = [];
  const text = reply
    .replace(MARKER, (_m, list: string) => {
      buttons = list
        .split("|")
        .map((b) => b.replace(/\s+/g, " ").trim())
        .filter(Boolean);
      return "";
    })
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  buttons = [...new Set(buttons)].slice(0, 10);
  return { text, buttons };
}

/** Put the marker back, so the assistant sees in its history that it offered choices. */
export function withButtons(text: string, buttons: unknown): string {
  return Array.isArray(buttons) && buttons.length ? `${text}\n[buttons: ${buttons.join(" | ")}]` : text;
}

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** The WhatsApp "interactive" object: reply buttons when they fit, otherwise a list. */
export function interactivePayload(body: string, options: string[]) {
  const text = (body || "Please choose one:").slice(0, 1024);
  if (options.length <= 3 && options.every((o) => o.length <= 20)) {
    return {
      type: "button",
      body: { text },
      action: { buttons: options.map((title, i) => ({ type: "reply", reply: { id: `opt_${i}`, title } })) },
    };
  }
  return {
    type: "list",
    body: { text },
    action: {
      button: "Choose",
      sections: [
        {
          title: "Options",
          rows: options.slice(0, 10).map((o, i) => ({
            id: `opt_${i}`,
            title: cut(o, 24),
            ...(o.length > 24 ? { description: cut(o, 72) } : {}),
          })),
        },
      ],
    },
  };
}
