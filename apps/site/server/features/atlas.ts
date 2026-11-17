/**
 * Atlas: administrative boundaries for every country in the archive, every place assigned to macro-region →
 * region (state / autonomous region) → province / county, and coverage stats.
 *
 * Boundaries (geoBoundaries gbOpen, CC BY 4.0 / source licences) are public data, so they are built once per
 * country and shared by every member (atlas_countries, boundaries, areas); each member only keeps which area
 * their own places fall in (venue_areas). Levels differ by country (Italy: ADM1 = 5 macro-regions, ADM2 = 20
 * regions, ADM3 = provinces; US: ADM1 = states, ADM2 = counties), so the region level is the one whose unit count
 * best matches GeoNames' admin-1 count, the province level is the one below it and the macro level the one above
 * (or the curated macros table). Region names come from a vote of GeoNames reference points inside each polygon,
 * so they match the admin-1 normalization exactly.
 */
import { SAVED_OR_LIKED } from "../fsq/lists.js";
import turfArea from "@turf/area";
import bboxOf from "@turf/bbox";
import pip from "@turf/boolean-point-in-polygon";
import { featureCollection, point } from "@turf/helpers";
import pointOnFeature from "@turf/point-on-feature";
import ptToPoly from "@turf/point-to-polygon-distance";
import simplify from "@turf/simplify";
import union from "@turf/union";
import { sql } from "drizzle-orm";
import Flatbush from "flatbush";
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from "geojson";
import { queryRows, type Tx } from "../db/client.js";
import { nowInt } from "../db/kv.js";
import { BOUNDARIES_META, OSM_SEARCH } from "../env.js";
import { BEST_SQL } from "./best.js";
import type { FsqClient } from "../fsq/client.js";
import { admin1Names, admin1Points, tidy } from "../geo/admin1.js";
import { countries, countryName, MACRO_EN, macroOf, regionOf } from "../geo/taxonomy.js";
import { ratingsOn } from "./switches.js";

const SIMPLIFY = 0.004;   // degrees (~400 m): plenty for a dashboard choropleth
const NEAREST = 0.05;     // snap places just off a simplified coastline (~5 km)
const LEVELS = ["macro", "region", "province"] as const;
type Poly = Feature<Polygon | MultiPolygon>;

const ARTICLES = new Set(["Illes", "Islas", "Les", "La", "Las", "Los", "El", "A", "O", "As", "Os", "Il", "Lo", "Le", "The"]);
/** Official 'Balears, Illes' / 'Coruña, A' -> 'Illes Balears' / 'A Coruña'. */
function display(name: string): string {
  const i = name.lastIndexOf(", ");
  if (i < 0) return name;
  const head = name.slice(0, i), tail = name.slice(i + 2);
  return ARTICLES.has(tail) ? `${tail} ${head}` : name;
}

const iso3 = (cc: string) => (countries()[cc.toUpperCase()]?.iso3 as string | undefined) ?? null;

type AtlasStatus = { status: string; at: number; [k: string]: unknown };

/** Bump when the boundary source or build changes: "none" results from an older build are retried. */
export const ATLAS_V = 3;
/** Fresh = built OK within a year, or confirmed empty by this build version within 30 days. */
export const atlasFresh = (st: AtlasStatus | null) => !!st && st.status !== "pending" && (st.status === "ok"
  ? st.at > nowInt() - 365 * 86400 : (st as any).v === ATLAS_V && st.at > nowInt() - 30 * 86400);

export async function status(tx: Tx, cc: string): Promise<AtlasStatus | null> {
  const r = (await queryRows(tx, sql`select status, at, info from atlas_countries where cc = ${cc.toUpperCase()}`))[0];
  return r ? { ...(r.info ?? {}), status: r.status, at: r.at } : null;
}

export async function geojson(tx: Tx, cc: string, level: string): Promise<FeatureCollection | null> {
  const r = (await queryRows(tx, sql`select geojson from boundaries where cc = ${cc.toUpperCase()} and level = ${level}`))[0];
  return r?.geojson ?? null;
}

// ------------------------------------------------------------------------------------------------ geometry ---
const round4 = (o: any): any => typeof o === "number" ? Math.round(o * 1e4) / 1e4 : Array.isArray(o) ? o.map(round4) : o;

