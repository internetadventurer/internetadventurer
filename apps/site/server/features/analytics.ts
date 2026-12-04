/**
 * First-party, anonymous product analytics for the administrator: how many page views each screen gets, the most common
 * page → page steps (UI flows), and the app's own runtime errors and slow routes.
 *
 * Like a turnstile counter, not a camera: we count passes per day and route, never who passed. No IP addresses, no
 * user ids, no cookies; only whether the viewer was signed in. Paths are reduced to their route pattern (/users/:handle)
 * so nothing identifying is stored. Browsers that send Do Not Track or Global Privacy Control are not counted at all.
 * Counts collect in memory and flush every 30 seconds with the cost meter, so a page view costs no extra database write.
 */
import { sql } from "drizzle-orm";
import { db, queryRows } from "../db/client.js";

type Kind = "view" | "step" | "error" | "slow" | "reader";
const pending = new Map<string, number>();
const day = () => new Date().toISOString().slice(0, 10);

/** The route a path belongs to: ids, handles and tokens become placeholders; unknown shapes are dropped. */
function route(path: unknown): string | null {
  if (typeof path !== "string" || !path.startsWith("/") || path.length > 200) return null;
  const p = path.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  const rules: [RegExp, string][] = [
    [/^\/(?:users|u)\/[^/]+$/, "/users/:handle"], [/^\/journey\/[^/]+$/, "/journey/:slug"], [/^\/place\/[^/]+$/, "/place/:slug"],
    [/^\/my-journeys\/[^/]+$/, "/my-journeys/:id"], [/^\/my-places\/[^/]+$/, "/my-places/:id"], [/^\/circles\/[^/]+$/, "/circles/:id"], [/^\/story\/compare\/[^/]+$/, "/story/compare/:handle"], [/^\/lists\/[^/]+$/, "/lists/:id"],
    [/^\/j\/[^/]+$/, "/j/:token"], [/^\/games\/room\/[^/]+$/, "/games/room/:code"], [/^\/games\/challenge\/[^/]+$/, "/games/challenge/:id"],
    [/^\/(admin|administration)\/[a-z-]+$/, p], [/^\/api\/v1\/.*$/, apiRoute(p)],
  ];
  for (const [re, out] of rules) if (re.test(p)) return out;
  return /^\/[a-z0-9-]*(\/[a-z0-9-]+)?$/.test(p) ? p : null;
}
/** API paths for error and latency counts: long ids and numbers become :id. */
function apiRoute(p: string) {
  return p.split("/").map((s) => (/^\d+$|^[0-9a-f-]{16,}$|^[A-Za-z0-9_-]{20,}$/.test(s) ? ":id" : s)).join("/");
}

function bump(kind: Kind, a: string, b = "", n = 1) {
  const k = `${kind}\u0000${a}\u0000${b}`;
  pending.set(k, (pending.get(k) ?? 0) + n);
  if (pending.size > 5000) void flush();   // a burst: flush early rather than grow
}

/** A page view from the browser beacon: the page, the page before it (same tab), and whether signed in. */
export function view(body: { path?: unknown; from?: unknown; member?: unknown }) {
  const to = route(body?.path);
  if (!to || to.startsWith("/api/")) return false;
  const who = body?.member ? "member" : "visitor";
  bump("view", to, who);
  const from = route(body?.from);
  if (from && from !== to && !from.startsWith("/api/")) bump("step", from, to);
  return true;
}
/**
 * What readers do on public pages, counted like page views (per day, never who): a story read to its end, a map
 * opened, moved or a pin clicked, the site a visit arrived from (its domain only), and whether this browser was here
 * in the last 30 days (worked out in the browser; only yes or no is sent). Also an error a page hit in the browser: only
 * its type (TypeError) and the page's route, never its message, which could hold someone's data.
 */
const READER = new Set(["story_end", "map_open", "map_pan", "pin_click", "referral", "returning", "client_error"]);
export function event(body: { name?: unknown; path?: unknown; detail?: unknown }) {
  const name = String(body?.name ?? "");
  if (!READER.has(name)) return false;
  let detail = "";
  if (name === "referral") {
    try { detail = new URL(String(body?.detail)).hostname.replace(/^www\./, "").toLowerCase().slice(0, 100); } catch { return false; }
  } else if (name === "client_error") {
    const r = route(body?.path), kind = /^[A-Za-z]{1,40}$/.test(String(body?.detail)) ? String(body.detail) : "Error";
    if (!r || r.startsWith("/api/")) return false;
    bump("error", r, `browser ${kind}`);
    return true;
  } else if (name === "returning") {
    if (body?.detail !== "yes" && body?.detail !== "no") return false;
    detail = String(body.detail);
  } else {
    const r = route(body?.path);
    if (!r || r.startsWith("/api/")) return false;
    detail = r;
  }
  bump("reader", name, detail);
  return true;
}

