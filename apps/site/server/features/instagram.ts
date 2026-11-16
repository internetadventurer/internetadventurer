/**
 * Instagram posts beside your trips. Two doors into the same room:
 *   1. Instagram Login (Creator and Business accounts only: Meta closed the API for personal accounts in Dec 2024).
 *      OAuth with instagram_business_basic, a 60-day token (encrypted, refreshed daily), new posts pulled each day.
 *   2. The "Download your information" ZIP (any account). The browser reads the ZIP itself (it can be gigabytes),
 *      sends us each post's time, caption and location, and uploads a resized copy of each picture.
 * Either way the posts are the member's own and private to them (row-level security), and each picture is copied to
 * our storage, because Instagram's image links expire after a few days. Posts are matched to trips by time, and to a
 * checkin by time (within 3 hours), so a journal day shows the photos you posted that day.
 */
import { createHash, randomBytes } from "node:crypto";
import { symmetricDecrypt, symmetricEncrypt } from "better-auth/crypto";
import { sql } from "drizzle-orm";
import { type Tx, withMember } from "../db/client.js";
import { kvDel, kvGet, kvSet, nowInt } from "../db/kv.js";
import { env, secret, siteUrl } from "../env.js";
import { stateGet, stateSet } from "./settings.js";
import * as storage from "./storage.js";

const GRAPH = () => env("INSTAGRAM_GRAPH_URL") ?? "https://graph.instagram.com";
const OAUTH = () => env("INSTAGRAM_OAUTH_URL") ?? "https://api.instagram.com";
const AUTHORIZE = () => env("INSTAGRAM_AUTHORIZE_URL") ?? "https://www.instagram.com/oauth/authorize";
const VERSION = "v26.0";
const AUTH_KEY = "instagram_auth", CONNECTED = "instagram_connected";
const MAX_IMAGE = 500 * 1024;   // under the API body limit (512 KB)
type Auth = { t: string; user_id: string; username: string; account_type: string; expires: number; issued: number; synced?: number; error?: string };

export const configured = () => Boolean(env("META_APP_ID") && env("META_APP_SECRET"));
export const redirectUri = () => `${siteUrl()}/api/v1/instagram/callback`;
const imageKey = (uid: string, id: string) => `media/instagram/${uid}/${id}.jpg`;
const fail = (status: number, message: string) => Object.assign(new Error(message), { status });

// ------------------------------------------------------------------------------------------------ connect ---
export function authorize() {
  if (!configured()) throw fail(400, "Instagram isn't set up on this site yet.");
  const state = randomBytes(16).toString("hex");
  const u = new URL(AUTHORIZE());
  u.search = new URLSearchParams({ client_id: env("META_APP_ID")!, redirect_uri: redirectUri(), response_type: "code",
    scope: "instagram_business_basic", state }).toString();
  return { url: u.toString(), state };
}

async function json(r: Response, what: string) {
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw fail(502, `Instagram ${what} failed${j?.error_message || j?.error?.message ? `: ${j.error_message ?? j.error.message}` : ""}`);
  return j;
}

/** Code → short-lived token → 60-day token → which account it is; stored encrypted in the member's own rows. */
export async function connect(uid: string, code: string) {
  const short = await json(await fetch(`${OAUTH()}/oauth/access_token`, { method: "POST", body: new URLSearchParams({
    client_id: env("META_APP_ID")!, client_secret: env("META_APP_SECRET")!, grant_type: "authorization_code",
    redirect_uri: redirectUri(), code }) }), "sign-in");
  const q = new URLSearchParams({ grant_type: "ig_exchange_token", client_secret: env("META_APP_SECRET")!, access_token: short.access_token });
  const long = await json(await fetch(`${GRAPH()}/access_token?${q}`), "token exchange");
  const me = await json(await fetch(`${GRAPH()}/${VERSION}/me?fields=user_id,username,account_type&access_token=${encodeURIComponent(long.access_token)}`), "profile");
  const auth: Auth = { t: await symmetricEncrypt({ key: secret(), data: long.access_token }), user_id: String(me.user_id ?? me.id),
    username: me.username, account_type: me.account_type ?? "", expires: nowInt() + Number(long.expires_in ?? 5184000), issued: nowInt() };
  await withMember(uid, (tx) => kvSet(tx, AUTH_KEY, auth));
  await stateSet(CONNECTED, { ...(await stateGet<Record<string, number>>(CONNECTED, {})), [uid]: 0 });
  return { username: auth.username };
}

