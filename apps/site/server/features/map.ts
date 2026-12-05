/**
 * @purpose The map home: your layers (visited, saved, to visit, rated), discover nearby, activity (community and your
 *   circles), live (the last 3 hours) and what's popular (this week, month, year; everyone's and yours).
 * @why One map answers "what's here for me" on the phone and the website. Your layers read only your rows. Community
 *   layers read community_checkins, which counts a member only if they're public or opted in, never a private place or a
 *   held-out check-in, and show a cell or place only when enough different people stand behind it. See
 *   docs/prd/map-home.md.
 */
import { sql } from "drizzle-orm";
import { db, queryRows, withMember, type Tx } from "../db/client.js";
import { kvGet, kvSet, nowInt } from "../db/kv.js";
import * as trust from "./trust.js";
import { keeps, sqlKeeps, type View } from "./api-privacy.js";

const LAYERS = ["visited", "saved", "todo", "rated", "discover", "activity", "circles", "live", "hot"] as const;
export type Layer = (typeof LAYERS)[number];
const MINE: Layer[] = ["visited", "saved", "todo", "rated"];
/** Distinct people a community cell or place needs before it shows. Discover uses the site-wide rule (2). */
const MIN_PEOPLE = 3, MIN_DISCOVER = 2;
const KEEP_DAYS = 400, CAP = 2000;
const day = 86_400;

export type Box = { w: number; s: number; e: number; n: number };
export function parseBox(v: string | undefined): Box | null {
  const p = String(v ?? "").split(",").map(Number);
  if (p.length !== 4 || p.some((x) => !Number.isFinite(x))) return null;
  const [w, s, e, n] = p;
  if (s < -90 || n > 90 || s >= n || w < -180 || e > 180 || w >= e) return null;
  // a box wider than a large country is clamped to its centre, so a zoomed-out map stays fast and coarse
  const cy = (s + n) / 2, cx = (w + e) / 2, hy = Math.min(10, (n - s) / 2), hx = Math.min(15, (e - w) / 2);
  return { w: cx - hx, s: cy - hy, e: cx + hx, n: cy + hy };
}
const inBox = (b: Box, a = "") => sql.raw(`${a}lat between ${b.s} and ${b.n} and ${a}lng between ${b.w} and ${b.e}`);
/** A cell size (degrees) that keeps about a kilometre at city zoom and grows as the box does. */
const cellOf = (b: Box) => Math.max(0.01, Math.min(0.5, (b.n - b.s) / 40));

// ------------------------------------------------------------------------------------------------- publishing
/** Whether this member's check-ins count in community activity: public profile, or opted in; "0" opts out. */
async function counted(tx: Tx, uid: string) {
  const choice = await kvGet<string>(tx, "community_activity");
  if (choice === "0") return false;
  if (choice === "1") return true;
  const r = await queryRows<{ p: boolean }>(db(), sql`select is_public p from "user" where id = ${uid}`);
  return Boolean(r[0]?.p);
}

/** Refresh this member's rows in community_checkins: new check-ins since the last time, or all of them once a day. */
export async function publishActivity(uid: string): Promise<{ counted: boolean; rows: number }> {
  return withMember(uid, async (tx) => {
    if (!(await counted(tx, uid))) {
      await db().execute(sql`delete from community_checkins where user_id = ${uid}`);
      await kvSet(tx, "activity_published_t", 0);
      return { counted: false, rows: 0 };
    }
    const since = Number(await kvGet<number>(tx, "activity_published_t", 0)) || 0;
    const full = !since || nowInt() - (Number(await kvGet<number>(tx, "activity_full_at", 0)) || 0) > day;
    const from = full ? nowInt() - KEEP_DAYS * day : since;
    const rows = await trust.forCommunity(tx, () => queryRows<any>(tx, sql`select k.id, k.venue_id, k.created_at t, v.name, v.category, v.city, v.cc, v.lat, v.lng
      from checkins k join venues v on v.id = k.venue_id
      where k.created_at > ${from} and v.lat is not null and v.is_private = 0 and coalesce(k.raw::jsonb->>'private', 'false') <> 'true'`));
    await db().transaction(async (t) => {
      if (full) await t.execute(sql`delete from community_checkins where user_id = ${uid}`);
      for (let i = 0; i < rows.length; i += 1000) {
        const chunk = rows.slice(i, i + 1000).map((r) => ({ c: r.id, v: r.venue_id, t: Number(r.t), n: r.name, k: r.category, y: r.city, cc: r.cc, a: r.lat, o: r.lng }));
        await t.execute(sql`insert into community_checkins(user_id, checkin_id, venue_id, t, name, category, city, cc, lat, lng)
          select ${uid}, c, v, t, n, k, y, cc, a, o from json_to_recordset(${JSON.stringify(chunk)}::json)
            as x(c text, v text, t bigint, n text, k text, y text, cc text, a float8, o float8) on conflict do nothing`);
      }
    });
    const top = rows.reduce((m, r) => Math.max(m, Number(r.t)), since);
    await kvSet(tx, "activity_published_t", top);
    if (full) await kvSet(tx, "activity_full_at", nowInt());
    return { counted: true, rows: rows.length };
  });
}

