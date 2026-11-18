/**
 * Group trips, part two: what the planner proposes from everyone's profiles, the trip itself as it happens, and after.
 *
 *   propose   a fair meeting point from the travellers' home cities, places none of them has been to, and dates that fit
 *             the dates each traveller said work for them and the best season. Everything about the others comes only
 *             from what their own circles give the viewer (circles.grantFor): their home city at "city", their visits
 *             at "place". Someone who shares nothing is planned around, never inferred.
 *   ticks     check-ins during the trip's dates tick the agenda's stops for everyone, with who was there (each traveller
 *             can turn this off for themselves on the trip).
 *   recap     after the last day: what the group did, who was where, what was missed.
 *   links     a read-only link to the agenda (places and times; never who's going, notes or votes): how the planner
 *             brings a friend on another server, by sending it to them. Nothing is sent to other servers.
 */
import { createHash, randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { db, queryOne, queryRows, withMember } from "../db/client.js";
import { countryName, km } from "../geo/taxonomy.js";
import { grantFor, rank } from "./circles.js";
import { matchSites } from "./collections.js";
import { votesIn, boxAround } from "./discover.js";
import { access, owner } from "./planner.js";
import * as seasons from "./seasons.js";
import * as tours from "./tours.js";
import * as trips from "./trips.js";

const bad = (message: string, status: 400 | 403 | 404 | 409 = 400) => new HTTPException(status, { message });
const now = () => Math.floor(Date.now() / 1000);
const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
const dayMs = 86400_000;
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * dayMs).toISOString().slice(0, 10);
const today = () => new Date().toISOString().slice(0, 10);
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// ------------------------------------------------------------------------------------------ your settings on a trip
type Range = { from: string; to: string };
export function cleanRanges(v: unknown): Range[] {
  if (!Array.isArray(v)) throw bad("Send the dates as a list of { from, to }.");
  if (v.length > 30) throw bad("Up to 30 date ranges.");
  return v.map((r: any) => {
    if (!isDate(r?.from) || !isDate(r?.to)) throw bad("Dates look like 2027-05-14.");
    if (r.to < r.from) throw bad("A range ends before it starts.");
    if (Date.parse(r.to) - Date.parse(r.from) > 400 * dayMs) throw bad("A range is at most about a year.");
    return { from: r.from, to: r.to };
  }).sort((a, b) => a.from.localeCompare(b.from));
}
async function prefsOf(id: string) {
  const rows = await queryRows<any>(db(), sql`select member_id, available, share_ticks from trip_prefs where trip_id = ${id}`);
  return new Map(rows.map((r) => [r.member_id as string, { available: (r.available ?? []) as Range[], share_ticks: r.share_ticks as boolean }]));
}
export async function myPrefs(uid: string, id: string) {
  await access(uid, id);
  return (await prefsOf(id)).get(uid) ?? { available: [], share_ticks: true };
}
export async function setPrefs(uid: string, id: string, b: { available?: unknown; share_ticks?: boolean }) {
  await access(uid, id);
  const cur = (await prefsOf(id)).get(uid) ?? { available: [], share_ticks: true };
  const available = b.available !== undefined ? cleanRanges(b.available) : cur.available;
  const share = b.share_ticks !== undefined ? Boolean(b.share_ticks) : cur.share_ticks;
  await db().execute(sql`insert into trip_prefs(trip_id, member_id, available, share_ticks, updated_at)
    values (${id}, ${uid}, ${JSON.stringify(available)}::jsonb, ${share}, ${now()})
    on conflict (trip_id, member_id) do update set available = excluded.available, share_ticks = excluded.share_ticks, updated_at = excluded.updated_at`);
  await db().execute(sql`update planned_trips set updated_at = ${now()} where id = ${id}`);
  return { available, share_ticks: share };
}

