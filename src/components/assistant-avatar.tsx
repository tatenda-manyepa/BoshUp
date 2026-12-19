"use client";
import { AVATARS, avatarSrc } from "@/lib/avatars";

/** The assistant's face, with the first letter of its name underneath in case the picture doesn't load. */
export function AssistantAvatar({ avatar, name = "Jo", className = "" }: { avatar?: string | null; name?: string; className?: string }) {
  const src = avatarSrc(avatar);
  return (
    <span className={`relative grid shrink-0 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-sun-500 to-sun-600 font-display font-extrabold text-ink ${className}`} aria-hidden="true">
      {(name.trim() || "J").slice(0, 1).toUpperCase()}
      {src && (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={src} src={src} alt="" className="absolute inset-0 h-full w-full object-cover" onError={(e) => e.currentTarget.remove()} />
      )}
    </span>
  );
}

/**
 * Pick a face. Works inside a plain form (posts `agent_avatar`) or controlled
 * (onChange), e.g. in the setup wizard.
 */
export function AvatarPicker({ value, onChange, name = "Jo" }: { value: string; onChange: (id: string, suggestedName: string) => void; name?: string }) {
  return (
    <div role="radiogroup" aria-label="Your assistant's face" className="flex flex-wrap gap-3">
      {AVATARS.map((a) => {
        const on = a.id === value;
        return (
          <button
            key={a.id}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={a.id === "initial" ? "No face, just the first letter" : `Face ${a.suggestedName}`}
            onClick={() => onChange(a.id, a.suggestedName)}
            className={`rounded-full p-1 transition duration-300 ease-out hover:-translate-y-0.5 ${on ? "bg-sun-500 shadow-[0_10px_20px_-10px_rgba(13,33,61,0.6)]" : "bg-transparent"}`}
          >
            <AssistantAvatar avatar={a.id} name={name} className="h-14 w-14 text-xl ring-2 ring-white" />
          </button>
        );
      })}
    </div>
  );
}

/** A one-tap name idea for the picked face, shown only when it differs from the current name. */
export function NameIdea({ avatar, name, onUse }: { avatar: string; name: string; onUse: (name: string) => void }) {
  const idea = AVATARS.find((a) => a.id === avatar && a.id !== "initial")?.suggestedName;
  if (!idea || idea === name.trim()) return null;
  return (
    <button
      key={idea}
      type="button"
      onClick={() => onUse(idea)}
      className="mt-2 inline-flex animate-rise items-center gap-1.5 rounded-full border border-sun-500 bg-sun-50 px-3 py-1 text-xs font-semibold text-ink transition duration-200 ease-out hover:-translate-y-0.5"
    >
      <span aria-hidden="true">✦</span> Name idea: use &ldquo;{idea}&rdquo;
    </button>
  );
}
