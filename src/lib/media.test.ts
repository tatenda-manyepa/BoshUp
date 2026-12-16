import { describe, expect, it } from "vitest";
import { claudeCanSee, extensionFor, mediaPath, storedMedia } from "./media";

describe("media", () => {
  it("files media under the business, then the chat", () => {
    expect(mediaPath("biz", "conv", "wamid.HBg/LM==", "image/jpeg")).toBe("biz/conv/wamid.HBg_LM==.jpg");
    expect(mediaPath("biz", "conv", "w1", "audio/ogg; codecs=opus")).toBe("biz/conv/w1.ogg");
  });
  it("falls back to the file name's extension", () => {
    expect(extensionFor("application/vnd.ms-excel", "quote.xls")).toBe("xls");
    expect(extensionFor("application/x-unknown")).toBe("bin");
  });
  it("knows which images Claude can see", () => {
    expect(claudeCanSee("image/jpeg")).toBe(true);
    expect(claudeCanSee("image/heic")).toBe(false);
  });
  it("reads stored media from a message's meta", () => {
    expect(storedMedia({ media: { kind: "image", path: "a/b/c.jpg", mime: "image/jpeg", size: 1 } })?.path).toBe("a/b/c.jpg");
    expect(storedMedia({ type: "text" })).toBeNull();
  });
});