export async function disconnect(uid: string, removePosts: boolean) {
  await withMember(uid, async (tx) => {
    await kvDel(tx, AUTH_KEY);
    if (removePosts) await tx.execute(sql`delete from instagram_posts`);
  });
  const c = await stateGet<Record<string, number>>(CONNECTED, {});
  delete c[uid];
  await stateSet(CONNECTED, c);
  if (removePosts && storage.configured()) await storage.delPrefix(`media/instagram/${uid}/`).catch(() => {});
}

export async function status(tx: Tx) {
  const a = await kvGet<Auth>(tx, AUTH_KEY);
  const [n] = (await tx.execute(sql`select count(*)::int posts, count(*) filter (where stored = 1)::int stored,
    count(*) filter (where source = 'zip')::int from_zip, min(created_at) first, max(created_at) last from instagram_posts`)).rows as any[];
  return { configured: configured(), storage: storage.configured(),
    connected: a ? { username: a.username, account_type: a.account_type, expires: a.expires, synced: a.synced ?? null, error: a.error ?? null } : null,
    ...n };
}

// --------------------------------------------------------------------------------------------------- sync ---
const FIELDS = "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp";

/**
 * New posts from the API, then pictures copied to storage, within a time budget. Like a librarian who stops shelving
 * once a whole cart is already on the shelf: pages come newest first, so a page with nothing new ends the walk.
 */
export async function sync(uid: string, budgetMs = 20_000, full = false) {
  const until = Date.now() + budgetMs;
  const a = await withMember(uid, (tx) => kvGet<Auth>(tx, AUTH_KEY));
  if (!a) return { added: 0, stored: 0 };
  let token: string;
  try { token = await symmetricDecrypt({ key: secret(), data: a.t }); } catch { return { added: 0, stored: 0, error: "token" }; }
  // refresh a token that's at least a day old and within 20 days of expiring (Meta's rules for refresh)
  if (a.expires - nowInt() < 20 * 86400 && nowInt() - a.issued > 86400) {
    try {
      const r = await json(await fetch(`${GRAPH()}/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(token)}`), "token refresh");
      token = r.access_token;
      Object.assign(a, { t: await symmetricEncrypt({ key: secret(), data: token }), expires: nowInt() + Number(r.expires_in ?? 5184000), issued: nowInt() });
    } catch (e: any) { a.error = String(e.message).slice(0, 200); }
  }
  let added = 0, next: string | null = `${GRAPH()}/${VERSION}/me/media?fields=${FIELDS}&limit=50&access_token=${encodeURIComponent(token)}`;
  try {
    while (next && Date.now() < until) {
      const page: any = await json(await fetch(next), "media");
      const items: any[] = page.data ?? [];
      const fresh = await withMember(uid, async (tx) => {
        let n = 0;
        for (const m of items) {
          const ts = Math.floor(Date.parse(m.timestamp) / 1000);
          if (!m.id || !Number.isFinite(ts)) continue;
          const r = await tx.execute(sql`insert into instagram_posts (id, created_at, caption, media_type, permalink, media_url, source, at)
            values (${String(m.id)}, ${ts}, ${m.caption ?? null}, ${m.media_type ?? null}, ${m.permalink ?? null},
              ${m.media_type === "VIDEO" ? m.thumbnail_url ?? null : m.media_url ?? null}, 'api', ${nowInt()})
            on conflict (user_id, id) do update set caption = excluded.caption, media_url = excluded.media_url, at = excluded.at
            returning (xmax = 0) inserted`);
          if ((r.rows[0] as any)?.inserted) n++;
        }
        return n;
      });
      added += fresh;
      next = !full && items.length && !fresh ? null : page.paging?.next ?? null;
    }
    delete a.error;
  } catch (e: any) { a.error = String(e.message).slice(0, 200); }
  a.synced = nowInt();
  await withMember(uid, (tx) => kvSet(tx, AUTH_KEY, a));
  const stored = await storePictures(uid, until);
  return { added, stored, ...(a.error ? { error: a.error } : {}) };
}