// ------------------------------------------------------------------------------------------------ on the trip
type ItemLite = { id: string; lat: number | null; lng: number | null; kind: string; day: number; name: string; votes?: string[] };
/** Which stops each traveller checked in at during the trip (the day before to the day after), unless they turned it off. */
export async function ticks(t: any, members: { id: string; name: string }[], items: ItemLite[]) {
  const out = new Map<string, { who: string[]; at: number }>();
  if (!t.start_date || !t.end_date) return out;
  const stops = items.filter((i) => i.lat != null && i.kind === "stop");
  if (!stops.length) return out;
  const from = Date.parse(`${t.start_date}T00:00:00Z`) / 1000 - 86400, to = Date.parse(`${t.end_date}T00:00:00Z`) / 1000 + 2 * 86400;
  const prefs = await prefsOf(t.id);
  for (const m of members) {
    if (prefs.get(m.id)?.share_ticks === false) continue;
    const been = await withMember(m.id, (tx) => queryRows<any>(tx, sql`select v.id, v.name, v.lat, v.lng, 1 n, min(k.created_at)::float8 first, max(k.created_at)::float8 last
      from checkins k join venues v on v.id = k.venue_id where k.created_at between ${from} and ${to} and v.lat is not null group by v.id, v.name, v.lat, v.lng`));
    const hit = matchSites(been, stops.map((i) => ({ collection: "i", id: i.id, lat: i.lat!, lng: i.lng!, r: 0.3 }))).visits.get("i");
    for (const [iid, v] of hit ?? []) {
      const cur = out.get(iid) ?? { who: [], at: Number(v.first) };
      cur.who.push(m.name); cur.at = Math.min(cur.at, Number(v.first));
      out.set(iid, cur);
    }
  }
  return out;
}

/** After the trip: the days, the stops the group checked in at (and who), what was missed, who planned what. */
export function recap(t: any, members: { id: string; name: string }[], items: (ItemLite & { added_by?: string | null })[],
  checks: { done: boolean }[], ticked: Map<string, { who: string[]; at: number }>) {
  if (!t.end_date || t.end_date >= today()) return null;
  const stops = items.filter((i) => i.kind === "stop" && i.day > 0);
  const visited = stops.filter((i) => ticked.has(i.id)).sort((a, b) => ticked.get(a.id)!.at - ticked.get(b.id)!.at);
  const dist = visited.slice(1).reduce((a, s, i) => a + (s.lat != null && visited[i].lat != null ? km(visited[i].lat!, visited[i].lng!, s.lat, s.lng!) : 0), 0);
  const names = new Map(members.map((m) => [m.id, m.name]));
  return {
    days: t.days, stops: stops.length, visited: visited.length, km: Math.round(dist),
    route: visited.map((i) => ({ name: i.name, who: ticked.get(i.id)!.who, at: ticked.get(i.id)!.at })),
    missed: stops.filter((i) => !ticked.has(i.id)).map((i) => i.name).slice(0, 50),
    favourites: visited.filter((i) => (i.votes?.length ?? 0) > 0).sort((a, b) => (b.votes!.length - a.votes!.length)).slice(0, 5).map((i) => i.name),
    people: members.map((m) => ({ name: m.name, stops: visited.filter((i) => ticked.get(i.id)!.who.includes(m.name)).length,
      added: items.filter((i) => i.added_by === m.id).length })),
    checklist: { done: checks.filter((c) => c.done).length, total: checks.length },
    planned_by: [...new Set(items.map((i) => (i.added_by ? names.get(i.added_by) : null)).filter(Boolean))],
  };
}

/** What the trip page adds for the group: your settings, ticks from check-ins, the recap and school holidays. */
export async function extras(uid: string, t: any, members: any[], items: any[], checks: any[]) {
  const people = members.map((m) => ({ id: m.id as string, name: m.name as string }));
  const ticked = await ticks(t, people, items);
  const countries: string[] = t.origin?.countries ?? [];
  const school: { cc: string; country: string; start: string; end: string; name: string; regions: string[] | null }[] = [];
  if (t.start_date && t.end_date) {
    const years = [...new Set([t.start_date.slice(0, 4), t.end_date.slice(0, 4)])].map(Number);
    for (const cc of countries.slice(0, 3)) for (const y of years)
      for (const h of (await seasons.schoolHolidays(cc, y)) ?? []) if (h.start <= t.end_date && h.end >= t.start_date) school.push({ cc, country: countryName(cc), ...h });
  }
  return {
    me: (await prefsOf(t.id)).get(uid) ?? { available: [], share_ticks: true },
    ticks: Object.fromEntries([...ticked].map(([k, v]) => [k, v])),
    recap: recap(t, people, items, checks, ticked),
    school_holidays: school.slice(0, 20), school_source: school.length ? seasons.SCHOOL_ATTRIBUTION : null,
  };
}

