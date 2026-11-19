/**
 * The contact page: a name, an email address to answer, a topic and a message, sent by email to the contact address
 * (Admin › Settings › Email; help@ the sending domain by default) with the visitor as reply-to. Nothing is stored here;
 * the message lives in that inbox. Five messages an hour from one address, counted against a hash of it, never the
 * address itself; a hidden field catches simple bots.
 */
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { db } from "../db/client.js";
import { contactMessage } from "./mailer.js";

export const TOPICS = ["A question", "My account", "Privacy or my data", "Something's broken", "A place or fact is wrong", "Press or partnership", "Something else"];
const bad = (m: string, s: 400 | 429 | 503 = 400) => new HTTPException(s, { message: m });
const str = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");

export async function send(b: Record<string, unknown>, from: { ip: string; handle: string | null }) {
  if (str(b.website, 200)) return { ok: true };   // the hidden field: a bot filled it in; say thanks, send nothing
  const name = str(b.name, 80), email = str(b.email, 200), message = str(b.message, 5000);
  const topic = TOPICS.includes(String(b.topic)) ? String(b.topic) : "Something else";
  const errors: Record<string, string> = {};
  if (!name) errors.name = "Tell us your name.";
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) errors.email = "An email address we can answer, like you@example.com.";
  if (message.length < 10) errors.message = "Write a little more, so we can help.";
  if (Object.keys(errors).length) throw bad(Object.values(errors)[0]);
  const who = createHash("sha256").update(`contact:${from.ip}`).digest("base64url").slice(0, 22);
  const hour = new Date().toISOString().slice(0, 13);
  const r = (await db().execute(sql`insert into service_quota(name, period, used) values (${`contact:${who}`}, ${hour}, 1)
    on conflict (name, period) do update set used = service_quota.used + 1 returning used`)).rows[0] as any;
  if (Number(r.used) > 5) throw bad("That's a lot of messages from here this hour. Try again later, or email us.", 429);
  const sent = await contactMessage({ name, email, topic, message, member: from.handle });
  if (!sent.sent) throw bad("We couldn't send that just now. Please email us instead.", 503);
  return { ok: true };
}