/** Copy API pictures to our storage before their links expire. */
async function storePictures(uid: string, until: number) {
  if (!storage.configured()) return 0;
  const todo = await withMember(uid, async (tx) => (await tx.execute(sql`select id, media_url from instagram_posts
    where stored = 0 and source = 'api' and media_url is not null order by created_at desc limit 100`)).rows as any[]);
  let n = 0;
  for (const p of todo) {
    if (Date.now() > until) break;
    try {
      const r = await fetch(p.media_url, { signal: AbortSignal.timeout(8000) });
      if (!r.ok) continue;
      await storage.put(imageKey(uid, p.id), new Uint8Array(await r.arrayBuffer()), r.headers.get("content-type") ?? "image/jpeg");
      await withMember(uid, (tx) => tx.execute(sql`update instagram_posts set stored = 1 where id = ${p.id}`));
      n++;
    } catch { /* next time */ }
  }
  return n;
}

/** The scheduler: each connected member once a day, a few per tick. */
export async function tick(budgetMs = 15_000) {
  if (!configured()) return { synced: 0 };
  const until = Date.now() + budgetMs, c = await stateGet<Record<string, number>>(CONNECTED, {});
  const done: string[] = [];
  for (const [uid, last] of Object.entries(c).sort((x, y) => x[1] - y[1])) {
    if (Date.now() > until || last > nowInt() - 86400) break;
    await sync(uid, Math.min(10_000, until - Date.now())).catch(() => null);
    done.push(uid);
  }
  if (done.length) {   // re-read: a member may have connected or disconnected meanwhile
    const now = await stateGet<Record<string, number>>(CONNECTED, {});
    for (const u of done) if (u in now) now[u] = nowInt();
    await stateSet(CONNECTED, now);
  }
  return { synced: done.length };
}

// ------------------------------------------------------------------------------------------------- import ---
type ZipPost = { key: string; ts: number; caption?: string | null; media_type?: string; lat?: number | null; lng?: number | null;
  width?: number | null; height?: number | null };
const clean = (s: unknown, n = 2200) => (typeof s === "string" && s.trim() ? s.trim().slice(0, n) : null);
const num = (x: unknown, lo: number, hi: number) => (typeof x === "number" && Number.isFinite(x) && x >= lo && x <= hi ? x : null);
/** A stable id for a post from the ZIP, so importing the same ZIP twice changes nothing. */
const zipId = (p: ZipPost) => `z${createHash("sha256").update(`${p.ts}|${p.key}`).digest("base64url").slice(0, 22)}`;

export async function importPosts(tx: Tx, posts: unknown) {
  if (!Array.isArray(posts) || posts.length > 200) throw fail(400, "Send {posts: [...]}, at most 200 at a time.");
  const out: { key: string; id: string; need_image: boolean }[] = [];
  for (const p of posts as ZipPost[]) {
    const ts = num(p?.ts, 1262304000, nowInt() + 86400), key = clean(p?.key, 300);   // Instagram launched in 2010
    if (!ts || !key) continue;
    const id = zipId({ ...p, ts, key });
    const lat = num(p.lat, -90, 90), lng = num(p.lng, -180, 180);
    const r = await tx.execute(sql`insert into instagram_posts (id, created_at, caption, media_type, lat, lng, width, height, source, at)
      values (${id}, ${ts}, ${clean(p.caption)}, ${p.media_type === "VIDEO" ? "VIDEO" : "IMAGE"}, ${lat && lng ? lat : null}, ${lat && lng ? lng : null},
        ${num(p.width, 1, 20000)}, ${num(p.height, 1, 20000)}, 'zip', ${nowInt()})
      on conflict (user_id, id) do update set caption = excluded.caption returning stored`);
    out.push({ key, id, need_image: storage.configured() && !(r.rows[0] as any)?.stored });
  }
  return { posts: out };
}

