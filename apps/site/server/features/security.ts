/**
 * Rate limits, abuse detection and blocks. Volumetric limits live at the edge (Vercel Firewall rules); here are the
 * limits that need to know who you are or what you're doing: sign-in attempts, game answers, exports and other writes.
 *
 * Counters are fixed windows in Postgres (one upsert per limited request). Going over a limit answers 429 with
 * Retry-After and records an event; five of those from one address within an hour, or ten failed sign-ins in fifteen
 * minutes, block the address for 15 minutes, doubling on every repeat within a day (up to 24 hours). The administrator
 * sees every event and block in Admin → Security and can block or unblock by hand. Administrators are never blocked.
 */
import { sql } from "drizzle-orm";
import { setting } from "../config.js";
import { db, queryOne, queryRows } from "../db/client.js";

const now = () => Math.floor(Date.now() / 1000);
/** The rate-limit scale setting multiplies every limit (tests run with generous limits; the prerender overrides it to 0, which turns them off). */
const scale = () => setting<number>("limits.rate_limit_scale");

export type Rule = { name: string; limit: number; window: number; by: "ip" | "actor"; match: (method: string, path: string) => boolean };
const write = (m: string) => m !== "GET" && m !== "HEAD" && m !== "OPTIONS";
export const RULES: Rule[] = [
  { name: "sign-in", limit: 20, window: 60, by: "ip", match: (_m, p) => p.startsWith("/api/authentication/") },
  { name: "sign-in-hour", limit: 150, window: 3600, by: "ip", match: (_m, p) => p.startsWith("/api/authentication/") },
  { name: "magic-link", limit: 5, window: 900, by: "ip", match: (m, p) => write(m) && p.startsWith("/api/authentication/sign-in/magic-link") },
  { name: "game-answers", limit: 90, window: 60, by: "actor", match: (m, p) => write(m) && p.startsWith("/api/v1/public/games/") },
  { name: "game-new", limit: 30, window: 600, by: "actor", match: (m, p) => write(m) && /^\/api\/v1\/public\/games\/(practice|rooms|challenges|hl\/start)$/.test(p) },
  { name: "public-reads", limit: 240, window: 60, by: "ip", match: (m, p) => !write(m) && (p.startsWith("/api/v1/public/") || p.startsWith("/api/v1/community")) },
  { name: "search", limit: 90, window: 60, by: "actor", match: (_m, p) => p === "/api/v1/search" },
  { name: "exports", limit: 40, window: 300, by: "actor", match: (_m, p) => /\/export\.[a-z]+$/.test(p) || p.startsWith("/api/v1/account/export") },
  { name: "csp-reports", limit: 60, window: 60, by: "ip", match: (m, p) => write(m) && p === "/api/v1/security/csp" },
  { name: "writes", limit: 120, window: 60, by: "actor", match: (m, p) => write(m) && p.startsWith("/api/") && !p.startsWith("/api/v1/vercel/") && !p.startsWith("/api/authentication/") },
];

/** The caller's address as Vercel sees it (the first hop of X-Forwarded-For), or "local" in development and tests. */
export function ipOf(h: (name: string) => string | undefined): string {
  const ip = h("x-real-ip") ?? h("x-vercel-forwarded-for")?.split(",")[0] ?? h("x-forwarded-for")?.split(",")[0];
  return (ip ?? "local").trim().slice(0, 64) || "local";
}

export async function event(kind: string, ip: string | null, userId: string | null, path: string | null, detail?: string) {
  await db().execute(sql`insert into security_events(at, kind, ip, user_id, path, detail)
    values (${now()}, ${kind}, ${ip}, ${userId}, ${path?.slice(0, 200) ?? null}, ${detail?.slice(0, 500) ?? null})`).catch(() => {});
}

// active blocks, refreshed every 10 s per instance (one small query), so checking costs nothing on most requests
let blocks: { at: number; map: Map<string, { until: number | null; reason: string }> } = { at: 0, map: new Map() };
async function activeBlocks() {
  if (Date.now() - blocks.at < 10_000) return blocks.map;
  const rows = await queryRows(db(), sql`select kind, value, until, reason from security_blocks where until is null or until > ${now()}`).catch(() => []);
  blocks = { at: Date.now(), map: new Map(rows.map((r) => [`${r.kind}:${r.value}`, { until: r.until == null ? null : Number(r.until), reason: r.reason }])) };
  return blocks.map;
}
/** @public (tests) */
export const forgetBlocks = () => { blocks = { at: 0, map: new Map() }; };

/** Is this caller blocked? Returns seconds left (null = until lifted) and why. */
export async function blocked(ip: string, userId: string | null) {
  const m = await activeBlocks();
  const hit = m.get(`ip:${ip}`) ?? (userId ? m.get(`user:${userId}`) : undefined);
  return hit ? { retry: hit.until ? Math.max(1, hit.until - now()) : null, reason: hit.reason } : null;
}