/** Turn counting on or off for a member (Privacy Center). Off removes their rows at once. */
export async function setCounted(uid: string, on: boolean) {
  await withMember(uid, async (tx) => { await kvSet(tx, "community_activity", on ? "1" : "0"); await kvSet(tx, "activity_published_t", 0); });
  return publishActivity(uid);
}
export const isCounted = (uid: string) => withMember(uid, (tx) => counted(tx, uid));

/** Rows past the keep window: deleted weekly. */
export const sweep = () => db().execute(sql`delete from community_checkins where t < ${nowInt() - KEEP_DAYS * day}`);

// --------------------------------------------------------------------------------------------------- layers
type Pt = { id?: string; name?: string | null; category?: string | null; lat: number; lng: number; n?: number; rating?: number | null; visited?: boolean };

async function mine(uid: string, b: Box, want: Set<Layer>) {
  return withMember(uid, async (tx) => {
    const out: Partial<Record<Layer, Pt[]>> = {};
    if (want.has("visited")) out.visited = await queryRows<Pt>(tx, sql`select v.id, v.name, v.category, v.lat, v.lng, count(k.id)::int n
      from venues v join checkins k on k.venue_id = v.id where ${inBox(b, "v.")} group by v.user_id, v.id order by n desc limit ${CAP}`);
    if (want.has("saved") || want.has("todo")) {
      const saved = await queryRows<Pt>(tx, sql`select v.id, v.name, v.category, v.lat, v.lng, exists (select 1 from checkins k where k.venue_id = v.id) visited
        from venues v where ${inBox(b, "v.")} and v.id in (select i.venue_id from list_items i join lists l on l.id = i.list_id where l.kind in ('saved', 'liked', 'created'))
        order by v.score desc nulls last limit ${CAP}`);
      if (want.has("saved")) out.saved = saved;
      if (want.has("todo")) out.todo = saved.filter((p) => !p.visited);
    }
    if (want.has("rated")) out.rated = await queryRows<Pt>(tx, sql`select v.id, v.name, v.category, v.lat, v.lng, v.rating
      from venues v where ${inBox(b, "v.")} and v.rating is not null and v.is_private = 0 order by v.rating desc limit ${CAP}`);
    return out;
  });
}

/** Community cells: distinct people per cell in a window, only at or above the threshold. */
async function cells(b: Box, since: number) {
  const c = cellOf(b);
  return queryRows<Pt>(db(), sql`select round(lat / ${c}) * ${c} lat, round(lng / ${c}) * ${c} lng, count(distinct user_id)::int n
    from community_checkins where t > ${since} and ${inBox(b)} group by 1, 2 having count(distinct user_id) >= ${MIN_PEOPLE} order by n desc limit ${CAP}`);
}

/** Places where enough different people checked in within a window (live "hot" places, and popular). */
async function hotPlaces(since: number, b: Box | null, limit = 50) {
  return queryRows<Pt>(db(), sql`select venue_id id, max(name) name, max(category) category, avg(lat) lat, avg(lng) lng, count(distinct user_id)::int n
    from community_checkins where t > ${since} and venue_id is not null ${b ? sql`and ${inBox(b)}` : sql``}
    group by venue_id having count(distinct user_id) >= ${MIN_PEOPLE} order by n desc, max(name) limit ${limit}`);
}

/** Your circles' check-ins you may see (exact places), last 30 days. */
async function circles(uid: string, b: Box) {
  return queryRows<Pt>(db(), sql`select s.lat, s.lng, 1 n from shared_checkins s
    where s.t > ${nowInt() - 30 * day} and s.owner_id <> ${uid} and s.lat is not null and ${inBox(b, "s.")}
      and exists (select 1 from circle_members m where m.owner_id = s.owner_id and m.member_id = ${uid} and m.circle_id = any(s.circle_ids))
    limit ${CAP}`);
}

