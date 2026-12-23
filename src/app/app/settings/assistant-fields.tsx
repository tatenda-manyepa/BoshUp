"use client";
import { useState } from "react";
import { AssistantAvatar, AvatarPicker } from "@/components/assistant-avatar";
import { DEFAULT_AVATAR, isAvatarId } from "@/lib/avatars";

/** Settings: the assistant's name and face, posted as agent_name and agent_avatar. */
export function AssistantFields({ name: savedName, avatar: savedAvatar }: { name: string; avatar: string }) {
  const [name, setName] = useState(savedName);
  // A face that has since been retired falls back to Jo, so saving still works.
  const [avatar, setAvatar] = useState(isAvatarId(savedAvatar) ? savedAvatar : DEFAULT_AVATAR);

  function pick(id: string, suggested: string) {
    // Tapping a face puts its name in the box; they can type over it.
    if (id !== "initial") setName(suggested);
    setAvatar(id);
  }

  return (
    <div className="grid gap-3 sm:col-span-2">
      <div className="flex items-start gap-4">
        <AssistantAvatar avatar={avatar} name={name} className="h-16 w-16 text-2xl" alive />
        <label className="flex-1 text-sm">
          Your assistant&apos;s name, or choose your own
          <input name="agent_name" value={name} onChange={(e) => setName(e.target.value)} className="input mt-1" maxLength={20} required />
        </label>
      </div>
      <input type="hidden" name="agent_avatar" value={avatar} />
      <div>
        <p className="text-sm">Choose a face</p>
        <div className="mt-2">
          <AvatarPicker value={avatar} onChange={pick} name={name} />
        </div>
        <span className="hint mt-2 block">Only you see this, in the app. Customers see your WhatsApp profile photo.</span>
      </div>
    </div>
  );
}