function simplified(f: any): Poly | null {
  try {
    if (!f?.geometry || !["Polygon", "MultiPolygon"].includes(f.geometry.type)) return null;
    return simplify(f, { tolerance: SIMPLIFY, highQuality: false }) as Poly;
  } catch { return null; }
}

/** Spatial index over polygons: which polygon contains a point, else the nearest within `maxDeg`. */
class Index {
  private fb: Flatbush;
  private polys: Poly[];
  constructor(polys: Poly[]) {
    this.polys = polys;
    this.fb = new Flatbush(Math.max(1, polys.length));
    for (const p of polys) { const [a, b, c, d] = bboxOf(p); this.fb.add(a, b, c, d); }
    if (!polys.length) this.fb.add(0, 0, 0, 0);
    this.fb.finish();
  }
  within(lng: number, lat: number): number | null {
    for (const i of this.fb.search(lng, lat, lng, lat)) if (this.polys[i] && pip([lng, lat], this.polys[i])) return i;
    return null;
  }
  nearest(lng: number, lat: number, maxDeg: number): number | null {
    let best: number | null = null, bestD = Infinity;
    for (const i of this.fb.search(lng - maxDeg, lat - maxDeg, lng + maxDeg, lat + maxDeg)) {
      if (!this.polys[i]) continue;
      const d = Math.max(0, ptToPoly(point([lng, lat]), this.polys[i], { units: "degrees" }));
      if (d <= maxDeg && d < bestD) { best = i; bestD = d; }
    }
    return best;
  }
  locate(lng: number, lat: number, maxDeg: number): number | null {
    return this.within(lng, lat) ?? this.nearest(lng, lat, maxDeg);
  }
}

const merge = (gs: Poly[]): Poly => gs.length === 1 ? gs[0] : ((union(featureCollection(gs)) as Poly | null) ?? gs[0]);
const surface = (g: Poly) => pointOnFeature(g).geometry.coordinates as [number, number];
const km2 = (g: Poly) => Math.round(turfArea(g) / 1e5) / 10;

/** Index of the parent polygon containing each child's representative point (nearest as fallback). */
function parents(children: Poly[], parentsGeoms: Poly[]): (number | null)[] {
  const idx = new Index(parentsGeoms);
  return children.map((g) => { const [x, y] = surface(g); return idx.locate(x, y, 0.5); });
}

/** Download, pick levels, name, simplify and store one country's boundaries (once for everyone); then assign
 * this member's places. A country another member built in the last year is reused as it is. */