/** Count this request against every rule it matches; the first one over its limit wins. */
export async function check(method: string, path: string, ip: string, userId: string | null) {
  const rules = RULES.filter((r) => r.match(method, path));
  if (!rules.length || scale() === 0) return null;
  const t = now();
  for (const r of rules) {
    const key = `${r.name}:${r.by === "actor" && userId ? `u:${userId}` : `ip:${ip}`}`;
    const win = t - (t % r.window);
    const limit = Math.max(1, Math.round(r.limit * scale()));
    const row = await queryOne(db(), sql`insert into rate_hits(k, win, n) values (${key}, ${win}, 1)
      on conflict (k, win) do update set n = rate_hits.n + 1 returning n`);
    if (row.n > limit) {
      if (row.n === limit + 1) await strike(ip, userId, path, `${r.name}: over ${r.limit} in ${r.window}s`);
      return { rule: r.name, retry: win + r.window - t };
    }
  }
  return null;
}

/** A rate-limit hit: recorded, and repeated hits from one address block it for a while. */
async function strike(ip: string, userId: string | null, path: string, detail: string) {
  await event("rate_limited", ip, userId, path, detail);
  if (ip === "local") return;
  const { n } = await queryOne(db(), sql`select count(*)::int n from security_events where ip = ${ip} and kind = 'rate_limited' and at > ${now() - 3600}`);
  if (n >= 5) await autoBlock(ip, "Too many requests, repeatedly");
}
/** A failed sign-in: ten from one address within fifteen minutes block it. */
export async function failedSignIn(ip: string, path: string, detail: string) {
  await event("sign_in_failed", ip, null, path, detail);
  if (ip === "local") return;
  const { n } = await queryOne(db(), sql`select count(*)::int n from security_events where ip = ${ip} and kind = 'sign_in_failed' and at > ${now() - 900}`);
  if (n >= 10) await autoBlock(ip, "Too many failed sign-ins");
}
async function autoBlock(ip: string, reason: string) {
  const { n } = await queryOne(db(), sql`select count(*)::int n from security_events where ip = ${ip} and kind = 'auto_block' and at > ${now() - 86400}`);
  const minutes = Math.min(24 * 60, 15 * 2 ** n);
  const res = await db().execute(sql`insert into security_blocks(kind, value, until, reason, auto, created_at) values ('ip', ${ip}, ${now() + minutes * 60}, ${reason}, true, ${now()})
    on conflict (kind, value) do update set until = excluded.until, reason = excluded.reason, created_at = excluded.created_at
    where security_blocks.auto and (security_blocks.until is not null and security_blocks.until < excluded.until)`);
  if (res.rowCount) { await event("auto_block", ip, null, null, `${reason}: ${minutes} min`); forgetBlocks(); }
}

/** Something odd but not over a limit (e.g. answers faster than a person can click). */
export const suspicious = (ip: string, userId: string | null, path: string, detail: string) => event("suspicious", ip, userId, path, detail);

// ------------------------------------------------------------------------------------------------ admin ---
export async function overview() {
  const t = now();
  const [counts, recent, active, top] = await Promise.all([
    queryRows(db(), sql`select kind, count(*)::int n from security_events where at > ${t - 86400} group by kind order by n desc`),
    queryRows(db(), sql`select e.id, e.at, e.kind, e.ip, e.path, e.detail, e.user_id, u.name, u.handle from security_events e
      left join "user" u on u.id = e.user_id order by e.at desc, e.id desc limit 200`),
    queryRows(db(), sql`select b.kind, b.value, b.until, b.reason, b.auto, b.created_at, b.by, u.name from security_blocks b
      left join "user" u on b.kind = 'user' and u.id = b.value where b.until is null or b.until > ${t} order by b.created_at desc`),
    queryRows(db(), sql`select ip, count(*)::int n, max(at) last from security_events where at > ${t - 86400} and ip is not null
      group by ip order by n desc limit 10`),
  ]);
  return { now: t, last_24h: counts, events: recent, blocks: active, top_ips: top };
}
export async function block(kind: "ip" | "user", value: string, minutes: number | null, reason: string, by: string) {
  await db().execute(sql`insert into security_blocks(kind, value, until, reason, auto, created_at, by)
    values (${kind}, ${value}, ${minutes ? now() + minutes * 60 : null}, ${reason}, false, ${now()}, ${by})
    on conflict (kind, value) do update set until = excluded.until, reason = excluded.reason, auto = false, created_at = excluded.created_at, by = excluded.by`);
  await event("manual_block", kind === "ip" ? value : null, kind === "user" ? value : null, null, `${reason} (${minutes ? `${minutes} min` : "until lifted"})`);
  forgetBlocks();
}
export async function unblock(kind: "ip" | "user", value: string, by: string) {
  await db().execute(sql`delete from security_blocks where kind = ${kind} and value = ${value}`);
  await event("unblock", kind === "ip" ? value : null, kind === "user" ? value : null, null, `by ${by}`);
  forgetBlocks();
}
/** Old counters and events go (cron). */
export async function sweep() {
  await db().execute(sql`delete from rate_hits where win < ${now() - 2 * 86400}`);
  await db().execute(sql`delete from security_events where at < ${now() - 30 * 86400}`);
  await db().execute(sql`delete from security_blocks where until is not null and until < ${now() - 86400}`);
}
