"use client";
import { useState } from "react";
import { AssistantAvatar, AvatarPicker, NameIdea } from "@/components/assistant-avatar";
import { AVATARS, DEFAULT_AVATAR, isAvatarId } from "@/lib/avatars";

/** Settings: the assistant's name and face, posted as agent_name and agent_avatar. */
export function AssistantFields({ name: savedName, avatar: savedAvatar }: { name: string; avatar: string }) {
  const [name, setName] = useState(savedName);
  // A face that has since been retired falls back to Jo, so saving still works.
  const [avatar, setAvatar] = useState(isAvatarId(savedAvatar) ? savedAvatar : DEFAULT_AVATAR);

  function pick(id: string, suggested: string) {
    // If they haven't made up their own name, the name follows the face.
    const current = AVATARS.find((a) => a.id === avatar)?.suggestedName;
    if (id !== "initial" && (!name.trim() || name.trim() === current || name.trim() === "Jo")) setName(suggested);
    setAvatar(id);
  }

  return (
    <div className="grid gap-3 sm:col-span-2">
      <div className="flex items-start gap-4">
        <AssistantAvatar avatar={avatar} name={name} className="h-16 w-16 text-2xl" />
        <label className="flex-1 text-sm">
          Your assistant&apos;s name
          <input name="agent_name" value={name} onChange={(e) => setName(e.target.value)} className="input mt-1" maxLength={20} required />
          <span className="hint">Call them anything you like. Each face comes with a name idea you can use or ignore.</span>
        </label>
      </div>
      <input type="hidden" name="agent_avatar" value={avatar} />
      <div>
        <p className="text-sm">Choose a face</p>
        <div className="mt-2">
          <AvatarPicker value={avatar} onChange={pick} name={name} />
        </div>
        <NameIdea avatar={avatar} name={name} onUse={setName} />
        <span className="hint mt-2 block">Only you see this, in the app. Customers see your WhatsApp profile photo.</span>
      </div>
    </div>
  );
}
