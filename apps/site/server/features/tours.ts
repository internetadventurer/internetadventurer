/**
 * Themed tours: finishable sets of places with a map, progress and a suggested order.
 *
 * Built-in tours (tourdefs.ts) are queries over open data: a collection, a Wikidata query (built into tour_stops by the
 * collections queue) or a curated route. Any built-in tour can be scoped to one country ("unesco-world-heritage~IT").
 * Members make their own tours, fork any tour into one of theirs, and publish them to the community.
 *
 * Progress needs no input: a stop counts as visited when one of the member's checkins, one of their visits (stays found
 * in trackers' points and file imports of any age, and visits added by hand), or a point from their recent location
 * history falls inside its radius (the same matching as the collections). Members can also tick a stop by
 * hand (a visit from before their history begins). A tour they started is marked finished when every stop is done.
 */
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { db, queryOne, queryRows, type Tx } from "../db/client.js";
import { OVERPASS, WIKIDATA_SPARQL } from "../env.js";
import type { FsqClient } from "../fsq/client.js";
import { countryName, km } from "../geo/taxonomy.js";
import { matchSites, visitedVenues, type VisitedVenue } from "./collections.js";
import * as seasons from "./seasons.js";
import { levels } from "./sources.js";
import { TOUR_DEF, TOUR_DEFS, type TourDef } from "./tourdefs.js";

const MAX_OWN = 50, MAX_STOPS = 1000;
const now = () => Math.floor(Date.now() / 1000);
const bad = (message: string, status: 400 | 403 | 404 | 409 = 400) => new HTTPException(status, { message });
const slug = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

type Curated = { version: number; routes: Record<string, { name: string; cc: string; state?: string; lat: number; lng: number; r: number }[]> };
let curatedData: Curated | undefined;
const curated = (): Curated => (curatedData ??= JSON.parse(readFileSync(new URL("../data/tours.json", import.meta.url), "utf8")));

export type Stop = { id: string; ord: number; name: string; cc: string | null; state: string | null; lat: number; lng: number; r: number;
  points?: number[][] | null; ref: string | null; note: string | null; link: string | null; guide?: string | null };
type Resolved = { id: string; def: TourDef | null; cc: string | null; row: any | null };

const linkOf = (ref: string | null) => !ref ? null : /^Q\d+$/.test(ref) ? `https://www.wikidata.org/wiki/${ref}`
  : /^whs-\d+$/.test(ref) ? `https://whc.unesco.org/en/list/${ref.slice(4)}` : null;

// --------------------------------------------------------------------------------------------------- finding
/** A tour by id: a built-in key (optionally "~CC" for one country) or a member's tour, which only its owner sees
 * until it's published. */
export async function resolve(id: string, viewer: string | null = null): Promise<Resolved | null> {
  const [base, cc] = id.split("~");
  const def = TOUR_DEF.get(base);
  if (def) return cc && !/^[A-Z]{2}$/.test(cc) ? null : { id, def, cc: cc ?? null, row: null };
  if (cc) return null;
  const row = await queryOne<any>(db(), sql`select t.*, u.handle, u.name owner_name, u.is_public owner_public from tours t
    join "user" u on u.id = t.owner_id where t.id = ${base}`);
  if (!row || (!row.is_public && row.owner_id !== viewer)) return null;
  return { id, def: null, cc: null, row };
}

