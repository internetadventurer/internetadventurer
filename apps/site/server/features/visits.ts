/**
 * Visits: where you stayed, found in your points. A stay is at least 10 minutes within about 100 m (a phone asleep on a
 * table still counts: gaps inside a stay are fine). Each stay is matched to a place with a confidence and a reason:
 * a check-in during it beats one of your known places nearby, which beats a notable place from the reference.
 * Corrections and visits you add yourself are never replaced by a rebuild.
 */
import { randomBytes } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { db, queryOne, queryRows, withMember } from "../db/client.js";
import { visits } from "../db/schema.js";

const STAY_RADIUS_M = 100, STAY_MIN_S = 600, MERGE_GAP_S = 3600;
type Pt = { t: number; lat: number; lng: number };
export type Stay = { start: number; end: number; lat: number; lng: number; n: number };

const R = 6371000, rad = (d: number) => (d * Math.PI) / 180;
const meters = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const x = rad(b.lng - a.lng) * Math.cos(rad((a.lat + b.lat) / 2)), y = rad(b.lat - a.lat);
  return Math.sqrt(x * x + y * y) * R;
};

/** Stays in time-ordered points: grow a cluster while points stay within the radius of its centre. */
export function detectStays(ps: Pt[]): Stay[] {
  const out: Stay[] = [];
  let c: { pts: Pt[]; lat: number; lng: number } | null = null;
  const close = () => {
    if (c && c.pts.length > 1 && c.pts.at(-1)!.t - c.pts[0].t >= STAY_MIN_S)
      out.push({ start: c.pts[0].t, end: c.pts.at(-1)!.t, lat: c.lat, lng: c.lng, n: c.pts.length });
  };
  for (const p of [...ps].sort((a, b) => a.t - b.t)) {
    if (c && meters(c, p) <= STAY_RADIUS_M) {
      c.pts.push(p);
      c.lat += (p.lat - c.lat) / c.pts.length; c.lng += (p.lng - c.lng) / c.pts.length;
      continue;
    }
    close();
    c = { pts: [p], lat: p.lat, lng: p.lng };
  }
  close();
  // the same place again soon after (a short walk out and back) is one stay
  const merged: Stay[] = [];
  for (const s of out) {
    const last = merged.at(-1);
    if (last && s.start - last.end <= MERGE_GAP_S && meters(last, s) <= STAY_RADIUS_M * 1.5) {
      const n = last.n + s.n;
      merged[merged.length - 1] = { start: last.start, end: s.end, lat: (last.lat * last.n + s.lat * s.n) / n, lng: (last.lng * last.n + s.lng * s.n) / n, n };
    } else merged.push(s);
  }
  return merged;
}

const box = (lat: number, m: number) => ({ dLat: m / 111_200, dLng: m / (111_200 * Math.max(0.2, Math.cos(rad(lat)))) });
type Match = { venueId: string | null; placeId: string | null; name: string | null; city: string | null; cc: string | null; confidence: number; reason: string };