/** Server side: a 5xx, or a request slower than 2 s, on an API route. */
export function request(path: string, status: number, ms: number) {
  if (!path.startsWith("/api/")) return;
  const r = apiRoute(path);
  if (status >= 500) bump("error", r, String(status));
  if (ms > 2000) bump("slow", r);
}

export async function flush() {
  if (!pending.size) return;
  const rows = [...pending].map(([k, n]) => { const [kind, a, b] = k.split("\u0000"); return { day: day(), kind, a, b, n }; });
  pending.clear();
  try {
    await db().execute(sql`insert into ui_daily(day, kind, a, b, n)
      select day, kind, a, b, n from json_to_recordset(${JSON.stringify(rows)}::json) as x(day text, kind text, a text, b text, n bigint)
      on conflict (day, kind, a, b) do update set n = ui_daily.n + excluded.n`);
  } catch { /* analytics never break a request; a lost batch is acceptable */ }
}

/** The administrator's view: members, sign-ups, activity, pages, flows, errors. */
export async function report(days = 30) {
  await flush();
  const since = new Date(Date.now() - Math.max(1, Math.min(days, 400)) * 86400_000).toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
  const [members] = await queryRows<any>(db(), sql`select count(*)::int total,
      count(*) filter (where role in ('member', 'admin') and not coalesce(banned, false))::int approved,
      count(*) filter (where role not in ('member', 'admin') and not coalesce(banned, false))::int pending,
      count(*) filter (where coalesce(banned, false))::int denied,
      count(*) filter (where is_public)::int public,
      count(*) filter (where last_seen > extract(epoch from now()) - 7 * 86400)::int active_7d,
      count(*) filter (where last_seen > extract(epoch from now()) - 30 * 86400)::int active_30d,
      count(*) filter (where created_at > now() - interval '7 days')::int new_7d,
      count(*) filter (where created_at > now() - interval '30 days')::int new_30d from "user"`);
  const signups = await queryRows<any>(db(), sql`select to_char(date_trunc('week', created_at), 'YYYY-MM-DD') week, count(*)::int n
    from "user" where created_at > now() - interval '26 weeks' group by 1 order by 1`);
  const [synced] = await queryRows<any>(db(), sql`select coalesce(sum(checkins), 0)::bigint checkins, coalesce(sum(places), 0)::bigint places from user_stats`);
  const q = (kind: Kind, limit: number) => queryRows<any>(db(), sql`select a, b, sum(n)::bigint n from ui_daily
    where kind = ${kind} and day >= ${since} group by a, b order by 3 desc limit ${limit}`);
  const [views, steps, errors, slow] = await Promise.all([q("view", 200), q("step", 25), q("error", 20), q("slow", 20)]);
  const pages = new Map<string, { page: string; views: number; members: number; visitors: number }>();
  for (const r of views) {
    const p = pages.get(r.a) ?? { page: r.a, views: 0, members: 0, visitors: 0 };
    p.views += Number(r.n); if (r.b === "member") p.members += Number(r.n); else p.visitors += Number(r.n);
    pages.set(r.a, p);
  }
  const daily = await queryRows<any>(db(), sql`select day, sum(n) filter (where b = 'member')::int members, sum(n) filter (where b = 'visitor')::int visitors
    from ui_daily where kind = 'view' and day >= ${since} group by day order by day`);
  const recentErrors = await queryRows<any>(db(), sql`select a route, b status, sum(n)::int n from ui_daily
    where kind = 'error' and day >= ${yesterday} group by a, b order by 3 desc limit 20`);
  return {
    days, since, members, signups, synced: { checkins: Number(synced.checkins), places: Number(synced.places) },
    pages: [...pages.values()].sort((a, b) => b.views - a.views).slice(0, 25),
    flows: steps.map((r) => ({ from: r.a, to: r.b, n: Number(r.n) })),
    daily: daily.map((r) => ({ day: r.day, members: r.members ?? 0, visitors: r.visitors ?? 0 })),
    errors: { last_24h: recentErrors, period: errors.map((r) => ({ route: r.a, status: r.b, n: Number(r.n) })) },
    slow: slow.map((r) => ({ route: r.a, n: Number(r.n) })),
    totals: { views: [...pages.values()].reduce((a, p) => a + p.views, 0) },
  };
}