/** A tour's stops, in its order (ranked or alphabetical for sets). */
export async function stopsOf(t: Resolved): Promise<Stop[]> {
  const scoped = <T extends { cc: string | null }>(xs: T[]) => (t.cc ? xs.filter((x) => x.cc === t.cc) : xs);
  const from = t.def?.from;
  let rows: any[];
  if (!from) rows = await queryRows(db(), sql`select id, ord, name, cc, state, lat, lng, r, ref, note from tour_stops where tour_id = ${t.id} order by ord, name`);
  else if ("collection" in from) {
    rows = (await queryRows(db(), sql`select id, name, cc, state, lat, lng, r, points, meta from sites where collection = ${from.collection}
        ${t.cc ? sql`and cc = ${t.cc}` : sql``} order by (meta->>'rank')::int nulls last, name limit 5000`))
      .map((s, i) => ({ ...s, ord: i, ref: /^Q\d+$/.test(s.id) ? s.id : s.meta?.whs ? `whs-${s.meta.whs}` : null, note: null }));
  } else if ("wikidata" in from || "overpass" in from) {
    rows = (await queryRows(db(), sql`select id, ord, name, cc, state, lat, lng, r, ref, note, meta from tour_stops where tour_id = ${t.def!.key}
      ${t.cc ? sql`and cc = ${t.cc}` : sql``} order by ord, name`)).map((s) => ({ ...s, points: s.meta?.points ?? null }));
  } else if ("reference" in from) {
    // Michelin stars: the latest award record per restaurant, as facts; the guide is only ever linked
    rows = (await queryRows<any>(db(), sql`select p.id, p.name, p.cc, p.lat, p.lng, c.value from claims c join places p on p.id = c.place_id
        where c.property = ${from.reference} and c.superseded_at is null and c.status = 'live' and p.lat is not null ${t.cc ? sql`and p.cc = ${t.cc}` : sql``}
        order by (c.value->>'stars')::int desc nulls last, p.name limit 3000`))
      .map((r, i) => {
        const n = Number(r.value?.stars) || null, y = r.value?.year ?? null;
        return { id: r.id, ord: i, name: r.name, cc: r.cc, state: null, lat: r.lat, lng: r.lng, r: 0.15, ref: r.id,
          note: `${n ? `${n} Michelin star${n === 1 ? "" : "s"}` : "Michelin-starred"}${y ? ` (${y})` : ""}`,
          guide: `https://guide.michelin.com/en/search?q=${encodeURIComponent(r.name)}` };
      });
  } else {
    rows = scoped((curated().routes[from.curated] ?? []).map((s, i) => ({ id: `${i + 1}-${slug(s.name)}`, ord: i, name: s.name, cc: s.cc,
      state: s.state ?? null, lat: s.lat, lng: s.lng, r: s.r, ref: null, note: null })));
  }
  return rows.map((s) => ({ id: s.id, ord: s.ord ?? 0, name: s.name, cc: s.cc ?? null, state: s.state ?? null, lat: s.lat, lng: s.lng, r: s.r ?? 1,
    points: s.points ?? null, ref: s.ref ?? null, note: s.note ?? null, link: linkOf(s.ref ?? null), guide: s.guide ?? null }));
}

/** What a tour page says about the tour itself. */
export function meta(t: Resolved, total: number) {
  if (t.def) {
    const d = t.def, country = t.cc ? countryName(t.cc) ?? t.cc : null;
    return { id: t.id, key: d.key, kind: "builtin" as const, title: country ? `${d.title}: ${country}` : d.title, blurb: d.blurb, theme: d.theme,
      ordered: d.ordered, source: d.source, source_url: d.sourceUrl ?? null, scope: t.cc ? { cc: t.cc, country } : null, total,
      public: true, owner: null, forked_from: null };
  }
  const r = t.row;
  return { id: t.id, key: null, kind: "member" as const, title: r.title, blurb: r.blurb, theme: "Community", ordered: r.ordered,
    source: "Made by a member from open data and their own picks", source_url: null, scope: null, total, public: r.is_public,
    owner: { id: r.owner_id, name: r.owner_public ? r.owner_name : null, handle: r.owner_public ? r.handle : null }, forked_from: r.forked_from };
}