async function match(uid: string, s: Stay): Promise<Match> {
  const b = box(s.lat, 200);
  return withMember(uid, async (tx) => {
    // a check-in during the stay, close by
    const [k] = await queryRows(tx, sql`select v.id, v.name, v.city, v.cc, v.lat, v.lng from checkins k join venues v on v.id = k.venue_id
      where k.created_at between ${s.start - 900} and ${s.end + 900} and v.lat between ${s.lat - b.dLat} and ${s.lat + b.dLat}
        and v.lng between ${s.lng - b.dLng} and ${s.lng + b.dLng} order by abs(k.created_at - ${(s.start + s.end) / 2}) limit 1`);
    if (k) return { venueId: k.id, placeId: null, name: k.name, city: k.city, cc: k.cc, confidence: 0.95, reason: "You checked in here during this stay." };
    // one of your places nearby, the most visited first
    const near = box(s.lat, 80);
    const [v] = await queryRows(tx, sql`select v.id, v.name, v.city, v.cc, v.lat, v.lng, (select count(*) from checkins c where c.venue_id = v.id)::int n from venues v
      where v.lat between ${s.lat - near.dLat} and ${s.lat + near.dLat} and v.lng between ${s.lng - near.dLng} and ${s.lng + near.dLng}
      order by n desc, abs(v.lat - ${s.lat}) + abs(v.lng - ${s.lng}) limit 1`);
    if (v) {
      const d = Math.round(meters(s, v));
      return { venueId: v.id, placeId: null, name: v.name, city: v.city, cc: v.cc, confidence: d < 40 ? 0.75 : 0.6,
        reason: `One of your places, ${d} m away${v.n ? `, where you've checked in ${v.n} ${v.n === 1 ? "time" : "times"}` : ""}.` };
    }
    // a notable place from the reference
    const [p] = await queryRows(db(), sql`select id, name, kind, cc, lat, lng from places where kind in ('place', 'neighbourhood') and lat is not null
      and lat between ${s.lat - b.dLat} and ${s.lat + b.dLat} and lng between ${s.lng - b.dLng} and ${s.lng + b.dLng}
      order by kind = 'place' desc, abs(lat - ${s.lat}) + abs(lng - ${s.lng}) limit 1`);
    const city = await queryOne<{ name: string; cc: string } | undefined>(db(), sql`select name, cc from places where kind = 'city' and lat is not null
      and lat between ${s.lat - 0.6} and ${s.lat + 0.6} order by abs(lat - ${s.lat}) + abs(lng - ${s.lng}) limit 1`);
    if (p) return { venueId: null, placeId: p.id, name: p.name, city: city?.name ?? null, cc: p.cc, confidence: p.kind === "place" ? 0.45 : 0.3,
      reason: p.kind === "place" ? `${Math.round(meters(s, p))} m from ${p.name}.` : `In ${p.name}.` };
    return { venueId: null, placeId: null, name: null, city: city?.name ?? null, cc: city?.cc ?? null, confidence: 0.1, reason: "No known place nearby: name it to remember it." };
  });
}

/** Replace the found (not corrected, not added by hand) visits in a range with fresh ones from these points. */
export async function rebuild(uid: string, from: number, to: number, ps: Pt[]) {
  const stays = detectStays(ps.filter((p) => p.t >= from && p.t <= to));
  const kept = await withMember(uid, (tx) => queryRows<{ start_t: number; end_t: number }>(tx, sql`select start_t, end_t from visits
    where user_id = ${uid} and (corrected or source = 'manual') and end_t >= ${from} and start_t <= ${to}`));
  const fresh = stays.filter((s) => !kept.some((k) => s.start <= Number(k.end_t) && s.end >= Number(k.start_t)));
  const rows: (typeof visits.$inferInsert)[] = [];
  for (const s of fresh) {
    const m = await match(uid, s);
    rows.push({ userId: uid, id: randomBytes(8).toString("hex"), startT: s.start, endT: s.end, lat: s.lat, lng: s.lng, n: s.n, ...m, source: "points", createdAt: Math.floor(Date.now() / 1000) });
  }
  await withMember(uid, async (tx) => {
    const gone = await tx.execute(sql`delete from visits where user_id = ${uid} and not corrected and source = 'points' and end_t >= ${from} and start_t <= ${to}`);
    for (let i = 0; i < rows.length; i += 500) await tx.insert(visits).values(rows.slice(i, i + 500));
    if (rows.length || gone.rowCount) await bump(tx);
  });
  return { stays: stays.length, added: rows.length, kept: kept.length };
}

/** Visits feed trips and tours: a change moves the member's data version, so their dashboards recompute. */
const bump = (tx: any) => tx.execute(sql`insert into kv(k, v) values ('data_version', '1')
  on conflict (user_id, k) do update set v = (coalesce(nullif(kv.v, ''), '0')::numeric + 1)::text`);

/**
 * Visits in finished file imports (Google Timeline, GPX, Arc…) and photo libraries that haven't been looked at yet:
 * their points are read from the points table a month at a time until the deadline, and the next run carries on from
 * the cursor (kv "import_visits:<id>"). Runs when an import finishes and nightly, before the points are compacted.
 * Corrections and visits added by hand are kept, like every rebuild.
 */
export async function fromImports(uid: string | null, deadline: number) {
  const pending = await queryRows<{ user_id: string; id: string; first_t: number; last_t: number; cur: string | null }>(db(), sql`
    select i.user_id, i.id, i.first_t, i.last_t, (select v from kv where kv.user_id = i.user_id and kv.k = 'import_visits:' || i.id) cur
    from imports i where i.state = 'done' and i.first_t is not null and i.last_t is not null ${uid ? sql`and i.user_id = ${uid}` : sql``}
    order by i.finished_at nulls last limit 50`);
  let months = 0, added = 0;
  for (const imp of pending) {
    if (imp.cur === '"done"') continue;
    let cursor = imp.cur ? Number(JSON.parse(imp.cur)) : Number(imp.first_t);
    const last = Number(imp.last_t);
    while (cursor <= last) {
      if (Date.now() > deadline) return { months, added, finished: false };
      const to = Math.min(last, cursor + 31 * 86400);
      const pts = await withMember(imp.user_id, (tx) => queryRows<{ t: number; lat: number; lng: number }>(tx, sql`select t::float8 t, lat, lng from points
        where t between ${cursor} and ${to} and flag is null order by t limit 300000`)).then((rs) => rs.map((r) => ({ t: Number(r.t), lat: r.lat, lng: r.lng })));
      if (pts.length) added += (await rebuild(imp.user_id, cursor, to, pts)).added;
      months++;
      cursor = to + 1;
      await withMember(imp.user_id, (tx) => tx.execute(sql`insert into kv(k, v) values (${`import_visits:${imp.id}`}, ${JSON.stringify(cursor > last ? "done" : cursor)})
        on conflict (user_id, k) do update set v = excluded.v`));
    }
  }
  return { months, added, finished: true };
}

export const list = (uid: string, from: number, to: number) => withMember(uid, (tx) => queryRows(tx, sql`select id, start_t, end_t, lat, lng, n,
  venue_id, place_id, name, city, cc, confidence, reason, source, corrected from visits where user_id = ${uid} and end_t >= ${from} and start_t <= ${to} order by start_t`));

const bad = (m: string, s: 400 | 404 = 400) => new HTTPException(s, { message: m });
type Fix = { venue_id?: string; place_id?: string; name?: string };

async function placeFor(uid: string, b: Fix) {
  if (b.venue_id) {
    const v = await withMember(uid, (tx) => queryOne(tx, sql`select id, name, city, cc from venues where id = ${b.venue_id}`));
    if (!v) throw bad("That isn't one of your places.", 404);
    return { venueId: v.id, placeId: null, name: v.name, city: v.city, cc: v.cc };
  }
  if (b.place_id) {
    const p = await queryOne(db(), sql`select id, name, cc from places where id = ${b.place_id}`);
    if (!p) throw bad("We don't know that place.", 404);
    return { venueId: null, placeId: p.id, name: p.name, city: null, cc: p.cc };
  }
  const name = String(b.name ?? "").trim().slice(0, 120);
  if (!name) throw bad("Pick a place or give it a name.");
  return { venueId: null, placeId: null, name };
}

/** Fix where a visit was. Your answer wins: confidence 1, kept through every rebuild. */
export async function correct(uid: string, id: string, b: Fix) {
  const place = await placeFor(uid, b);
  const r = await withMember(uid, async (tx) => {
    const u = await tx.update(visits).set({ ...place, confidence: 1, reason: "You set this.", corrected: true })
      .where(and(eq(visits.userId, uid), eq(visits.id, id))).returning({ id: visits.id });
    if (u.length) await bump(tx);
    return u;
  });
  if (!r.length) throw bad("No such visit.", 404);
  return { ok: true };
}

/** Add a visit by hand: somewhere you were that no point or check-in shows. */
export async function add(uid: string, b: Fix & { start_t?: number; end_t?: number; lat?: number; lng?: number }) {
  const start = Math.round(Number(b.start_t)), end = Math.round(Number(b.end_t ?? b.start_t));
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) throw bad("Give a start and end time.");
  const place = await placeFor(uid, b);
  const lat = Number(b.lat), lng = Number(b.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw bad("Give where it was (lat, lng) or pick one of your places.");
  const id = randomBytes(8).toString("hex");
  await withMember(uid, async (tx) => {
    await tx.insert(visits).values({ userId: uid, id, startT: start, endT: end, lat, lng, n: 0, ...place, confidence: 1,
      reason: "You added this.", source: "manual", corrected: true, createdAt: Math.floor(Date.now() / 1000) });
    await bump(tx);
  });
  return { id };
}

export async function remove(uid: string, id: string) {
  await withMember(uid, async (tx) => { await tx.delete(visits).where(and(eq(visits.userId, uid), eq(visits.id, id))); await bump(tx); });
  return { ok: true };
}

/** A month at a glance: for each day, how many check-ins and visits (check-ins by their own local date). */
export async function month(uid: string, ym: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) throw bad("Ask for a month as YYYY-MM.");
  const lo = Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5)) - 1, 1) / 1000, hi = Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5)), 1) / 1000;
  return withMember(uid, async (tx) => {
    const k = await queryRows<{ day: string; n: number; cities: string[] }>(tx, sql`select to_char(to_timestamp(k.created_at + coalesce(k.tz_offset, 0) * 60) at time zone 'UTC', 'YYYY-MM-DD') "day",
      count(*)::int n, (array_agg(distinct v.city) filter (where v.city is not null))[1:3] cities
      from checkins k left join venues v on v.id = k.venue_id where k.created_at between ${lo - 86400} and ${hi + 86400} group by 1`);
    const v = await queryRows<{ day: string; n: number }>(tx, sql`select to_char(to_timestamp(start_t) at time zone 'UTC', 'YYYY-MM-DD') "day", count(*)::int n
      from visits where user_id = ${uid} and start_t between ${lo} and ${hi} group by 1`);
    const days = new Map<string, { date: string; checkins: number; visits: number; cities: string[] }>();
    for (const r of k) if (r.day.startsWith(ym)) days.set(r.day, { date: r.day, checkins: r.n, visits: 0, cities: r.cities ?? [] });
    for (const r of v) { const d = days.get(r.day) ?? { date: r.day, checkins: 0, visits: 0, cities: [] }; d.visits = r.n; days.set(r.day, d); }
    return { month: ym, days: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)) };
  });
}
