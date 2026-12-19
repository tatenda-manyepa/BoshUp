/** The faces an owner can pick for their assistant (photos in public/avatars). Only the owner sees it, in the app. */
export type Avatar = { id: string; src: string | null; suggestedName: string };

export const DEFAULT_AVATAR = "jo";

export const AVATARS: Avatar[] = [
  { id: "jo", src: "/jo.jpg", suggestedName: "Jo" },
  { id: "amara", src: "/avatars/amara.jpg", suggestedName: "Amara" },
  { id: "kofi", src: "/avatars/kofi.jpg", suggestedName: "Kofi" },
  { id: "priya", src: "/avatars/priya.jpg", suggestedName: "Priya" },
  { id: "dev", src: "/avatars/dev.jpg", suggestedName: "Dev" },
  { id: "ellie", src: "/avatars/ellie.jpg", suggestedName: "Ellie" },
  { id: "aisha", src: "/avatars/aisha.jpg", suggestedName: "Aisha" },
  { id: "tom", src: "/avatars/tom.jpg", suggestedName: "Tom" },
  // Gardener photo to come.
  // No face: just the first letter of the assistant's name.
  { id: "initial", src: null, suggestedName: "Jo" },
];

export function isAvatarId(id: unknown): id is string {
  return typeof id === "string" && AVATARS.some((a) => a.id === id);
}

/** The picture for a saved choice; unknown or missing falls back to Jo's photo. */
export function avatarSrc(id: string | null | undefined): string | null {
  const found = AVATARS.find((a) => a.id === id) ?? AVATARS[0];
  return found.src;
}