export async function build(client: FsqClient, tx: Tx, ccIn: string): Promise<void> {
  const cc = ccIn.toUpperCase();
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"atlas:" + cc}))`);
  const known = await status(tx, cc);
  if (atlasFresh(known)) { await assign(tx, cc, true); return; }

  const code = iso3(cc);
  let meta = code ? await client.fetchJson(BOUNDARIES_META().replace("{iso3}", code)) : null;
  if (meta && !Array.isArray(meta)) meta = [meta];
  const levels = new Map<number, any>();
  for (const m of meta ?? []) {
    const t = String(m.boundaryType ?? "");
    if (/^ADM\d+$/.test(t) && Number(t.slice(3)) >= 1 && m.simplifiedGeometryGeoJSON) levels.set(Number(t.slice(3)), m);
  }
  const save = async (st: string, info: object) => tx.execute(sql`insert into atlas_countries(cc, status, at, info)
    values (${cc}, ${st}, ${nowInt()}, ${JSON.stringify({ ...info, v: ATLAS_V })}::jsonb)
    on conflict (cc) do update set status = excluded.status, at = excluded.at, info = excluded.info`);
  if (!levels.size) {   // fallback: one OpenStreetMap polygon per GeoNames first-level division
    const feats = await osmRegions(client, cc);
    if (feats.length >= 2) levels.set(1, { admUnitCount: feats.length, features: feats,
      boundarySource: "OpenStreetMap (Nominatim)", boundaryLicense: "ODbL 1.0" });
  }
  if (!levels.size) { await save("none", { detail: "no boundaries in geoBoundaries or OpenStreetMap" }); return; }

  const n1 = Math.max(1, admin1Names(cc).size);
  const count = (l: number) => Math.max(1, Number(levels.get(l).admUnitCount) || 1);
  const regionLvl = [...levels.keys()].sort((a, b) =>
    Math.abs(Math.log(count(a) / n1)) - Math.abs(Math.log(count(b) / n1)) || a - b)[0];
  const provLvl = levels.has(regionLvl + 1) ? regionLvl + 1 : null;
  const macroLvl = levels.has(regionLvl - 1) && count(regionLvl - 1) >= 2 && count(regionLvl - 1) <= count(regionLvl) / 2
    ? regionLvl - 1 : null;
  const raw = new Map<number, any[]>();
  for (const l of [macroLvl, regionLvl, provLvl]) if (l)
    raw.set(l, levels.get(l).features ?? ((await client.fetchJson(levels.get(l).simplifiedGeometryGeoJSON)) ?? {}).features ?? []);

  // regions: name by GeoNames vote, then dissolve polygons that share a name
  const rsrc = raw.get(regionLvl)!.map((f) => [f, simplified(f)] as const).filter(([, g]) => g);
  const rgeoms = rsrc.map(([, g]) => g!);
  const votes = rgeoms.map(() => new Map<string, number>());
  const ridx = new Index(rgeoms);
  for (const [la, lo, name] of admin1Points(cc)) {
    const gi = ridx.within(lo, la);
    if (gi != null) votes[gi].set(name, (votes[gi].get(name) ?? 0) + 1);
  }
  const names = rsrc.map(([f], i) => votes[i].size
    ? [...votes[i]].sort((a, b) => b[1] - a[1])[0][0] : tidy(f.properties?.shapeName ?? "?"));
  const byName = new Map<string, Poly[]>();
  names.forEach((n, i) => byName.set(n, [...(byName.get(n) ?? []), rgeoms[i]]));
  const regionNames = [...byName.keys()];
  const regionGeoms = [...byName.values()].map(merge);

  // macro-regions: the level above when published, otherwise the curated table
  let regionMacro: (string | null)[] = regionNames.map((r) => macroOf(cc, r));
  if (macroLvl) {
    const mf = raw.get(macroLvl)!;
    const mg = mf.map(simplified);
    const ok = mg.map((g, i) => [g, i] as const).filter(([g]) => g);
    const par = parents(regionGeoms, ok.map(([g]) => g!));
    const fromLevel = par.map((p) => { if (p == null) return null; const n = mf[ok[p][1]].properties?.shapeName; return MACRO_EN[n] ?? n ?? null; });
    if (regionMacro.filter(Boolean).length < regionNames.length * 0.8) regionMacro = fromLevel; // prefer curated English set when it fits
  }

  // provinces / counties: parent region by containment
  const prov: [number, string, Poly][] = [];
  if (provLvl) {
    const pf = raw.get(provLvl)!.map((f) => [f, simplified(f)] as const).filter(([, g]) => g);
    const par = parents(pf.map(([, g]) => g!), regionGeoms);
    const seen = new Map<string, number>();
    pf.forEach(([f, g], k) => {
      const ri = par[k];
      if (ri == null) return;
      const name = display(String(f.properties?.shapeName ?? "?").trim());
      const n = (seen.get(`${ri}|${name}`) ?? 0) + 1;
      seen.set(`${ri}|${name}`, n);
      prov.push([ri, n === 1 ? name : `${name} (${n})`, g!]);
    });
  }

  // macro polygons = union of their regions (always consistent with the regions shown)
  const macroGroups = new Map<string, Poly[]>();
  regionMacro.forEach((m, i) => { if (m) macroGroups.set(m, [...(macroGroups.get(m) ?? []), regionGeoms[i]]); });

  const rows: (string | number | null)[][] = [];
  const fc = (feats: [object, Poly][]) => ({ type: "FeatureCollection", features: feats.map(([props, g], id) =>
    ({ type: "Feature", id, properties: props, geometry: { type: g.geometry.type, coordinates: round4(g.geometry.coordinates) } })) });
  const out = new Map<string, object>();
  out.set("region", fc(regionNames.map((n, i) => [{ key: n, name: n, macro: regionMacro[i] }, regionGeoms[i]])));
  regionNames.forEach((n, i) => { const [x, y] = surface(regionGeoms[i]); rows.push(["region", n, n, n, regionMacro[i], y, x, km2(regionGeoms[i])]); });
  if (macroGroups.size) {
    const mp = [...macroGroups].map(([m, gs]) => [m, merge(gs)] as const);
    out.set("macro", fc(mp.map(([m, g]) => [{ key: m, name: m, macro: m }, g])));
    for (const [m, g] of mp) { const [x, y] = surface(g); rows.push(["macro", m, m, null, m, y, x, km2(g)]); }
  }
  if (prov.length) {
    out.set("province", fc(prov.map(([ri, name, g]) => [{ key: `${regionNames[ri]}|${name}`, name, region: regionNames[ri],
      macro: regionMacro[ri] }, g])));
    for (const [ri, name, g] of prov) {
      const [x, y] = surface(g);
      rows.push(["province", `${regionNames[ri]}|${name}`, name, regionNames[ri], regionMacro[ri], y, x, km2(g)]);
    }
  }
  await tx.execute(sql`delete from boundaries where cc = ${cc}`);
  for (const [level, data] of out)
    await tx.execute(sql`insert into boundaries(cc, level, geojson) values (${cc}, ${level}, ${JSON.stringify(data)}::jsonb)`);
  await tx.execute(sql`delete from areas where cc = ${cc}`);
  for (let i = 0; i < rows.length; i += 500)
    await tx.execute(sql`insert into areas(cc, level, key, name, region, macro, lat, lng, km2)
      select ${cc}, level, key, name, region, macro, lat, lng, km2 from json_to_recordset(${JSON.stringify(rows.slice(i, i + 500)
        .map(([level, key, name, region, macro, lat, lng, a]) => ({ level, key, name, region, macro, lat, lng, km2: a })))}::json)
        as x(level text, key text, name text, region text, macro text, lat float8, lng float8, km2 float8)`);
  const reg = levels.get(regionLvl);
  await save("ok", { levels: { macro: macroGroups.size > 0, region: true, province: prov.length > 0 },
    adm: { macro: macroLvl, region: regionLvl, province: provLvl },
    counts: { macro: macroGroups.size, region: regionNames.length, province: prov.length },
    source: reg.boundarySource ?? null, license: reg.boundaryLicense ?? null });
  await assign(tx, cc, true);
}

/** First-level divisions from OpenStreetMap: GeoNames gives the names, Nominatim the simplified polygons
 * (paced by the 'geo' rate group; Nominatim asks for at most one request a second). */
async function osmRegions(client: FsqClient, cc: string): Promise<any[]> {
  const names = [...admin1Names(cc)].slice(0, 60), out: any[] = [];
  for (const name of names) {
    const q = new URLSearchParams({ q: `${name}, ${countryName(cc)}`, countrycodes: cc.toLowerCase(), featureType: "state",
      polygon_geojson: "1", polygon_threshold: "0.01", format: "geojson", limit: "1" });
    const fc = await client.fetchJson(`${OSM_SEARCH()}?${q}`).catch(() => null);
    const f = fc?.features?.[0];
    if (f && /Polygon$/.test(f.geometry?.type ?? "")) out.push({ type: "Feature", properties: { shapeName: name }, geometry: f.geometry });
    if (OSM_SEARCH().includes("openstreetmap.org")) await new Promise((r) => setTimeout(r, 1100));
  }
  return out;
}

/** Put every place of a country (this member's) into its region/province polygon. Returns places assigned. */
export async function assign(tx: Tx, ccIn: string, force = false): Promise<number> {
  const cc = ccIn.toUpperCase();
  if ((await status(tx, cc))?.status !== "ok") return 0;
  const places = await queryRows(tx, sql`select id, lat, lng from venues where cc = ${cc} and lat is not null
    and (${force} or id not in (select venue_id from venue_areas))`);
  if (!places.length) return 0;
  const locate = async (level: string) => {
    const fc = await geojson(tx, cc, level);
    if (!fc) return places.map(() => null);
    const feats = fc.features as Poly[];
    const idx = new Index(feats);
    return places.map((p) => { const i = idx.locate(p.lng, p.lat, NEAREST); return i == null ? null : (feats[i].properties as any); });
  };
  const regs = await locate("region"), provs = await locate("province");
  const upd = places.map((p, i) => {
    const rp = regs[i], pp = provs[i];
    return { venue_id: p.id, cc, macro: pp?.macro ?? rp?.macro ?? null, region: pp?.region ?? rp?.name ?? null,
      province: pp?.name ?? null };
  });
  for (let i = 0; i < upd.length; i += 1000) {
    const chunk = JSON.stringify(upd.slice(i, i + 1000));
    await tx.execute(sql`insert into venue_areas(venue_id, cc, macro, region, province)
      select venue_id, cc, macro, region, province from json_to_recordset(${chunk}::json)
        as x(venue_id text, cc text, macro text, region text, province text)
      on conflict (user_id, venue_id) do update set cc = excluded.cc, macro = excluded.macro, region = excluded.region,
        province = excluded.province`);
    await tx.execute(sql`update venues v set state = u.region from json_to_recordset(${chunk}::json)
      as u(venue_id text, region text) where v.id = u.venue_id and u.region is not null`);
  }
  return upd.length;
}

/** Countries with any place in the archive, biggest first. */
export async function countriesNeeded(tx: Tx): Promise<string[]> {
  return (await queryRows(tx, sql`select cc from venues where cc is not null and lat is not null group by cc
    order by count(*) desc`)).map((r) => r.cc);
}

// ---------------------------------------------------------------------------------------------------- stats ---
const BEST = BEST_SQL.replace("and v.cc is not null", "");

type Stats = { checkins: number; places_visited: number; best_total: number; best_seen: number; saved_total: number;
  saved_left: number; first: number | null; last: number | null; top: any; top_unvisited: any; been?: boolean;
  best_pct?: number | null };
const blank = (): Stats => ({ checkins: 0, places_visited: 0, best_total: 0, best_seen: 0, saved_total: 0, saved_left: 0,
  first: null, last: null, top: null, top_unvisited: null });
const place = (r: any) => ({ id: r.id, name: r.name, category: r.category, city: r.city, rating: ratingsOn() ? r.rating : null,
  ratings: ratingsOn() ? r.rating_signals : null, score: r.score, visited: Boolean(r.n), lat: r.lat, lng: r.lng });

function add(s: Stats, r: any) {
  if (r.n) {
    s.checkins += r.n; s.places_visited += 1;
    s.first = s.first && r.first ? Math.min(s.first, r.first) : (s.first ?? r.first);
    s.last = Math.max(s.last ?? 0, r.last ?? 0) || null;
  }
  if (r.best) {
    s.best_total += 1; s.best_seen += r.n ? 1 : 0;
    if (!s.top || r.score > s.top._s) s.top = { ...place(r), _s: r.score };
    if (!r.n && (!s.top_unvisited || r.score > s.top_unvisited._s)) s.top_unvisited = { ...place(r), _s: r.score };
  }
  if (r.saved) { s.saved_total += 1; s.saved_left += r.n ? 0 : 1; }
}

function finish(s: Stats): Stats {
  s.been = s.places_visited > 0;
  s.best_pct = s.best_total ? Math.round((1000 * s.best_seen) / s.best_total) / 10 : null;
  for (const k of ["top", "top_unvisited"] as const) if (s[k]) delete s[k]._s;
  return s;
}

/** {country, macro: {name: stats}, region: {...}, province: {key: stats}}, including never-visited areas. */
export async function countryStats(tx: Tx, ccIn: string) {
  const cc = ccIn.toUpperCase();
  const out: Record<string, any> = { country: blank(), macro: {}, region: {}, province: {} };
  const at = (lvl: string, k: string) => (out[lvl][k] ??= blank());
  for (const a of await queryRows(tx, sql`select level, key from areas where cc = ${cc}`)) at(a.level, a.key);
  const rows = await queryRows(tx, sql.raw(`
    with vis as materialized (select venue_id, count(*) n, min(created_at) first, max(created_at) last
                              from checkins group by venue_id)
    select va.macro, va.region, va.province, v.id, v.name, v.category, v.city, v.lat, v.lng, v.rating, v.rating_signals,
           v.is_private, coalesce(vis.n, 0) n, vis.first, vis.last, v.score score, (${BEST}) best,
           exists(select 1 from list_items li where li.venue_id = v.id and li.list_id in ${SAVED_OR_LIKED}) saved
    from venue_areas va join venues v on v.id = va.venue_id left join vis on vis.venue_id = v.id
    where va.cc = '${cc.replace(/'/g, "''")}'`));
  for (const r of rows) {
    add(out.country, r);
    if (r.macro) add(at("macro", r.macro), r);
    if (r.region) add(at("region", r.region), r);
    if (r.province) add(at("province", `${r.region}|${r.province}`), r);
  }
  finish(out.country);
  for (const l of LEVELS) for (const k of Object.keys(out[l])) finish(out[l][k]);
  return out;
}

