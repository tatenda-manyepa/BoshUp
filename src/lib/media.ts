/**
 * Photos, voice notes, videos and documents customers send. The files live in
 * the private "message-media" storage bucket; the message's meta.media says
 * where. Kept free of server code so it can be unit tested.
 */
export const MEDIA_BUCKET = "message-media";

export type MediaKind = "image" | "audio" | "video" | "document";

export type StoredMedia = {
  kind: MediaKind;
  path: string;
  mime: string;
  size: number;
  filename?: string;
  /** True for voice notes recorded in WhatsApp (as opposed to audio files). */
  voice?: boolean;
};

const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "audio/ogg": "ogg",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/aac": "aac",
  "audio/amr": "amr",
  "video/mp4": "mp4",
  "video/3gpp": "3gp",
  "application/pdf": "pdf",
};

export function extensionFor(mime: string, filename?: string): string {
  const base = mime.split(";")[0].trim().toLowerCase();
  if (EXT[base]) return EXT[base];
  const fromName = filename?.match(/\.([a-z0-9]{1,8})$/i)?.[1];
  return fromName ? fromName.toLowerCase() : "bin";
}

/** <business>/<conversation>/<WhatsApp message id>.<ext>: the first folder is what storage access checks. */
export function mediaPath(businessId: string, conversationId: string, messageId: string, mime: string, filename?: string): string {
  const safeId = messageId.replace(/[^A-Za-z0-9_.=-]/g, "_");
  return `${businessId}/${conversationId}/${safeId}.${extensionFor(mime, filename)}`;
}

/** Image types Claude can look at. */
export function claudeCanSee(mime: string): boolean {
  return ["image/jpeg", "image/png", "image/gif", "image/webp"].includes(mime.split(";")[0].trim().toLowerCase());
}

export function storedMedia(meta: Record<string, unknown> | null | undefined): StoredMedia | null {
  const m = meta?.media as StoredMedia | undefined;
  return m && typeof m.path === "string" && typeof m.kind === "string" ? m : null;
}