// ---------------------------------------------------------------------------------------------------- proposing
type Home = { who: string; name: string; lat: number; lng: number; me: boolean };
async function cityAt(text: string | null | undefined) {
  const name = String(text ?? "").split(",")[0].trim();
  if (!name) return null;
  return queryOne<{ name: string; cc: string; lat: number; lng: number }>(db(), sql`select name, cc, lat, lng from places where kind = 'city'
    and lower(name) = lower(${name}) and lat is not null order by population desc nulls last limit 1`);
}

/** A meeting point fair to every home: the city that keeps the longest trip shortest (then the total). */
export function fairPoint(homes: Home[], cities: { name: string; cc: string | null; lat: number; lng: number }[]) {
  const score = (c: { lat: number; lng: number }) => {
    const ds = homes.map((h) => km(h.lat, h.lng, c.lat, c.lng));
    return { max: Math.max(...ds), sum: ds.reduce((a, b) => a + b, 0), ds };
  };
  const mid = { name: "Halfway", cc: null, lat: homes.reduce((a, h) => a + h.lat, 0) / homes.length, lng: homes.reduce((a, h) => a + h.lng, 0) / homes.length };
  const ranked = (cities.length ? cities : [mid]).map((c) => ({ c, ...score(c) })).sort((a, b) => a.max - b.max || a.sum - b.sum);
  const out: typeof ranked = [];
  for (const r of ranked) { if (out.every((o) => km(o.c.lat, o.c.lng, r.c.lat, r.c.lng) > 50)) out.push(r); if (out.length === 3) break; }
  return out.map((r) => ({ name: r.c.name, cc: r.c.cc, country: r.c.cc ? countryName(r.c.cc) : null, lat: r.c.lat, lng: r.c.lng,
    longest_km: Math.round(r.max), spread_km: Math.round(r.max - Math.min(...r.ds)), from: homes.map((h, i) => ({ who: h.who, home: h.name, km: Math.round(r.ds[i]) })) }));
}

/** Windows of `days` days inside everyone's dates (people who gave none don't constrain), scored by the season. */
export function windows(days: number, ranges: Range[][], score: (date: string) => { s: number; why: string | null }, from = addDays(today(), 7), span = 365) {
  const ok = (d: string) => ranges.every((rs) => rs.some((r) => r.from <= d && d <= r.to));
  const out: { start: string; end: string; score: number; why: string[] }[] = [];
  for (let i = 0; i < span; i++) {
    const start = addDays(from, i), dates = Array.from({ length: days }, (_, k) => addDays(start, k));
    if (!dates.every(ok)) continue;
    const parts = dates.map(score), why = [...new Set(parts.map((p) => p.why).filter(Boolean) as string[])];
    const dow = new Date(`${start}T12:00:00Z`).getUTCDay();
    out.push({ start, end: dates.at(-1)!, score: parts.reduce((a, p) => a + p.s, 0) / days + (dow === 5 || dow === 6 ? 0.1 : 0), why });
  }
  const picked: typeof out = [];
  for (const w of out.sort((a, b) => b.score - a.score || a.start.localeCompare(b.start)))
    if (picked.every((p) => w.end < p.start || w.start > p.end)) { picked.push(w); if (picked.length === 3) break; }
  return picked.sort((a, b) => a.start.localeCompare(b.start));
}