/** Every built-in tour with its size and how its data is doing, and the tours members published. */
export async function list() {
  const sites = new Map((await queryRows<any>(db(), sql`select collection, count(*)::int n from sites group by collection`)).map((r) => [r.collection, r.n]));
  const stops = new Map((await queryRows<any>(db(), sql`select tour_id, count(*)::int n from tour_stops group by tour_id`)).map((r) => [r.tour_id, r.n]));
  const st = new Map((await queryRows<any>(db(), sql`select source, status, at from site_sources where source like 'tour:%'`)).map((r) => [r.source.slice(5), r]));
  const refs = new Map((await queryRows<any>(db(), sql`select property, count(*)::int n from claims where property = 'michelin_stars'
    and superseded_at is null and status = 'live' group by property`)).map((r) => [r.property, r.n]));
  const builtin = TOUR_DEFS.map((d) => {
    const built = "wikidata" in d.from || "overpass" in d.from;
    const f = d.from;
    const total = "collection" in f ? sites.get(f.collection) ?? 0 : "reference" in f ? refs.get(f.reference) ?? 0
      : "curated" in f ? curated().routes[f.curated]?.length ?? 0 : stops.get(d.key) ?? 0;
    const s = st.get(d.key);
    return { id: d.key, title: d.title, blurb: d.blurb, theme: d.theme, ordered: d.ordered, source: d.source, total,
      status: built ? (s?.status === "ok" ? "ok" : s?.status === "error" ? (total ? "ok" : "error") : "pending") : total ? "ok" : "pending" };
  });
  const community = await queryRows<any>(db(), sql`select t.id, t.title, t.blurb, t.ordered, t.updated_at, t.forked_from,
      (select count(*)::int from tour_stops s where s.tour_id = t.id) total, case when u.is_public then u.name end owner_name, case when u.is_public then u.handle end handle
    from tours t join "user" u on u.id = t.owner_id where t.is_public and u.role in ('admin', 'member') and not coalesce(u.banned, false)
    order by t.updated_at desc limit 200`);
  return { tours: builtin, community: community.map((r) => ({ id: r.id, title: r.title, blurb: r.blurb, ordered: r.ordered, total: r.total,
    forked_from: r.forked_from, by: r.owner_name ? { name: r.owner_name, handle: r.handle } : null })) };
}

/** The best season for a whole tour, when its stops are close enough together to share one (else null). */
export async function season(stops: Stop[]) {
  if (!stops.length) return null;
  const lat = stops.reduce((a, s) => a + s.lat, 0) / stops.length, lng = stops.reduce((a, s) => a + s.lng, 0) / stops.length;
  if (stops.some((s) => km(lat, lng, s.lat, s.lng) > 900)) return null;
  return seasons.near(lat, lng, 400);
}

// ------------------------------------------------------------------------------------------------- building
const point = (wkt: string) => { const m = /Point\(([-\d.eE]+) ([-\d.eE]+)\)/.exec(wkt ?? ""); return m ? [Number(m[2]), Number(m[1])] : null; };
/** Build one Wikidata or Overpass tour into tour_stops (called from collections.build, under its lock). Returns the stop count. */
export async function build(client: FsqClient, _tx: Tx, key: string): Promise<number> {
  const d = TOUR_DEF.get(key);
  if (d && "overpass" in d.from) return buildRoute(client, key, d.from);
  if (!d || !("wikidata" in d.from)) throw new Error(`no open-data tour ${key}`);
  const from = d.from;
  const res = await client.fetchJson(`${WIKIDATA_SPARQL()}?format=json&query=${encodeURIComponent(from.wikidata)}`);
  const by = new Map<string, any>();
  for (const b of res?.results?.bindings ?? []) {
    const p = point(b.coord?.value), id = String(b.item?.value ?? "").split("/").pop()!, name = b.itemLabel?.value ?? "";
    if (!p || !id || by.has(id) || !name || /^Q\d+$/.test(name)) continue;
    const designation = b.designation?.value ? String(b.designation.value).replace(/^./, (c: string) => c.toUpperCase()) : null;
    by.set(id, { id, name, cc: b.iso?.value ?? null, lat: p[0], lng: p[1], links: Number(b.links?.value) || 0, note: designation });
  }
  const rows = [...by.values()].sort((a, b) => b.links - a.links || a.name.localeCompare(b.name)).slice(0, from.limit)
    .map((r, i) => ({ tour_id: key, id: r.id, ord: i, name: r.name, cc: r.cc, lat: r.lat, lng: r.lng, r: from.r, ref: r.id, note: r.note, meta: null }));
  if (!rows.length) throw new Error("Wikidata returned nothing for this tour");
  await saveBuilt(key, rows);
  return rows.length;
}

/** Stops are shared and server-owned: written on the server's own connection, not the member's. */
async function saveBuilt(key: string, rows: Record<string, unknown>[]) {
  await db().transaction(async (t) => {
    await t.execute(sql`delete from tour_stops where tour_id = ${key}`);
    for (let i = 0; i < rows.length; i += 500)
      await t.execute(sql`insert into tour_stops(tour_id, id, ord, name, cc, lat, lng, r, ref, note, meta)
        select tour_id, id, ord, name, cc, lat, lng, r, ref, note, meta from json_to_recordset(${JSON.stringify(rows.slice(i, i + 500))}::json)
          as x(tour_id text, id text, ord int, name text, cc text, lat float8, lng float8, r float8, ref text, note text, meta jsonb)`);
  });
}

