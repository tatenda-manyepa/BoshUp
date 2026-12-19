import { describe, expect, it } from "vitest";
import { AVATARS, avatarSrc, isAvatarId } from "./avatars";

describe("assistant avatars", () => {
  it("defaults to Jo's photo for missing or unknown choices", () => {
    expect(avatarSrc(null)).toBe("/jo.jpg");
    expect(avatarSrc("nobody")).toBe("/jo.jpg");
  });
  it("gives no picture for the initial-only choice", () => {
    expect(avatarSrc("initial")).toBeNull();
  });
  it("only accepts listed ids that the database check allows", () => {
    expect(isAvatarId("kofi")).toBe(true);
    expect(isAvatarId("../x")).toBe(false);
    for (const a of AVATARS) expect(a.id).toMatch(/^[a-z0-9-]{1,20}$/);
  });
});