export async function propose(uid: string, id: string) {
  const t = await access(uid, id);
  const members = await queryRows<any>(db(), sql`select u.id, u.name, u.home_city from trip_members m join "user" u on u.id = m.member_id
    where m.trip_id = ${id} order by (m.role = 'owner') desc, m.added_at`);
  const items = await queryRows<any>(db(), sql`select id, name, lat, lng, ref from trip_items where trip_id = ${id}`);
  const grants = new Map<string, string>();
  for (const m of members) grants.set(m.id, m.id === uid ? "place" : (await grantFor(m.id, uid)).precision);
  // homes: yours from your history (or your profile), the others' only where their circles give you their home city
  const homes: Home[] = [], around: string[] = [];
  for (const m of members) {
    if (m.id === uid) {
      const h = await withMember(uid, async (tx) => ((await trips.cached(tx)).homes ?? []).at(-1) as any);
      const c = h ? { name: h.name, lat: h.lat, lng: h.lng } : await cityAt(m.home_city);
      if (c) homes.push({ who: m.name, name: c.name, lat: c.lat, lng: c.lng, me: true });
      continue;
    }
    const c = rank(grants.get(m.id) as any) >= rank("city") ? await cityAt(m.home_city) : null;
    if (c) homes.push({ who: m.name, name: c.name, lat: c.lat, lng: c.lng, me: false }); else around.push(m.name);
  }
  // a fair meeting point: the biggest cities around everyone's homes
  let meeting: ReturnType<typeof fairPoint> = [];
  if (homes.length >= 2) {
    const lat = homes.map((h) => h.lat), lng = homes.map((h) => h.lng);
    const cities = await queryRows<any>(db(), sql`select name, cc, lat, lng from places where kind = 'city' and lat is not null
      and lat between ${Math.min(...lat) - 3} and ${Math.max(...lat) + 3} and lng between ${Math.min(...lng) - 4} and ${Math.max(...lng) + 4}
      order by population desc nulls last limit 3000`);
    meeting = fairPoint(homes, cities);
  }
  // where: the destination, else the first stop, else the meeting point
  const place = t.place_id ? await queryOne<any>(db(), sql`select id, kind, name, cc, lat, lng from places where id = ${t.place_id}`) : null;
  const first = items.find((i) => i.lat != null);
  const centre = place?.lat != null ? { lat: place.lat, lng: place.lng, name: place.name } : first ? { lat: first.lat, lng: first.lng, name: first.name }
    : meeting[0] ? { lat: meeting[0].lat, lng: meeting[0].lng, name: meeting[0].name } : null;
  const places = centre ? await placesNear(uid, id, centre, members, grants, items) : [];
  // when: the dates each traveller said work (people who gave none are planned around), and the best season there
  const prefs = await prefsOf(id);
  const given = members.filter((m) => (prefs.get(m.id)?.available ?? []).length);
  const season = place ? await seasons.forPlace(place) : centre ? await seasons.near(centre.lat, centre.lng) : null;
  const cc = place?.cc ?? (t.origin?.countries ?? [])[0] ?? null;
  const hol = new Map<string, string>();
  if (cc) for (const y of [new Date().getUTCFullYear(), new Date().getUTCFullYear() + 1]) {
    for (const h of (await seasons.holidays(cc, y)) ?? []) hol.set(h.date, `${h.name} (public holiday)`);
    for (const h of (await seasons.schoolHolidays(cc, y)) ?? []) for (let d = h.start; d <= h.end && d <= `${y + 1}-12-31`; d = addDays(d, 1)) if (!hol.has(d)) hol.set(d, `${h.name} (school holidays${h.regions ? ` in ${h.regions.slice(0, 3).join(", ")}` : ""})`);
  }
  const best = season?.best, peak = season?.community?.peak ?? [];
  const score = (d: string) => {
    const m = Number(d.slice(5, 7)) - 1;
    let s = 0, why: string | null = null;
    if (best?.months.includes(m)) { s += 1; why = `${MONTH[m]} is among the best months there`; }
    if (best?.avoid?.months.includes(m)) { s -= 1; why = `${MONTH[m]} is one of the hardest months for weather`; }
    if (peak.includes(m)) { s -= 0.4; why = why ? `${why}; crowds peak then` : `${MONTH[m]} is when most explorers go`; }
    if (hol.has(d)) { s -= 0.3; why = `${hol.get(d)}: expect crowds`; }
    return { s, why };
  };
  const dates = windows(t.days, given.map((m) => prefs.get(m.id)!.available), score);
  return {
    homes: homes.map((h) => ({ who: h.who, home: h.name, me: h.me })), planned_around: around, meeting, centre, places,
    dates: { windows: dates, from_people: given.map((m) => m.name), without: members.filter((m) => !prefs.get(m.id)?.available?.length).map((m) => m.name),
      season: best ? { text: best.text, basis: best.basis } : null },
  };
}