/** Countries without published boundaries roll up to the country, with regions taken from the places' own
 * (normalized) state field — no shapes, but the same stats, top places and drill-down to Best. */
export async function rollupStats(tx: Tx, ccIn: string) {
  const cc = ccIn.toUpperCase();
  const out: Record<string, any> = { country: blank(), region: {} };
  const rows = await queryRows(tx, sql.raw(`
    with vis as materialized (select venue_id, count(*) n, min(created_at) first, max(created_at) last
                              from checkins group by venue_id)
    select nullif(trim(v.state), '') region, v.id, v.name, v.category, v.city, v.lat, v.lng, v.rating, v.rating_signals,
           v.is_private, coalesce(vis.n, 0) n, vis.first, vis.last, v.score score, (${BEST}) best,
           exists(select 1 from list_items li where li.venue_id = v.id and li.list_id in ${SAVED_OR_LIKED}) saved
    from venues v left join vis on vis.venue_id = v.id where v.cc = '${cc.replace(/'/g, "''")}'`));
  for (const r of rows) {
    add(out.country, r);
    if (r.region) add((out.region[r.region] ??= blank()), r);
  }
  finish(out.country);
  for (const k of Object.keys(out.region)) finish(out.region[k]);
  return out;
}

export async function areaRows(tx: Tx, cc: string, level: string, macro = "", region = "") {
  return queryRows(tx, sql`select * from areas where cc = ${cc.toUpperCase()} and level = ${level}
    and (${macro} = '' or macro = ${macro}) and (${region} = '' or ${level} <> 'province' or region = ${region})`);
}