/** The community's places in view, from community votes (at least two members). */
async function discover(b: Box) {
  return queryRows<Pt>(db(), sql`select cv.venue_id id, max(cv.name) name, max(cv.category) category, avg(cv.lat) lat, avg(cv.lng) lng,
      count(distinct cv.user_id)::int n, round(avg(cv.score)::numeric, 1)::float8 rating
    from community_votes cv join "user" u on u.id = cv.user_id
    where u.role in ('admin', 'member') and coalesce(u.banned, false) = false and cv.lat is not null and ${inBox(b, "cv.")}
    group by cv.venue_id having count(distinct cv.user_id) >= ${MIN_DISCOVER} order by n desc, rating desc nulls last limit 500`);
}

/** The layers asked for, in a box. A visitor gets the community ones. */
export async function layers(uid: string | null, b: Box, asked: Layer[], view?: View) {
  const want = new Set(asked.filter((l) => LAYERS.includes(l) && (uid || !MINE.includes(l) && l !== "circles")));
  const out: Partial<Record<Layer, Pt[]>> = uid && MINE.some((l) => want.has(l)) ? await mine(uid, b, want) : {};
  // an app sees your layers through your privacy view near home
  if (view) for (const l of MINE) if (out[l]) out[l] = out[l]!.filter((p) => keeps(view, p));
  const now = nowInt();
  if (want.has("discover")) out.discover = await discover(b);
  if (want.has("activity")) out.activity = await cells(b, now - 30 * day);
  if (want.has("live")) out.live = await cells(b, now - 3 * 3600);
  if (want.has("hot")) out.hot = await hotPlaces(now - 3 * 3600, b);
  if (want.has("circles") && uid) out.circles = await circles(uid, b);
  return { box: b, layers: out, min_people: MIN_PEOPLE };
}

// ------------------------------------------------------------------------------------------------- popular
export const PERIODS = { week: 7, month: 30, year: 365 } as const;
export type Period = keyof typeof PERIODS;

/** The most popular places in a period: with everyone (distinct people), or for you (your own check-ins). */
export async function popular(uid: string | null, period: Period, scope: "community" | "me", limit = 10, offset = 0, view?: View) {
  const since = nowInt() - PERIODS[period] * day, lim = Math.max(1, Math.min(100, limit)), off = Math.max(0, Math.min(1900, offset));
  if (scope === "me") {
    if (!uid) return null;
    const rows = await withMember(uid, (tx) => queryRows<any>(tx, sql`select v.id, v.name, v.category, v.city, v.cc, count(*)::int n, count(*) over()::int total
      from checkins k join venues v on v.id = k.venue_id where k.created_at > ${since} and v.is_private = 0 and ${view ? sqlKeeps(view) : sql`true`}
      group by v.user_id, v.id order by n desc, max(k.created_at) desc limit ${lim} offset ${off}`));
    return { period, scope, total: rows[0]?.total ?? 0, unit: "check-ins", places: rows.map(({ total: _, ...r }) => r) };
  }
  const rows = await queryRows<any>(db(), sql`select venue_id id, max(name) name, max(category) category, max(city) city, max(cc) cc,
      count(distinct user_id)::int n, count(*) over()::int total
    from community_checkins where t > ${since} and venue_id is not null group by venue_id having count(distinct user_id) >= ${MIN_PEOPLE}
    order by n desc, count(*) desc, max(name) limit ${lim} offset ${off}`);
  const cities = await queryRows<any>(db(), sql`select city, cc, count(distinct user_id)::int n from community_checkins where t > ${since} and city is not null
    group by city, cc having count(distinct user_id) >= ${MIN_PEOPLE} order by n desc limit 10`);
  return { period, scope, total: rows[0]?.total ?? 0, unit: "explorers", min_people: MIN_PEOPLE, places: rows.map(({ total: _, ...r }) => r), cities };
}

// ------------------------------------------------------------------------------------------------- timeline
/** Your timeline: your check-ins newest first, a page at a time (before = the previous page's last time). */
export async function timeline(uid: string, before?: number, limit = 50) {
  const lim = Math.max(1, Math.min(200, limit));
  const rows = await withMember(uid, (tx) => queryRows<any>(tx, sql`select k.id, k.created_at at, k.tz_offset tz, k.shout note, v.id venue_id, v.name, v.category, v.city, v.cc, v.lat, v.lng
    from checkins k left join venues v on v.id = k.venue_id where ${before ? sql`k.created_at < ${before}` : sql`true`}
    order by k.created_at desc limit ${lim}`));
  return { checkins: rows.map((r) => ({ ...r, at: Number(r.at) })), next_before: rows.length === lim ? Number(rows.at(-1).at) : null };
}