/** A resized JPEG or WebP from the browser for one imported post (never more than 500 KB). */
export async function putImage(uid: string, id: string, body: ArrayBuffer, w?: number, h?: number) {
  if (!storage.configured()) throw fail(400, "Picture storage isn't set up on this site.");
  if (!/^z[A-Za-z0-9_-]{22}$/.test(id)) throw fail(404, "No such post.");
  const b = new Uint8Array(body);
  const jpeg = b[0] === 0xff && b[1] === 0xd8, webp = b.length > 12 && String.fromCharCode(...b.slice(8, 12)) === "WEBP";
  if (!b.length || b.length > MAX_IMAGE || !(jpeg || webp)) throw fail(400, "Send a JPEG or WebP under 500 KB.");
  const known = await withMember(uid, async (tx) => (await tx.execute(sql`select 1 from instagram_posts where id = ${id}`)).rows.length > 0);
  if (!known) throw fail(404, "No such post.");
  await storage.put(imageKey(uid, id), b, jpeg ? "image/jpeg" : "image/webp");
  await withMember(uid, (tx) => tx.execute(sql`update instagram_posts set stored = 1,
    width = coalesce(${num(w, 1, 20000)}, width), height = coalesce(${num(h, 1, 20000)}, height) where id = ${id}`));
}

/** The picture for a post: our stored copy, else (API posts) Instagram's current link. */
export async function image(uid: string, id: string): Promise<Response | null> {
  const p = await withMember(uid, async (tx) => (await tx.execute(sql`select stored, media_url from instagram_posts where id = ${id}`)).rows[0] as any);
  if (!p) return null;
  if (p.stored && storage.configured()) {
    const r = await storage.get(imageKey(uid, id)).catch(() => null);
    if (r) return new Response(r.body, { headers: { "Content-Type": r.headers.get("content-type") ?? "image/jpeg", "Cache-Control": "private, max-age=86400" } });
  }
  if (p.media_url) {
    const r = await fetch(p.media_url, { signal: AbortSignal.timeout(8000) }).catch(() => null);
    if (r?.ok) return new Response(r.body, { headers: { "Content-Type": r.headers.get("content-type") ?? "image/jpeg", "Cache-Control": "private, max-age=3600" } });
  }
  return null;
}

// ------------------------------------------------------------------------------------------------- trips ---
export type Post = { id: string; ts: number; date: string; time: string; caption: string | null; media_type: string | null;
  permalink: string | null; picture: boolean; width: number | null; height: number | null; venue: string | null; city: string | null; checkin: string | null };
const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Posts between two times, each placed at its nearest checkin within 3 hours (whose time zone also gives the post's
 * local date). Without a nearby checkin the post keeps the trip's nearest time zone.
 */
export async function between(tx: Tx, start: number, end: number): Promise<Post[]> {
  const posts = (await tx.execute(sql`select id, created_at ts, caption, media_type, permalink, stored, media_url, width, height
    from instagram_posts where created_at between ${start} and ${end} order by created_at`)).rows as any[];
  if (!posts.length) return [];
  const ks = (await tx.execute(sql`select k.id, k.created_at ts, coalesce(k.tz_offset, 0) tz, v.name, coalesce(v.city, v.state) city
    from checkins k left join venues v on v.id = k.venue_id
    where k.created_at between ${start - 10800} and ${end + 10800} order by k.created_at`)).rows as any[];
  return posts.map((p) => {
    let best: any = null;
    for (const k of ks) if (!best || Math.abs(k.ts - p.ts) < Math.abs(best.ts - p.ts)) best = k;
    const near = best && Math.abs(best.ts - p.ts) <= 10800 ? best : null;
    const d = new Date((Number(p.ts) + Number(best?.tz ?? 0) * 60) * 1000);
    return { id: p.id, ts: Number(p.ts), date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
      time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`, caption: p.caption, media_type: p.media_type, permalink: p.permalink,
      picture: Boolean(p.stored || p.media_url), width: p.width, height: p.height,
      venue: near?.name ?? null, city: near?.city ?? null, checkin: near?.id ?? null };
  });
}

/** Every post, newest first, for the photo gallery and backups. */
export async function all(tx: Tx) {
  return (await tx.execute(sql`select id, created_at ts, caption, width, height, stored, media_url from instagram_posts
    where stored = 1 or media_url is not null order by created_at desc`)).rows as any[];
}