/** One row per country in the archive: coverage of its regions/provinces (where boundaries are loaded). */
export async function world(tx: Tx) {
  const base = await queryRows(tx, sql.raw(`
    with vis as materialized (select venue_id, count(*) n from checkins group by venue_id)
    select v.cc, coalesce(sum(vis.n), 0) checkins, count(vis.venue_id) places_visited,
           count(*) filter (where ${BEST}) best_total,
           count(*) filter (where vis.venue_id is not null and ${BEST}) best_seen,
           avg(v.lat) lat, avg(v.lng) lng
    from venues v left join vis on vis.venue_id = v.id
    where v.cc is not null and v.lat is not null group by v.cc`));
  const been = new Map<string, Set<string>>();
  const mark = (k: string, v: string) => been.set(k, (been.get(k) ?? new Set()).add(v));
  for (const r of await queryRows(tx, sql`select distinct va.cc, va.macro, va.region, va.province from venue_areas va
      where va.venue_id in (select venue_id from checkins)`)) {
    if (r.macro) mark(`${r.cc}|macro`, r.macro);
    if (r.region) mark(`${r.cc}|region`, r.region);
    if (r.province) mark(`${r.cc}|province`, `${r.region}|${r.province}`);
  }
  const ccs = base.map((b) => b.cc);
  const cov: Record<string, Record<string, { total: number; been: number }>> = {};
  for (const r of await queryRows(tx, sql`select cc, level, key from areas where cc = any(${sql.param(ccs)})`)) {
    const c = ((cov[r.cc] ??= {})[r.level] ??= { total: 0, been: 0 });
    c.total += 1;
    c.been += been.get(`${r.cc}|${r.level}`)?.has(r.key) ? 1 : 0;
  }
  const st = new Map((await queryRows(tx, sql`select cc, status from atlas_countries where cc = any(${sql.param(ccs)})`)).map((r) => [r.cc, r.status]));
  return base.map((b) => ({ ...b, country: countryName(b.cc), region_of_world: regionOf(b.cc),
    atlas: st.get(b.cc) ?? "pending", coverage: cov[b.cc] ?? {},
    best_pct: b.best_total ? Math.round((1000 * b.best_seen) / b.best_total) / 10 : null }))
    .sort((a, b) => (b.checkins ?? 0) - (a.checkins ?? 0));
}