/**
 * A route relation as an ordered tour: the centres of its ways, chained nearest-next from the route's start, cut into
 * stretches of about `stepKm`. Each stretch is one stop, matched along its own points (every ~2 km), so a visit
 * anywhere on it ticks it. Only sampled points are kept (an insubstantial extract, credited to OpenStreetMap), and
 * only while the osm_routes source is at "store".
 */
async function buildRoute(client: FsqClient, key: string, from: { overpass: string; start: [number, number]; stepKm: number; short: string }) {
  if ((await levels()).osm_routes !== "store") throw new Error("OpenStreetMap routes are set to link only (Admin › Sources)");
  const res = await client.fetchJson(`${OVERPASS()}?data=${encodeURIComponent(from.overpass)}`);
  const left = ((res?.elements ?? []) as any[]).map((e) => e.center ?? (e.lat != null ? { lat: e.lat, lon: e.lon } : null))
    .filter((c): c is { lat: number; lon: number } => c != null && Number.isFinite(c.lat) && Number.isFinite(c.lon)).map((c) => ({ lat: c.lat, lng: c.lon }));
  if (left.length < 2) throw new Error("Overpass returned no route for this tour");
  // nearest-next from the start: the ways of a relation come in id order, not along the route
  const path: { lat: number; lng: number }[] = [];
  let cur = { lat: from.start[0], lng: from.start[1] };
  while (left.length) {
    let bi = 0, bd = Infinity;
    left.forEach((p, i) => { const d = km(cur.lat, cur.lng, p.lat, p.lng); if (d < bd) { bd = d; bi = i; } });
    cur = left.splice(bi, 1)[0]; path.push(cur);
  }
  // walk the path, a point every ~2 km, a new stretch every stepKm
  const stretches: { pts: number[][]; start: number }[] = [{ pts: [[path[0].lat, path[0].lng]], start: 0 }];
  let dist = 0, lastPt = path[0];
  for (let i = 1; i < path.length; i++) {
    const leg = km(path[i - 1].lat, path[i - 1].lng, path[i].lat, path[i].lng);
    if (leg > 150) continue;   // a stray far-away member: skip rather than jump
    dist += leg;
    const st = stretches.at(-1)!;
    if (dist - st.start >= from.stepKm) stretches.push({ pts: [[path[i].lat, path[i].lng]], start: dist });
    else if (km(lastPt.lat, lastPt.lng, path[i].lat, path[i].lng) >= 2) st.pts.push([path[i].lat, path[i].lng]);
    else continue;
    lastPt = path[i];
  }
  const r5 = (x: number) => Math.round(x * 1e5) / 1e5;
  const rows = stretches.map((s, i) => {
    const mid = s.pts[Math.floor(s.pts.length / 2)], end = i + 1 < stretches.length ? stretches[i + 1].start : dist;
    return { tour_id: key, id: `km-${Math.round(s.start)}`, ord: i, name: `${from.short} km ${Math.round(s.start)}–${Math.round(end)}`, cc: "US",
      lat: r5(mid[0]), lng: r5(mid[1]), r: 2, ref: null, note: `About ${Math.max(1, Math.round(end - s.start))} km`,
      meta: { points: s.pts.slice(0, 60).map(([a, b]) => [r5(a), r5(b)]) } };
  });
  await saveBuilt(key, rows);
  return rows.length;
}

// ------------------------------------------------------------------------------------------------- progress
/** Everywhere the member has been: venues they checked in at, and ~1 km cells of their recent location history. */
export async function visitedFor(tx: Tx): Promise<VisitedVenue[]> {
  const cells = await queryRows<any>(tx, sql`select round(lat::numeric, 2)::float8 lat, round(lng::numeric, 2)::float8 lng, count(*)::int n,
      min(t)::float8 first, max(t)::float8 last from points where flag is null group by 1, 2 limit 100000`);
  // visits: stays found in points (trackers and file imports, however old) and visits added by hand
  const stays = await queryRows<any>(tx, sql`select id, coalesce(name, 'a visit') name, lat, lng, start_t::float8 first, end_t::float8 last
    from visits order by start_t desc limit 100000`);
  return [...(await visitedVenues(tx)), ...cells.map((c) => ({ id: `pt:${c.lat},${c.lng}`, name: "your location history", lat: c.lat, lng: c.lng,
    n: c.n, first: c.first, last: c.last })), ...stays.map((v) => ({ id: `visit:${v.id}`, name: v.name, lat: v.lat, lng: v.lng, n: 1, first: v.first, last: v.last }))];
}

