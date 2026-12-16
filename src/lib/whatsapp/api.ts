import "server-only";
import { env } from "@/lib/env";

const graph = (path: string) => `https://graph.facebook.com/${env.graphVersion()}/${path}`;

export class GraphError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: number,
  ) {
    super(message);
  }
}

async function call<T>(path: string, token: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const res = await fetch(graph(path), {
    ...init,
    method: init?.method ?? (init?.json ? "POST" : "GET"),
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.json ? { "Content-Type": "application/json" } : {}),
    },
    body: init?.json ? JSON.stringify(init.json) : init?.body,
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: number } } & T;
  if (!res.ok || json.error) {
    throw new GraphError(json.error?.message ?? `Graph API error ${res.status}`, res.status, json.error?.code);
  }
  return json;
}

/** Free-form text. Only allowed within 24 hours of the customer's last message. */
export async function sendText(phoneNumberId: string, token: string, to: string, body: string) {
  const res = await call<{ messages?: { id: string }[] }>(`${phoneNumberId}/messages`, token, {
    json: {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "text",
      text: { body: body.slice(0, 4000), preview_url: false },
    },
  });
  return res.messages?.[0]?.id ?? null;
}

/** Pre-approved template. Works outside the 24-hour window. */
export async function sendTemplate(
  phoneNumberId: string,
  token: string,
  to: string,
  template: string,
  language: string,
  bodyParams: string[],
) {
  const res = await call<{ messages?: { id: string }[] }>(`${phoneNumberId}/messages`, token, {
    json: {
      messaging_product: "whatsapp",
      to,
      type: "template",
      template: {
        name: template,
        language: { code: language },
        components: bodyParams.length
          ? [{ type: "body", parameters: bodyParams.map((text) => ({ type: "text", text: text.slice(0, 1000) })) }]
          : [],
      },
    },
  });
  return res.messages?.[0]?.id ?? null;
}

export async function markRead(phoneNumberId: string, token: string, messageId: string) {
  await call(`${phoneNumberId}/messages`, token, {
    json: { messaging_product: "whatsapp", status: "read", message_id: messageId },
  }).catch(() => undefined);
}

// ---- Embedded Signup helpers -------------------------------------------------

export async function exchangeCodeForToken(code: string): Promise<string> {
  const url = new URL(graph("oauth/access_token"));
  url.searchParams.set("client_id", env.metaAppId());
  url.searchParams.set("client_secret", env.metaAppSecret());
  url.searchParams.set("code", code);
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  const json = (await res.json()) as { access_token?: string; error?: { message: string } };
  if (!res.ok || !json.access_token) throw new GraphError(json.error?.message ?? "Token exchange failed", res.status);
  return json.access_token;
}

export async function subscribeApp(wabaId: string, token: string) {
  await call(`${wabaId}/subscribed_apps`, token, { method: "POST" });
}

export async function registerNumber(phoneNumberId: string, token: string, pin: string) {
  await call(`${phoneNumberId}/register`, token, { json: { messaging_product: "whatsapp", pin } });
}

export async function getNumberInfo(phoneNumberId: string, token: string) {
  return call<{ display_phone_number?: string; verified_name?: string }>(
    `${phoneNumberId}?fields=display_phone_number,verified_name`,
    token,
  );
}

/** WhatsApp IDs are digits only; E.164 adds a +. */
export function waIdToE164(waId: string): string {
  return `+${waId.replace(/\D/g, "")}`;
}

export function e164ToWaId(phone: string): string {
  return phone.replace(/\D/g, "");
}

// ---- Message templates (each WhatsApp Business Account has its own) --------

export type TemplateInfo = { id?: string; name: string; status?: string; language?: string };

/** Ask Meta to approve a template on this account. Usually takes minutes. */
export async function createTemplate(
  wabaId: string,
  token: string,
  t: { name: string; language: string; category: "UTILITY" | "MARKETING" | "AUTHENTICATION"; body: string; example: string[] },
) {
  return call<{ id?: string; status?: string }>(`${wabaId}/message_templates`, token, {
    json: {
      name: t.name,
      language: t.language,
      category: t.category,
      components: [{ type: "BODY", text: t.body, example: { body_text: [t.example] } }],
    },
  });
}

export async function findTemplate(wabaId: string, token: string, name: string, language: string): Promise<TemplateInfo | null> {
  const res = await call<{ data?: TemplateInfo[] }>(`${wabaId}/message_templates?name=${encodeURIComponent(name)}&fields=id,name,status,language`, token);
  return res.data?.find((t) => t.name === name && (!t.language || t.language === language)) ?? null;
}

// ---- Media customers send (photos, voice notes, videos, documents) ---------

/** Meta keeps media for a short while: look up its download link, then fetch it with the token. */
export async function downloadMedia(mediaId: string, token: string, maxBytes = 25 * 1024 * 1024): Promise<{ bytes: ArrayBuffer; mimeType: string }> {
  const info = await call<{ url?: string; mime_type?: string; file_size?: number }>(mediaId, token);
  if (!info.url) throw new GraphError("No download link for this media", 404);
  if (info.file_size && info.file_size > maxBytes) throw new GraphError("File too large to save", 413);
  const res = await fetch(info.url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new GraphError(`Media download failed (${res.status})`, res.status);
  const bytes = await res.arrayBuffer();
  if (bytes.byteLength > maxBytes) throw new GraphError("File too large to save", 413);
  return { bytes, mimeType: info.mime_type ?? res.headers.get("content-type") ?? "application/octet-stream" };
}
