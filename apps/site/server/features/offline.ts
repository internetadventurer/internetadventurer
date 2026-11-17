/**
 * Offline mode: Internet Adventurer stays up, read-only, when its dependencies are down.
 *
 * Like a ship's log kept in a second, fireproof locker: every successful API read is also written (at most every few
 * hours per page and viewer) to a durable cache in Cloudflare R2. When the database stops answering, each server
 * notices on the first failed query, trips a short circuit breaker, and from then on answers reads straight from that
 * cache, with the time it was saved, while writes get a clear "read-only for now" answer. When the database is back,
 * the breaker closes on its own after 20 seconds and the next read refreshes the cache.
 *
 * Who you are must survive the outage too: sessions live in Postgres, so on every normal sign-in check the server also
 * sets a signed `ia_offline` cookie (HMAC with BETTER_AUTH_SECRET, 30 days). It is only ever read while the database
 * is down; when the database is up, the real session decides, and a revoked session clears the cookie.
 *
 * The rest of the stack already degrades on its own: map tiles fall back to self-hosted Protomaps on R2, public pages
 * to the deploy-time snapshot, Foursquare outages to disaster mode, and the browser keeps its own offline copy.
 */
import { createHmac, createHash, timingSafeEqual } from "node:crypto";
import type { Context } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { env } from "../env.js";
import * as storage from "./storage.js";
import { count, effectsNow } from "./costs.js";
import type { Member } from "../auth.js";

const PREFIX = "cache/offline/v1/";
const COOKIE = "ia_offline";
const MAX_BYTES = 4_000_000;

// ------------------------------------------------------------------------------------------- the breaker ---
let downUntil = 0, downSince = 0;
/** Postgres (or the network to it) isn't answering: a connection error, an admin shutdown, too many clients. */
export function isDbError(err: unknown): boolean {
  const e = err as any;
  const code = String(e?.code ?? "");   // pg sets it on the error itself; a failed fetch to another service hides it in .cause
  return /^(ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|57P01|57P03|53300|08\d{3})$/.test(code)
    || /Connection terminated|timeout exceeded when trying to connect|database system is (starting up|shutting down)/i.test(String(e?.message ?? ""));
}
export function markDown() { if (!downSince || Date.now() > downUntil + 60_000) downSince = Date.now(); downUntil = Date.now() + 20_000; }
export const isDown = () => Date.now() < downUntil;
export const status = () => ({ offline: isDown(), since: isDown() ? Math.floor(downSince / 1000) : null });
/** @public (tests) */
export const reset = () => { downUntil = 0; downSince = 0; written.clear(); memory.clear(); };

/** Delete a member's offline copies (with their account). */
export async function dropMember(uid: string) {
  for (const k of [...memory.keys()]) if (k.startsWith(`${PREFIX}${uid}/`)) memory.delete(k);
  if (storage.configured()) await storage.delPrefix(`${PREFIX}${uid}/`);
}

// ------------------------------------------------------------------------------------- durable cache (R2) ---
const memory = new Map<string, string>();   // stands in for R2 where it isn't configured (local development)
const written = new Map<string, number>();  // key → when this server last saved it
const keyFor = (scope: string, url: URL) =>
  `${PREFIX}${scope}/${createHash("sha256").update(url.pathname + url.search).digest("hex").slice(0, 40)}.json`;
const every = () => (effectsNow().cacheScale > 1 ? 24 : 6) * 3600_000;   // low-cost modes write less often

/** Keep a copy of a successful read (throttled per page and viewer). */
export async function remember(scope: string, url: URL, body: string, type: string) {
  if (body.length > MAX_BYTES) return;
  const key = keyFor(scope, url);
  if (Date.now() - (written.get(key) ?? 0) < every()) return;
  written.set(key, Date.now());
  if (written.size > 5000) written.delete(written.keys().next().value!);
  const doc = JSON.stringify({ at: Math.floor(Date.now() / 1000), path: url.pathname + url.search, type, body });
  if (!storage.configured()) { memory.set(key, doc); return; }
  await storage.put(key, doc, "application/json").catch((e) => { written.delete(key); console.warn("offline cache write skipped:", e?.message ?? e); });
}
/** The saved copy of a read, if there is one. */
export async function recall(scope: string, url: URL): Promise<{ at: number; type: string; body: string } | null> {
  const key = keyFor(scope, url);
  const doc = storage.configured() ? await storage.get(key).then((r) => r?.text() ?? null).catch(() => null) : memory.get(key) ?? null;
  if (!doc) return null;
  try { return JSON.parse(doc); } catch { return null; }
}
/** Answer from the saved copy, marked so the app can say it's showing saved data. */
export function serve(hit: { at: number; type: string; body: string }) {
  count("offline_hits");
  return new Response(hit.body, { status: 200, headers: { "Content-Type": hit.type || "application/json", "Cache-Control": "private, no-store",
    "X-IA-Offline": new Date(hit.at * 1000).toISOString() } });
}
/** How much is saved, for Admin › Data and `ia offline status`. */
export async function summary() {
  if (!storage.configured()) return { store: "memory (R2 not configured)", objects: memory.size, bytes: [...memory.values()].reduce((a, v) => a + v.length, 0), newest: null, ...status() };
  const items = await storage.list(PREFIX).catch(() => [] as { key: string; size: number }[]);
  return { store: "Cloudflare R2", objects: items.length, bytes: items.reduce((a, i) => a + i.size, 0), newest: null, ...status() };
}

// ---------------------------------------------------------------------------------- identity in an outage ---
const secret = () => env("BETTER_AUTH_SECRET") ?? "";
const sign = (payload: string) => createHmac("sha256", `ia-offline:${secret()}`).update(payload).digest("base64url");
type Who = Pick<Member, "id" | "name" | "role" | "banned" | "image"> & { handle?: string | null };
/** Refresh the signed identity cookie (once a day) while the real session is known good. */
export function keep(c: Context, u: Member) {
  if (!secret()) return;
  const cur = read(c);
  if (cur && cur.id === u.id && cur.role === u.role && Boolean(cur.banned) === Boolean(u.banned) && Date.now() / 1000 - cur.iat < 86400) return;
  const who: Who & { iat: number; exp: number } = { id: u.id, name: u.name, role: u.role, banned: u.banned, image: u.image, handle: (u as any).handle ?? null,
    iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 30 * 86400 };
  const payload = Buffer.from(JSON.stringify(who)).toString("base64url");
  setCookie(c, COOKIE, `${payload}.${sign(payload)}`, { path: "/", httpOnly: true, secure: true, sameSite: "Lax", maxAge: 30 * 86400 });
}
function read(c: Context): (Who & { iat: number; exp: number }) | null {
  const v = getCookie(c, COOKIE);
  if (!v || !secret()) return null;
  const [payload, mac] = v.split(".");
  if (!payload || !mac) return null;
  const want = Buffer.from(sign(payload)), got = Buffer.from(mac);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try { const w = JSON.parse(Buffer.from(payload, "base64url").toString()); return w.exp * 1000 > Date.now() ? w : null; } catch { return null; }
}
/** Who this is, from the signed cookie: only consulted while the database is down. */
export const identity = (c: Context) => read(c) as unknown as Member | null;
export const forget = (c: Context) => { if (getCookie(c, COOKIE)) deleteCookie(c, COOKIE, { path: "/" }); };