/** Nearest-neighbour order through the stops left, from a starting point. */
function route(from: { lat: number; lng: number }, stops: Stop[]) {
  const left = [...stops.slice(0, 400)], out: Stop[] = [];
  let cur = from;
  while (left.length) {
    let bi = 0, bd = Infinity;
    left.forEach((s, i) => { const d = km(cur.lat, cur.lng, s.lat, s.lng); if (d < bd) { bd = d; bi = i; } });
    cur = left[bi]; out.push(left.splice(bi, 1)[0]);
  }
  return out;
}

/** A member's progress on a tour: each stop's visit (how and when), what's left, the next stop and a suggested order. */
export async function progress(tx: Tx, t: Resolved, stops: Stop[], home: { name: string; lat: number; lng: number } | null, vs?: VisitedVenue[]) {
  const visits = matchSites(vs ?? await visitedFor(tx), stops.map((s) => ({ collection: "t", id: s.id, lat: s.lat, lng: s.lng, r: s.r, points: s.points })))
    .visits.get("t") ?? new Map();
  const ticks = new Map((await queryRows<any>(tx, sql`select stop_id, at from tour_ticks where tour_id = ${t.id}`)).map((r) => [r.stop_id, Number(r.at)]));
  const run = await queryOne<any>(tx, sql`select started_at, finished_at from tour_progress where tour_id = ${t.id}`);
  const by: Record<string, { how: "checkin" | "import" | "visit" | "ticked"; when: number | null; venue: string | null; ticked: boolean }> = {};
  for (const s of stops) {
    const v = visits.get(s.id), tick = ticks.get(s.id);
    const how = v?.venue_id.startsWith("pt:") ? "import" : v?.venue_id.startsWith("visit:") ? "visit" : "checkin";
    if (v) by[s.id] = { how, when: Number(v.first) || null, venue: how === "import" ? null : v.venue, ticked: tick != null };
    else if (tick != null) by[s.id] = { how: "ticked", when: tick, venue: null, ticked: true };
  }
  const left = stops.filter((s) => !by[s.id]), done = stops.length - left.length;
  let finished = run?.finished_at ?? null;
  if (run && !left.length && stops.length && !finished) {
    finished = now();
    await tx.execute(sql`update tour_progress set finished_at = ${finished} where tour_id = ${t.id}`);
  }
  // where to go next: the next stop in order for a route, else the nearest one left (from home, or from where you last were)
  const last = stops.filter((s) => by[s.id]?.when).sort((a, b) => (by[b.id].when ?? 0) - (by[a.id].when ?? 0))[0];
  const origin = home ?? (last ? { name: last.name, lat: last.lat, lng: last.lng } : null);
  const ordered = Boolean(t.def?.ordered ?? t.row?.ordered);
  const order = ordered ? left : origin ? route(origin, left) : left;
  const next = order[0] ?? null;
  return {
    started: run ? Number(run.started_at) : null, finished: finished ? Number(finished) : null,
    done, total: stops.length, pct: stops.length ? Math.round((1000 * done) / stops.length) / 10 : 0,
    stops: by,
    next: next && { id: next.id, name: next.name, lat: next.lat, lng: next.lng,
      km: origin ? Math.round(km(origin.lat, origin.lng, next.lat, next.lng)) : null, from: origin?.name ?? null,
      why: ordered ? "the next stop along the route" : origin ? `the closest stop left, from ${home ? "home" : last!.name}` : "the first stop left",
      season: await seasons.near(next.lat, next.lng) },
    order: ordered ? null : order.slice(0, 400).map((s) => s.id),
  };
}

export async function start(tx: Tx, id: string) {
  await tx.execute(sql`insert into tour_progress(tour_id, started_at) values (${id}, ${now()}) on conflict (user_id, tour_id) do nothing`);
  return { started: true };
}
export async function leave(tx: Tx, id: string) {
  await tx.execute(sql`delete from tour_progress where tour_id = ${id}`);
  return { started: false };
}
export async function tick(tx: Tx, id: string, stopId: string, on: boolean) {
  if (on) await tx.execute(sql`insert into tour_ticks(tour_id, stop_id, at) values (${id}, ${stopId}, ${now()}) on conflict (user_id, tour_id, stop_id) do nothing`);
  else await tx.execute(sql`delete from tour_ticks where tour_id = ${id} and stop_id = ${stopId}`);
  return { ticked: on };
}

