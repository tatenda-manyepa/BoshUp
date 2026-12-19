/** The faces an owner can pick for their assistant. Only the owner sees it, in the app. */
export type Avatar = { id: string; src: string | null; suggestedName: string };

export const DEFAULT_AVATAR = "jo";

export const AVATARS: Avatar[] = [
  { id: "jo", src: "/jo.jpg", suggestedName: "Jo" },
  { id: "sam", src: "/avatars/sam.svg", suggestedName: "Sam" },
  { id: "amara", src: "/avatars/amara.svg", suggestedName: "Amara" },
  { id: "kofi", src: "/avatars/kofi.svg", suggestedName: "Kofi" },
  { id: "priya", src: "/avatars/priya.svg", suggestedName: "Priya" },
  { id: "dev", src: "/avatars/dev.svg", suggestedName: "Dev" },
  { id: "ellie", src: "/avatars/ellie.svg", suggestedName: "Ellie" },
  { id: "aisha", src: "/avatars/aisha.svg", suggestedName: "Aisha" },
  { id: "frank", src: "/avatars/frank.svg", suggestedName: "Frank" },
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
