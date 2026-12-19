"use client";
import { useState } from "react";
import { AssistantAvatar, AvatarPicker, NameIdea } from "@/components/assistant-avatar";
import { AVATARS, DEFAULT_AVATAR } from "@/lib/avatars";

/** Sign-up: meet Jo, keep her, or pick your own face and name. */
export function AssistantStep({
  name,
  avatar,
  onChange,
}: {
  name: string;
  avatar: string;
  onChange: (next: { name: string; avatar: string }) => void;
}) {
  const [custom, setCustom] = useState(avatar !== DEFAULT_AVATAR || name !== "Jo");
  const shown = name.trim() || "Jo";

  function keepJo() {
    setCustom(false);
    onChange({ name: "Jo", avatar: DEFAULT_AVATAR });
  }

  function pick(id: string, suggested: string) {
    // The name follows the face until they type one of their own.
    const current = AVATARS.find((a) => a.id === avatar)?.suggestedName;
    const followName = id !== "initial" && (!name.trim() || name.trim() === current);
    onChange({ avatar: id, name: followName ? suggested : name });
  }

  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-sun-600">Last bit, the fun bit</p>
      <h2 className="h1 mt-1 text-2xl">Meet your assistant</h2>
      <p className="mt-1 text-sm text-muted">
        They answer your customers on WhatsApp, day and night, and help you in the app. Keep Jo, or make them your own.
      </p>

      {/* Live preview: changes as they pick. */}
      <div className="mt-5 overflow-hidden rounded-[22px] bg-brand-700 p-5 text-white shadow-[0_30px_60px_-30px_rgba(6,15,31,0.7)]">
        <div className="flex items-center gap-4">
          <span key={avatar} className="relative animate-pop">
            <AssistantAvatar avatar={avatar} name={shown} className="h-20 w-20 text-3xl ring-4 ring-sun-500" />
            <span className="absolute bottom-1 right-1 h-4 w-4 rounded-full border-2 border-brand-700 bg-green-500" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p key={shown} className="animate-rise truncate font-display text-2xl font-extrabold tracking-[-0.02em]">
              Hi, I&apos;m <span className="text-sun-500">{shown}</span>!
            </p>
            <p className="text-sm text-white/70">Your assistant · replies instantly</p>
          </div>
        </div>

        <div className="mt-5 space-y-2 text-sm" aria-hidden="true">
          <p className="ml-auto w-fit max-w-[80%] rounded-2xl rounded-br-md bg-white/10 px-3.5 py-2">Hiya, can you fit me in on Thursday?</p>
          <p className="w-fit max-w-[85%] rounded-2xl rounded-bl-md bg-white px-3.5 py-2 text-ink">
            Hi, it&apos;s {shown}! I&apos;ve got 10am or 2pm free on Thursday. Which suits you best? 😊
          </p>
        </div>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <button type="button" onClick={keepJo} aria-pressed={!custom} className={`choice text-left ${!custom ? "choice-on" : ""}`}>
          <span className="flex items-center gap-3">
            <AssistantAvatar avatar={DEFAULT_AVATAR} name="Jo" className="h-10 w-10 text-sm" />
            <span>
              <span className="block font-semibold">Keep Jo</span>
              <span className="block text-sm text-muted">Ready to go. Most people start here.</span>
            </span>
          </span>
        </button>
        <button type="button" onClick={() => setCustom(true)} aria-pressed={custom} className={`choice text-left ${custom ? "choice-on" : ""}`}>
          <span className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-sun-500 font-display text-lg font-extrabold text-ink" aria-hidden="true">
              ✦
            </span>
            <span>
              <span className="block font-semibold">Choose my own</span>
              <span className="block text-sm text-muted">Pick any face and call them whatever you like.</span>
            </span>
          </span>
        </button>
      </div>

      {custom && (
        <div className="mt-4 animate-rise rounded-[18px] border border-line bg-white p-4">
          <p className="text-sm font-semibold">Pick a face</p>
          <div className="mt-3">
            <AvatarPicker value={avatar} onChange={pick} name={shown} />
          </div>
          <label className="mt-4 block text-sm font-semibold">
            Call them anything you like
            <input
              className="input mt-1 font-normal"
              value={name}
              maxLength={20}
              placeholder="Type any name, e.g. Bea, Marcus, Nana"
              onChange={(e) => onChange({ avatar, name: e.target.value })}
            />
          </label>
          <NameIdea avatar={avatar} name={name} onUse={(n) => onChange({ avatar, name: n })} />
          <p className="hint mt-2">Each face comes with a name idea, but it&apos;s your call. Only you see the face, in the app. Customers see your WhatsApp profile photo. You can change all this later in Settings.</p>
        </div>
      )}
    </div>
  );
}