/** The tours a member started, with progress each. */
export async function mine(tx: Tx, uid: string, home: { name: string; lat: number; lng: number } | null) {
  const runs = await queryRows<any>(tx, sql`select tour_id, started_at, finished_at from tour_progress order by started_at desc`);
  const vs = runs.length ? await visitedFor(tx) : [];
  const started = [];
  for (const r of runs) {
    const t = await resolve(r.tour_id, uid);
    if (!t) continue;
    const stops = await stopsOf(t), p = await progress(tx, t, stops, home, vs);
    started.push({ id: t.id, title: meta(t, stops.length).title, done: p.done, total: p.total, pct: p.pct, started: p.started, finished: p.finished,
      next: p.next && { name: p.next.name, km: p.next.km } });
  }
  const own = await queryRows<any>(db(), sql`select t.id, t.title, t.blurb, t.ordered, t.is_public, t.forked_from, t.updated_at,
    (select count(*)::int from tour_stops s where s.tour_id = t.id) total from tours t where t.owner_id = ${uid} order by t.updated_at desc`);
  return { started, own: own.map((r) => ({ id: r.id, title: r.title, blurb: r.blurb, ordered: r.ordered, public: r.is_public, forked_from: r.forked_from, total: r.total })) };
}

// ------------------------------------------------------------------------------------------- members' tours
type StopInput = { name?: string; lat?: number; lng?: number; cc?: string | null; note?: string | null; ref?: string | null; r?: number };
function cleanStop(s: StopInput) {
  const name = String(s.name ?? "").trim().slice(0, 120), lat = Number(s.lat), lng = Number(s.lng);
  if (!name) throw bad("Every stop needs a name.");
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw bad(`"${name}" needs a latitude and longitude.`);
  return { name, lat, lng, cc: s.cc && /^[A-Z]{2}$/.test(s.cc) ? s.cc : null, note: s.note ? String(s.note).slice(0, 300) : null,
    ref: s.ref ? String(s.ref).slice(0, 60) : null, r: Math.min(20, Math.max(0.2, Number(s.r) || 1)) };
}
async function own(uid: string, id: string) {
  const r = await queryOne<any>(db(), sql`select * from tours where id = ${id} and owner_id = ${uid}`);
  if (!r) throw bad("That tour isn't one of yours.", 404);
  return r;
}
async function writeStops(id: string, stops: ReturnType<typeof cleanStop>[]) {
  await db().transaction(async (t) => {
    await t.execute(sql`delete from tour_stops where tour_id = ${id}`);
    const rows = stops.map((s, i) => ({ tour_id: id, id: `${i + 1}-${randomBytes(3).toString("hex")}`, ord: i, ...s }));
    for (let i = 0; i < rows.length; i += 500)
      await t.execute(sql`insert into tour_stops(tour_id, id, ord, name, cc, lat, lng, r, ref, note)
        select tour_id, id, ord, name, cc, lat, lng, r, ref, note from json_to_recordset(${JSON.stringify(rows.slice(i, i + 500))}::json)
          as x(tour_id text, id text, ord int, name text, cc text, lat float8, lng float8, r float8, ref text, note text)`);
  });
  await db().execute(sql`update tours set updated_at = ${now()} where id = ${id}`);
}

