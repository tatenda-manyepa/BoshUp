import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Meta signs every webhook with the app secret (X-Hub-Signature-256).
 * Anything that fails this check is not from Meta and is ignored.
 */
export function verifySignature(rawBody: string, header: string | null, appSecret: string): boolean {
  if (!header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");
  const given = header.slice("sha256=".length);
  if (given.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(given, "hex"), Buffer.from(expected, "hex"));
}