/** Places near the trip none of the travellers has been to (as far as each one's circles let the viewer know). */
async function placesNear(uid: string, id: string, c: { lat: number; lng: number }, members: any[], grants: Map<string, string>, items: any[]) {
  const box = boxAround(c.lat, c.lng, 60);
  const cands = new Map<string, { key: string; name: string; lat: number; lng: number; ref: string; score: number; why: string[] }>();
  const add = (key: string, x: { name: string; lat: number; lng: number; ref: string }, score: number, why: string) => {
    const cur = cands.get(key);
    if (cur) { cur.score += score; cur.why.push(why); } else cands.set(key, { key, ...x, score, why: [why] });
  };
  for (const s of await queryRows<any>(db(), sql`select collection, id, name, lat, lng from sites where lat between ${box.s} and ${box.n} and lng between ${box.w} and ${box.e} limit 200`))
    add(`site:${s.collection}:${s.id}`, { name: s.name, lat: s.lat, lng: s.lng, ref: `site:${s.collection}:${s.id}` }, 3, "A landmark on the collections");
  for (const p of await queryRows<any>(db(), sql`select p.id, p.name, p.lat, p.lng, max((c.value #>> '{}')::numeric) filter (where c.property = 'notability') sl,
      bool_or(c.property = 'michelin_stars') michelin from places p left join claims c on c.place_id = p.id and c.superseded_at is null and c.status = 'live'
      where p.kind = 'place' and p.lat between ${box.s} and ${box.n} and p.lng between ${box.w} and ${box.e} group by p.id, p.name, p.lat, p.lng limit 400`))
    add(`place:${p.id}`, { name: p.name, lat: p.lat, lng: p.lng, ref: `place:${p.id}` }, 1 + Math.min(4, Number(p.sl ?? 0) / 10),
      p.michelin ? "Michelin-starred" : Number(p.sl ?? 0) >= 10 ? "Notable: many encyclopedias cover it" : "In the open place index");
  for (const v of await votesIn(box)) if (v.members >= 2)
    add(`fsq:${v.id}`, { name: v.name, lat: v.lat, lng: v.lng, ref: `fsq:${v.id}` }, 2 + Math.min(4, v.members), `A favourite of ${v.members} explorers`);
  // your own saved places there (your data, at full precision)
  for (const v of await withMember(uid, (tx) => queryRows<any>(tx, sql`select distinct v.id, v.name, v.lat, v.lng from venues v join list_items li on li.venue_id = v.id
      where v.lat between ${box.s} and ${box.n} and v.lng between ${box.w} and ${box.e} and v.id not in (select venue_id from checkins where venue_id is not null) limit 100`)))
    add(`fsq:${v.id}`, { name: v.name, lat: v.lat, lng: v.lng, ref: `fsq:${v.id}` }, 3, "On your saved list");
  const onTrip = new Set(items.map((i) => i.ref).filter(Boolean));
  const list = [...cands.values()].filter((x) => !onTrip.has(x.ref) && !items.some((i) => i.lat != null && km(i.lat, i.lng, x.lat, x.lng) < 0.1));
  // who has been: you always; others only at "place" precision
  const seen = new Map<string, string[]>();
  for (const m of members) {
    if (rank(grants.get(m.id) as any) < rank("place")) continue;
    const hit = await withMember(m.id, async (tx) => matchSites(await tours.visitedFor(tx), list.map((x) => ({ collection: "x", id: x.key, lat: x.lat, lng: x.lng, r: 0.3 }))).visits.get("x"));
    for (const k of hit?.keys() ?? []) seen.set(k, [...(seen.get(k) ?? []), m.name]);
  }
  const unknown = members.filter((m) => rank(grants.get(m.id) as any) < rank("place")).length;
  return list.filter((x) => !seen.has(x.key)).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)).slice(0, 12)
    .map((x) => ({ name: x.name, lat: x.lat, lng: x.lng, ref: x.ref, km: Math.round(km(c.lat, c.lng, x.lat, x.lng)),
      why: [...new Set(x.why)], none_been: unknown === 0 }));
}

