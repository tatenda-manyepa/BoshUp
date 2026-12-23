import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import { MAX_CALL_MS } from "./rules";

/** Retell runs the voice side of a call: listening, speaking, and asking BoshUp! to check the diary and book. */
const key = () => process.env.RETELL_API_KEY || "";
export const retellConfigured = () => Boolean(key());

async function retell<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const res = await fetch(`https://api.retellai.com${path}`, {
    method,
    headers: { Authorization: `Bearer ${key()}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(8_000),
  });
  const json = (await res.json().catch(() => ({}))) as T & { message?: string; error_message?: string };
  if (!res.ok) throw new Error(`Retell ${res.status}: ${json.message ?? json.error_message ?? "request failed"}`);
  return json;
}

/** Retell signs what it sends with our API key: "v=<time>,d=<hmac of body + time>". */
export function verifyRetell(raw: string, signature: string | null, apiKey = key(), now = Date.now()): boolean {
  const m = /^v=(\d+),d=([0-9a-f]{64})$/i.exec(signature ?? "");
  if (!apiKey || !m || Math.abs(now - Number(m[1])) > 5 * 60_000) return false;
  const want = createHmac("sha256", apiKey).update(raw + m[1]).digest();
  return timingSafeEqual(want, Buffer.from(m[2], "hex"));
}

// ---- Voices ------------------------------------------------------------------

export type Voice = { id: string; name: string; gender: string; preview: string | null };
type RetellVoice = { voice_id: string; voice_name: string; gender: string; provider: string; accent?: string; preview_audio_url?: string };

/** ElevenLabs voices cost about three times as much a minute, which flat prices don't cover. */
const COSTLY = new Set(["elevenlabs", "xai", "openai"]);

export function britishVoices(all: RetellVoice[]): Voice[] {
  return all
    .filter((v) => !COSTLY.has(v.provider) && /brit|engl|scot|wel|irish|\buk\b/i.test(v.accent ?? ""))
    .map((v) => ({ id: v.voice_id, name: v.voice_name, gender: v.gender, preview: v.preview_audio_url?.startsWith("https://") ? v.preview_audio_url : null }));
}

let voices: { at: number; list: Voice[] } | null = null;
export async function listVoices(): Promise<Voice[]> {
  if (voices && Date.now() - voices.at < 3_600_000) return voices.list;
  const list = britishVoices(await retell<RetellVoice[]>("GET", "/list-voices"));
  if (list.length) voices = { at: Date.now(), list };
  return list;
}

const MALE_FACES = new Set(["kofi", "dev", "tom"]);

/** A voice that suits the face the owner picked for their assistant. */
export function voiceFor(list: Voice[], avatar: string | null | undefined): Voice | null {
  const gender = MALE_FACES.has(avatar ?? "") ? "male" : "female";
  return list.find((v) => v.gender === gender) ?? list[0] ?? null;
}

// ---- The assistant and its calls ---------------------------------------------

const model = () => process.env.RETELL_MODEL || "claude-5.5-haiku";

/**
 * The one phone assistant every business shares, made the first time it's
 * needed. What it knows and says is sent fresh with each call.
 */
export async function ensureAgent(db: SupabaseClient, voiceId: string): Promise<string> {
  const { data } = await db.from("voice_setup").select("agent_id").eq("key", "main").maybeSingle<{ agent_id: string }>();
  if (data) return data.agent_id;
  const llm = await retell<{ llm_id: string }>("POST", "/create-retell-llm", { start_speaker: "agent", general_prompt: "You are BoshUp!'s phone assistant.", model_config: { type: "cascading", primary: { model: model() } } });
  const agent = await retell<{ agent_id: string }>("POST", "/create-agent", { agent_name: "BoshUp! phone assistant", response_engine: { type: "retell-llm", llm_id: llm.llm_id }, voice_id: voiceId, language: "en-GB" });
  const { error } = await db.from("voice_setup").insert({ key: "main", agent_id: agent.agent_id, llm_id: llm.llm_id });
  if (error) throw new Error(`Saving the phone assistant failed: ${(error as { message: string }).message}`);
  return agent.agent_id;
}

export type CallSetup = { agentId: string; voiceId: string; prompt: string; greeting: string; tools: unknown[]; keywords: string[]; timezone: string; from: string | null; to: string };

/** Tell Retell a call is coming. The returned ID is the address the call is sent to. */
export async function registerCall(c: CallSetup): Promise<string> {
  const { call_id } = await retell<{ call_id: string }>("POST", "/v2/register-phone-call", {
    agent_id: c.agentId,
    direction: "inbound",
    ...(c.from ? { from_number: c.from } : {}),
    to_number: c.to,
    agent_override: {
      agent: {
        voice_id: c.voiceId,
        language: "en-GB",
        timezone: c.timezone,
        webhook_url: `${env.appUrl().replace(/\/$/, "")}/api/voice/events`,
        webhook_events: ["call_ended", "call_analyzed"],
        max_call_duration_ms: MAX_CALL_MS,
        end_call_after_silence_ms: 25_000,
        reminder_trigger_ms: 8_000,
        // The words are kept in BoshUp!; Retell deletes its copy and the recording after a week.
        data_storage_setting: "everything",
        data_storage_retention_days: 7,
        opt_in_signed_url: true,
        boosted_keywords: c.keywords,
        stt_mode: "accurate",
      },
      retell_llm: { general_prompt: c.prompt, begin_message: c.greeting, start_speaker: "agent", general_tools: c.tools, model_config: { type: "cascading", primary: { model: model() }, temperature: 0 } },
    },
  });
  if (!/^[\w-]+$/.test(call_id ?? "")) throw new Error("Retell gave no call ID");
  return call_id;
}

export type RetellCall = {
  call_id: string;
  call_status?: string;
  duration_ms?: number;
  disconnection_reason?: string;
  transcript_object?: { role: string; content: string }[];
  transcript_with_tool_calls?: { role: string; content?: string }[];
  call_analysis?: { call_summary?: string };
};

export const getCall = (id: string) => retell<RetellCall>("GET", `/v2/get-call/${encodeURIComponent(id)}`);