export async function create(uid: string, b: { title?: string; blurb?: string; ordered?: boolean; stops?: StopInput[] }, forkedFrom: string | null = null) {
  const n = await queryOne<{ n: number }>(db(), sql`select count(*)::int n from tours where owner_id = ${uid}`);
  if (n.n >= MAX_OWN) throw bad(`You have ${MAX_OWN} tours; delete one first.`, 409);
  const title = String(b.title ?? "").trim().slice(0, 100);
  if (!title) throw bad("Give the tour a title.");
  const stops = (b.stops ?? []).slice(0, MAX_STOPS).map(cleanStop);
  const id = `t-${randomBytes(6).toString("base64url")}`;
  await db().execute(sql`insert into tours(id, owner_id, title, blurb, ordered, is_public, forked_from, created_at, updated_at)
    values (${id}, ${uid}, ${title}, ${b.blurb ? String(b.blurb).slice(0, 500) : null}, ${Boolean(b.ordered)}, false, ${forkedFrom}, ${now()}, ${now()})`);
  if (stops.length) await writeStops(id, stops);
  return { id };
}
/** Copy any tour you can see (a built-in one, scoped or not, or a published one) into a tour of your own. */
export async function fork(uid: string, id: string) {
  const t = await resolve(id, uid);
  if (!t) throw bad("No such tour.", 404);
  const stops = await stopsOf(t), m = meta(t, stops.length);
  if (stops.length > MAX_STOPS) throw bad(`This tour has ${stops.length} stops; scope it to one country first (up to ${MAX_STOPS}).`, 409);
  return create(uid, { title: `${m.title} (my version)`.slice(0, 100), blurb: m.blurb ?? undefined, ordered: m.ordered,
    stops: stops.map((s) => ({ name: s.name, lat: s.lat, lng: s.lng, cc: s.cc, note: s.note, ref: s.ref, r: s.r })) }, id);
}
export async function update(uid: string, id: string, b: { title?: string; blurb?: string | null; ordered?: boolean; public?: boolean }) {
  const r = await own(uid, id);
  const title = b.title != null ? String(b.title).trim().slice(0, 100) : r.title;
  if (!title) throw bad("Give the tour a title.");
  const pub = b.public != null ? Boolean(b.public) : r.is_public;
  if (pub && !r.is_public) {
    const n = await queryOne<{ n: number }>(db(), sql`select count(*)::int n from tour_stops where tour_id = ${id}`);
    if (n.n < 2) throw bad("Add at least two stops before publishing.", 409);
  }
  await db().execute(sql`update tours set title = ${title}, blurb = ${b.blurb !== undefined ? (b.blurb ? String(b.blurb).slice(0, 500) : null) : r.blurb},
    ordered = ${b.ordered != null ? Boolean(b.ordered) : r.ordered}, is_public = ${pub}, updated_at = ${now()} where id = ${id}`);
  return { ok: true, public: pub };
}
export async function setStops(uid: string, id: string, stops: StopInput[]) {
  await own(uid, id);
  if (!Array.isArray(stops)) throw bad("Send the stops as a list.");
  if (stops.length > MAX_STOPS) throw bad(`Up to ${MAX_STOPS} stops.`);
  await writeStops(id, stops.map(cleanStop));
  return { ok: true, total: stops.length };
}
export async function addStop(uid: string, id: string, s: StopInput) {
  await own(uid, id);
  const st = cleanStop(s);
  const n = await queryOne<{ n: number; ord: number }>(db(), sql`select count(*)::int n, coalesce(max(ord), -1)::int ord from tour_stops where tour_id = ${id}`);
  if (n.n >= MAX_STOPS) throw bad(`Up to ${MAX_STOPS} stops.`, 409);
  const sid = `${n.ord + 2}-${randomBytes(3).toString("hex")}`;
  await db().execute(sql`insert into tour_stops(tour_id, id, ord, name, cc, lat, lng, r, ref, note)
    values (${id}, ${sid}, ${n.ord + 1}, ${st.name}, ${st.cc}, ${st.lat}, ${st.lng}, ${st.r}, ${st.ref}, ${st.note})`);
  await db().execute(sql`update tours set updated_at = ${now()} where id = ${id}`);
  return { id: sid };
}
export async function removeStop(uid: string, id: string, stopId: string) {
  await own(uid, id);
  await db().execute(sql`delete from tour_stops where tour_id = ${id} and id = ${stopId}`);
  return { ok: true };
}
export async function remove(uid: string, id: string) {
  await own(uid, id);
  await db().transaction(async (t) => {
    await t.execute(sql`delete from tour_stops where tour_id = ${id}`);
    await t.execute(sql`delete from tours where id = ${id}`);
  });
  return { ok: true };
}

/** Stops of members' tours whose tour is gone (deleted with its owner's account): removed at once after an account is
 * deleted, and by the clean-up's "Stops of deleted tours" rule for anything else. Built-in tours' keys never start "t-". */
export async function dropOrphanStops() {
  const r = await db().execute(sql`delete from tour_stops s where s.tour_id like 't-%' and not exists (select 1 from tours t where t.id = s.tour_id)`);
  return r.rowCount ?? 0;
}