// --------------------------------------------------------------------------------------------- read-only links
const hash = (tok: string) => createHash("sha256").update(tok).digest("hex");
/** A new read-only link for the trip (any earlier one stops working). Only the planner makes one. */
export async function makeLink(uid: string, id: string) {
  await owner(uid, id);
  const tok = randomBytes(18).toString("base64url");
  await db().transaction(async (tx) => {
    await tx.execute(sql`update trip_links set revoked_at = ${now()} where trip_id = ${id} and revoked_at is null`);
    await tx.execute(sql`insert into trip_links(token_hash, trip_id, created_by, created_at) values (${hash(tok)}, ${id}, ${uid}, ${now()})`);
  });
  return { url: `/t/${tok}`, token: tok };
}
export async function revokeLinks(uid: string, id: string) {
  await owner(uid, id);
  const r = await db().execute(sql`update trip_links set revoked_at = ${now()} where trip_id = ${id} and revoked_at is null`);
  return { revoked: r.rowCount ?? 0 };
}
export async function linkState(id: string) {
  const r = await queryOne<any>(db(), sql`select created_at from trip_links where trip_id = ${id} and revoked_at is null order by created_at desc limit 1`);
  return r ? { active: true, since: Number(r.created_at) } : { active: false, since: null };
}
/** What a read-only link shows: the trip's name, place, dates and agenda (places, times, kinds). Nobody's name. */
export async function byLink(tok: string) {
  const l = await queryOne<any>(db(), sql`select trip_id from trip_links where token_hash = ${hash(String(tok))} and revoked_at is null`);
  if (!l) throw bad("This link was turned off, or never existed.", 404);
  const t = await queryOne<any>(db(), sql`select id, title, destination, start_date, end_date, days from planned_trips where id = ${l.trip_id}`);
  const items = await queryRows<any>(db(), sql`select day, position, kind, name, lat, lng, time from trip_items where trip_id = ${t.id} and day > 0 order by day, position, updated_at`);
  const ideas = await queryOne<{ n: number }>(db(), sql`select count(*)::int n from trip_items where trip_id = ${t.id} and day = 0`);
  return { trip: { title: t.title, destination: t.destination, start_date: t.start_date, end_date: t.end_date, days: t.days },
    days: Array.from({ length: t.days }, (_, i) => ({ n: i + 1, date: t.start_date ? addDays(t.start_date, i) : null,
      items: items.filter((x) => x.day === i + 1).map((x) => ({ name: x.name, kind: x.kind, time: x.time, lat: x.lat, lng: x.lng })) })),
    ideas: ideas.n };
}

/** Friends on other servers the planner placed in circles: they can be sent the read-only link, nothing more. */
export async function remoteFriends(uid: string) {
  return (await queryRows<any>(db(), sql`select distinct on (m.actor_id) m.actor_id, a.handle, a.name, a.url, c.name circle from circle_remote_members m
    join circles c on c.id = m.circle_id left join remote_actors a on a.id = m.actor_id where m.owner_id = ${uid} order by m.actor_id, c.position`))
    .map((r) => ({ actor: r.actor_id, handle: r.handle, name: r.name ?? r.handle ?? r.actor_id, url: r.url, circle: r.circle }));
}
