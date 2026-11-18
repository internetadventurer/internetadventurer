/** Secrets we must keep but never show (members' signing keys, their photo-library API keys): AES-256-GCM under a key
 * derived from BETTER_AUTH_SECRET, with a purpose label so one kind of secret can't be swapped for another. */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { env } from "../env.js";

const key = (purpose: string) => createHash("sha256").update(`ia-${purpose}:${env("BETTER_AUTH_SECRET") ?? ""}`).digest();
export function seal(purpose: string, text: string) {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key(purpose), iv);
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString("base64url")).join(".");
}
export function unseal(purpose: string, sealed: string) {
  const [iv, tag, body] = sealed.split(".").map((s) => Buffer.from(s, "base64url"));
  const d = createDecipheriv("aes-256-gcm", key(purpose), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(body), d.final()]).toString("utf8");
}
