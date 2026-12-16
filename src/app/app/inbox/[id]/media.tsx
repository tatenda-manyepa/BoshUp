import type { StoredMedia } from "@/lib/media";

const src = (path: string, download = false) => `/api/media?path=${encodeURIComponent(path)}${download ? "&download=1" : ""}`;

/** A photo, voice note, video or document a customer sent, shown in the chat. */
export function MediaBubble({ media }: { media: StoredMedia }) {
  if (media.kind === "image") {
    return (
      <a href={src(media.path)} target="_blank" rel="noopener" className="group block overflow-hidden rounded-xl">
        {/* eslint-disable-next-line @next/next/no-img-element -- private, signed storage link */}
        <img src={src(media.path)} alt="Photo from the customer" loading="lazy" className="max-h-72 w-auto rounded-xl transition duration-500 group-hover:scale-[1.02]" />
      </a>
    );
  }
  if (media.kind === "audio") {
    return (
      <div>
        <p className="mb-1 text-xs font-semibold">{media.voice ? "Voice note" : "Audio"}</p>
        <audio controls preload="metadata" src={src(media.path)} className="w-64 max-w-full" />
      </div>
    );
  }
  if (media.kind === "video") {
    return <video controls preload="metadata" src={src(media.path)} className="max-h-72 rounded-xl" />;
  }
  return (
    <a href={src(media.path, true)} className="inline-flex items-center gap-2 rounded-xl bg-white/70 px-3 py-2 font-semibold underline decoration-sun-500 decoration-2 underline-offset-4">
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M14 3H6v18h12V7zM14 3v4h4" />
      </svg>
      {media.filename ?? "Document"}
    </a>
  );
}

/** "[Sent a photo with the caption: the leak]" → "the leak"; other placeholders → nothing. */
export function captionFrom(body: string): string | null {
  if (!body.startsWith("[")) return body || null;
  return /caption: ([\s\S]*)\]$/.exec(body)?.[1] ?? null;
}
