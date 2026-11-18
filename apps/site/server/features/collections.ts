/**
 * Collections: US national parks, US state parks, UNESCO World Heritage, national parks worldwide, wonders of the
 * world, premier nature regions and the 50 greatest wonders. Reference places live in the shared `sites` table:
 * curated ones from server/data/collections.json (or Admin › Content's version of it), the rest from open data (Wikidata for UNESCO and national parks,
 * OpenStreetMap Overpass for US state parks, one query per state), built by whichever member's sync gets there first.
 * A place counts as visited when one of your checkins is inside its radius (derived from its area where known).
 */
import { sql } from "drizzle-orm";
import { queryOne, queryRows, type Tx } from "../db/client.js";
import { nowInt } from "../db/kv.js";
import { OVERPASS, WIKIDATA_SPARQL } from "../env.js";
import type { FsqClient } from "../fsq/client.js";
import { US_CODES } from "../geo/admin1.js";
import { countryName, km } from "../geo/taxonomy.js";
import { TOUR_SOURCES } from "./tourdefs.js";
import { labelsQ, lookupQ, setQuery, WD_SET, WD_SETS } from "./wdsets.js";
import * as content from "./content.js";

type Curated = { version: number; collections: { key: string; title: string; group: string; source: string; drill?: string;
  sites: { name: string; cc: string; state?: string; lat: number; lng: number; r: number; group?: string; rank?: number }[] }[] };
/** The curated collections and the version they're loaded as: the file's own version, or Admin › Content's ("o" + its version). */
async function curated(): Promise<{ data: Curated; version: string }> {
  const row = await content.current("collections");
  const data: Curated = JSON.parse(await content.text("collections"));
  return { data, version: row ? `o${row.version}` : String(data.version) };
}

/** Every collection, in display order. `sources` are what build it (one per US state for state parks). */
export const COLLECTIONS: { key: string; title: string; group: string; source: string; drill: "country" | "state"; remote?: string[];
  park?: RegExp; section?: "wonders" | "tastes"; rankLabel?: string; unit?: string }[] = [
  { key: "us_national_parks", title: "US National Parks", group: "Parks", source: "National Park Service (63 parks)", drill: "state" },
  { key: "us_state_parks", title: "US State Parks", group: "Parks", source: "OpenStreetMap", drill: "state",
    remote: Object.keys(US_CODES).map((c) => `us_sp:${c}`), park: /state\s*\/\s*provincial park|state park/i },
  { key: "world_national_parks", title: "National Parks of the World", group: "Parks", source: "Wikidata", drill: "country",
    remote: ["world_np"], park: /national park/i },
  { key: "nature_regions", title: "Premier Nature Regions", group: "Parks", source: "Curated", drill: "country" },
  { key: "unesco", title: "UNESCO World Heritage", group: "Heritage", source: "UNESCO via Wikidata", drill: "country", remote: ["unesco"] },
  { key: "wonders", title: "Wonders of the World", group: "Wonders", source: "New7Wonders and the Seven Natural Wonders", drill: "country" },
  { key: "top50", title: "50 Greatest Wonders", group: "Wonders", source: "Curated", drill: "country" },
  { key: "monuments", title: "Global Monuments", group: "Heritage", source: "Curated top 100", drill: "country" },
  { key: "art_museums", title: "Great Art Museums", group: "Culture", source: "Curated top 100", drill: "country" },
  { key: "gardens", title: "World's Best Gardens", group: "Culture", source: "Curated top 100", drill: "country" },
  { key: "wd_museums", title: "Art Museums of the World", group: "Culture", source: "Wikidata (most notable)", drill: "country", remote: ["wd_museums"] },
  { key: "wd_gardens", title: "Botanical Gardens of the World", group: "Culture", source: "Wikidata (most notable)", drill: "country", remote: ["wd_gardens"] },
  { key: "wd_monuments", title: "Landmarks of the World", group: "Heritage", source: "Wikidata (most notable)", drill: "country", remote: ["wd_monuments"] },
  // open-data sets (wdsets.ts): more of the world's wonders, and the Tastes section
  ...WD_SETS.map((w) => ({ key: w.key, title: w.title, group: w.group, source: w.source, drill: "country" as const, remote: [w.key],
    section: w.section, rankLabel: w.rank?.label ?? (w.special === "megacities" ? "people" : w.special === "films" ? "films" : undefined), unit: w.rank?.unit })),
];
const REFRESH_OK = 90 * 86400, RETRY_FAILED = 3600;
const slug = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// ------------------------------------------------------------------------------------------------ building ---
/** Load the curated collections when the bundled file's version changes (cheap check; runs in any member's plan). */
export async function ensureCurated(tx: Tx): Promise<void> {
  const { data: d, version } = await curated();
  const st = await queryOne(tx, sql`select detail from site_sources where source = 'curated'`);
  if (st?.detail === version) return;
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('collections:curated'))`);
  if ((await queryOne(tx, sql`select detail from site_sources where source = 'curated'`))?.detail === version) return;
  await tx.execute(sql`delete from sites where source = 'curated'`);
  let n = 0;
  for (const c of d.collections) {
    const rows = c.sites.map((s) => ({ collection: c.key, id: slug(s.name), name: s.name, cc: s.cc, state: s.state ?? null,
      lat: s.lat, lng: s.lng, r: s.r, meta: s.group || s.rank ? { group: s.group, rank: s.rank } : null }));
    n += rows.length;
    await tx.execute(sql`insert into sites(collection, id, source, name, cc, state, lat, lng, r, meta)
      select collection, id, 'curated', name, cc, state, lat, lng, r, meta from json_to_recordset(${JSON.stringify(rows)}::json)
        as x(collection text, id text, name text, cc text, state text, lat float8, lng float8, r float8, meta jsonb)
      on conflict (collection, id) do nothing`);
  }
  await saveSource(tx, "curated", "ok", n, version);
}

const saveSource = (tx: Tx, source: string, status: string, count: number | null, detail: string | null) =>
  tx.execute(sql`insert into site_sources(source, status, at, count, detail) values (${source}, ${status}, ${nowInt()}, ${count}, ${detail})
    on conflict (source) do update set status = excluded.status, at = excluded.at, count = excluded.count, detail = excluded.detail`);

/** Remote sources that are missing or stale (each is one task; whoever syncs first builds it for everyone). */
export async function staleSources(tx: Tx): Promise<string[]> {
  const st = new Map((await queryRows(tx, sql`select source, status, at from site_sources`)).map((r) => [r.source, r]));
  const t = nowInt();
  return [...COLLECTIONS.flatMap((c) => c.remote ?? []), ...TOUR_SOURCES].filter((s) => {
    const r: any = st.get(s);
    return !r || (r.status === "ok" ? r.at < t - REFRESH_OK : r.at < t - RETRY_FAILED);
  });
}

/** Area (m², from Wikidata) to a match radius in km: the radius of a circle that size, a little generous. */
const radiusOf = (m2: number | null | undefined, fallback: number) =>
  m2 && m2 > 0 ? Math.min(80, Math.max(1, 1.1 * Math.sqrt(m2 / 1e6 / Math.PI))) : fallback;
const point = (wkt: string) => { const m = /Point\(([-\d.eE]+) ([-\d.eE]+)\)/.exec(wkt ?? ""); return m ? [Number(m[2]), Number(m[1])] : null; };

const UNESCO_Q = `SELECT ?item ?itemLabel ?whs ?coord ?iso WHERE {
  ?item wdt:P757 ?whs; wdt:P625 ?coord.
  OPTIONAL { ?item wdt:P17 ?c. ?c wdt:P297 ?iso. }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }`;
const PARKS_Q = `SELECT ?item ?itemLabel ?coord ?iso ?area WHERE {
  ?item wdt:P31 wd:Q46169; wdt:P625 ?coord.
  OPTIONAL { ?item wdt:P17 ?c. ?c wdt:P297 ?iso. }
  OPTIONAL { ?item p:P2046/psn:P2046/wikibase:quantityAmount ?area. }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }`;
/** Notable places of one kind: instances of a class (or subclasses), ranked by how many Wikipedias cover them. */
// subclasses: true walks the class tree (precise but heavy); broad classes use direct instances only to stay in time
const WD_CLASSES: Record<string, { collection: string; classes: string[]; minLinks: number; r: number; subclasses?: boolean }> = {
  wd_museums: { collection: "wd_museums", classes: ["Q207694"], minLinks: 25, r: 0.6, subclasses: true },   // art museum
  wd_gardens: { collection: "wd_gardens", classes: ["Q167346", "Q1107656", "Q2244616"], minLinks: 12, r: 1.2 },   // botanical, garden, arboretum
  wd_monuments: { collection: "wd_monuments", classes: ["Q4989906", "Q570116", "Q839954", "Q16560", "Q23413", "Q2977", "Q12518", "Q44539"],
    minLinks: 45, r: 1 },   // monument, attraction, archaeological site, palace, castle, cathedral, tower, temple
};
const notableQ = (classes: string[], minLinks: number, subclasses = false) => `SELECT ?item ?itemLabel ?coord ?iso ?links WHERE {
  VALUES ?cls { ${classes.map((c) => `wd:${c}`).join(" ")} }
  ?item ${subclasses ? "wdt:P31/wdt:P279*" : "wdt:P31"} ?cls; wdt:P625 ?coord; wikibase:sitelinks ?links.
  FILTER(?links >= ${minLinks})
  OPTIONAL { ?item wdt:P17 ?c. ?c wdt:P297 ?iso. }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } } LIMIT 3000`;
const stateParksQ = (code: string) => `[out:json][timeout:120];
area["ISO3166-2"="US-${code}"]["admin_level"="4"]->.s;
(nwr["leisure"~"^(park|nature_reserve)$"]["name"~"State (Park|Beach|Recreation Area|Natural Area|Historic Park|Seashore|Reserve)$"](area.s);
 nwr["boundary"="protected_area"]["name"~"State (Park|Beach|Recreation Area|Natural Area|Historic Park|Seashore|Reserve)$"](area.s););
out center tags;`;

/** Build one remote source into `sites`, replacing what it had. */
export async function build(client: FsqClient, tx: Tx, source: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"collections:" + source}))`);
  if (!(await staleSources(tx)).includes(source)) return;   // someone else just built it
  if (source.startsWith("tour:")) {   // a themed tour from Wikidata: its own table, the same queue and refresh
    try { await saveSource(tx, source, "ok", await (await import("./tours.js")).build(client, tx, source.slice(5)), null); }
    catch (e: any) { await saveSource(tx, source, "error", null, String(e?.message ?? e).slice(0, 300)); }
    return;
  }
  type Row = { collection: string; id: string; name: string; cc: string | null; state: string | null; lat: number; lng: number;
    r: number; points: number[][] | null; meta: any };
  let rows: Row[] = [];
  try {
    if (source === "unesco" || source === "world_np") {
      const res = await client.fetchJson(`${WIKIDATA_SPARQL()}?format=json&query=${encodeURIComponent(source === "unesco" ? UNESCO_Q : PARKS_Q)}`);
      const by = new Map<string, Row>();
      for (const b of res?.results?.bindings ?? []) {
        const p = point(b.coord?.value);
        if (!p) continue;
        const id = source === "unesco" ? `whs-${b.whs?.value}` : String(b.item?.value ?? "").split("/").pop()!;
        const name = b.itemLabel?.value ?? id, cc = b.iso?.value ?? null;
        const ex = by.get(id);
        if (ex) { (ex.points ??= []).push(p); continue; }   // serial sites: one place, many components
        by.set(id, { collection: source === "unesco" ? "unesco" : "world_national_parks", id, name, cc, state: null, lat: p[0], lng: p[1],
          r: source === "unesco" ? 2 : radiusOf(Number(b.area?.value), 10), points: null, meta: source === "unesco" ? { whs: b.whs?.value } : null });
      }
      rows = [...by.values()];
    } else if (WD_SET.has(source)) {
      rows = await buildSet(client, tx, source);
    } else if (WD_CLASSES[source]) {
      const k = WD_CLASSES[source];
      const res = await client.fetchJson(`${WIKIDATA_SPARQL()}?format=json&query=${encodeURIComponent(notableQ(k.classes, k.minLinks, k.subclasses))}`);
      const by = new Map<string, Row>();
      for (const b of res?.results?.bindings ?? []) {
        const p = point(b.coord?.value), id = String(b.item?.value ?? "").split("/").pop()!;
        if (!p || !id || by.has(id)) continue;
        by.set(id, { collection: k.collection, id, name: b.itemLabel?.value ?? id, cc: b.iso?.value ?? null, state: null, lat: p[0], lng: p[1],
          r: k.r, points: null, meta: { links: Number(b.links?.value) || 0 } });
      }
      // rank by notability (Wikipedia language editions)
      rows = [...by.values()].sort((a, b) => b.meta.links - a.meta.links).map((r, i) => ({ ...r, meta: { ...r.meta, rank: i + 1 } }));
    } else if (source.startsWith("us_sp:")) {
      const code = source.slice(6), state = US_CODES[code];
      const res = await client.fetchJson(`${OVERPASS()}?data=${encodeURIComponent(stateParksQ(code))}`);
      const by = new Map<string, Row>();
      for (const e of res?.elements ?? []) {
        const name = e.tags?.name, lat = e.lat ?? e.center?.lat, lng = e.lon ?? e.center?.lon;
        if (!name || lat == null || lng == null) continue;
        const id = `${code}-${slug(name)}`;
        const ex = by.get(id);
        if (ex) { (ex.points ??= []).push([lat, lng]); continue; }
        by.set(id, { collection: "us_state_parks", id, name, cc: "US", state, lat, lng, r: 2.5, points: null, meta: null });
      }
      rows = [...by.values()];
    } else return;
  } catch (e: any) {
    await saveSource(tx, source, "error", null, String(e?.message ?? e).slice(0, 300));
    return;
  }
  await tx.execute(sql`delete from sites where source = ${source}`);
  for (let i = 0; i < rows.length; i += 500)
    await tx.execute(sql`insert into sites(collection, id, source, name, cc, state, lat, lng, r, points, meta)
      select collection, id, ${source}, name, cc, state, lat, lng, r, points, meta from json_to_recordset(${JSON.stringify(rows.slice(i, i + 500))}::json)
        as x(collection text, id text, name text, cc text, state text, lat float8, lng float8, r float8, points jsonb, meta jsonb)
      on conflict (collection, id) do nothing`);
  await saveSource(tx, source, "ok", rows.length, null);
}

/** A Wikidata set: check its classes still mean what we expect (else look them up by label), query, keep the top N. */
async function buildSet(client: FsqClient, tx: Tx, source: string) {
  const set = WD_SET.get(source)!;
  const ask = async (query: string): Promise<any[]> => (await client.fetchJson(`${WIKIDATA_SPARQL()}?format=json&query=${encodeURIComponent(query)}`))?.results?.bindings ?? [];
  const qid = (u?: string) => String(u ?? "").split("/").pop()!;
  if (set.special === "off_path") return offPath(tx);
  let classes: string[] = [];
  if (set.classes?.length) {
    const labels = new Map<string, string>((await ask(labelsQ(set.classes.map((c) => c.q)))).map((b: any) => [qid(b.c?.value), String(b.l?.value ?? "")] as [string, string]));
    for (const c of set.classes) {
      if (c.label.test(labels.get(c.q) ?? "")) { classes.push(c.q); continue; }
      const hit = (await ask(lookupQ(c.lookup)))[0];   // the class moved or was merged: find it by name
      if (hit) classes.push(qid(hit.c?.value));
    }
    classes = [...new Set(classes)];
    if (!classes.length) throw new Error("no matching Wikidata classes");
  }
  const seen = new Set<string>(), out: any[] = [];
  for (const b of await ask(setQuery(set, classes))) {
    const p = point(b.coord?.value), id = qid(b.item?.value), name = b.itemLabel?.value ?? "";
    if (!p || !id || seen.has(id) || !name || /^Q\d+$/.test(name)) continue;
    seen.add(id);
    const v = b.v?.value != null ? (set.rank?.prop === "P571" ? Number(String(b.v.value).slice(0, 5).replace(/^\+/, "")) : Number(b.v.value)) : null;
    out.push({ collection: set.key, id, name, cc: b.iso?.value ?? null, state: null, lat: p[0], lng: p[1], r: set.r, points: null,
      meta: { links: Number(b.links?.value) || 0, ...(v != null && Number.isFinite(v) ? { v } : {}) } });
    if (out.length >= (set.limit ?? 300)) break;
  }
  if (!out.length) throw new Error("Wikidata returned nothing for this set");
  return out.map((r, i) => ({ ...r, meta: { ...r.meta, rank: i + 1 } }));
}

/** Remarkable places at least 200 km from any capital or megacity (from sets already built). */
async function offPath(tx: Tx) {
  const hubs = await queryRows(tx, sql`select lat, lng from sites where collection in ('capitals', 'megacities')`);
  if (hubs.length < 50) throw new Error("waiting for capitals and megacities");
  const cands = await queryRows(tx, sql`select collection, id, name, cc, state, lat, lng, meta from sites
    where collection in ('scenic_views', 'oddities', 'waterfalls_volcanoes', 'beaches_islands', 'castles_palaces', 'unesco', 'world_national_parks', 'nature_regions')`);
  const far = cands.map((c) => ({ c, d: Math.min(...hubs.map((h) => km(c.lat, c.lng, h.lat, h.lng))) }))
    .filter((x) => x.d >= 200 && (x.c.collection === "unesco" || x.c.collection === "nature_regions" || (x.c.meta?.links ?? 0) >= 8));
  const by = new Map<string, any>();
  for (const { c, d } of far.sort((a, b) => (b.c.meta?.links ?? 20) - (a.c.meta?.links ?? 20) || b.d - a.d)) {
    const key = `${c.collection}:${c.id}`;
    if (!by.has(key) && by.size < 300) by.set(key, { collection: "off_path", id: `${c.collection}-${c.id}`.slice(0, 80), name: c.name, cc: c.cc,
      state: c.state, lat: c.lat, lng: c.lng, r: 3, points: null, meta: { from: c.collection, km_from_city: Math.round(d), links: c.meta?.links ?? null } });
  }
  return [...by.values()].map((r, i) => ({ ...r, meta: { ...r.meta, rank: i + 1 } }));
}

// ------------------------------------------------------------------------------------------------ matching ---
const rad = (d: number) => (d * Math.PI) / 180;
type Visit = { checkins: number; first: number; last: number; venue: string; venue_id: string };

/** Every venue the member checked in at, with how often and when (the input to matching). */
export async function visitedVenues(tx: Tx): Promise<VisitedVenue[]> {
  return queryRows<VisitedVenue>(tx, sql`with x as (select venue_id, count(*)::int n, min(created_at) first, max(created_at) last
      from checkins group by venue_id)
    select v.id, v.name, v.lat, v.lng, v.cc, v.category, coalesce(va.region, v.state) state, x.n, x.first, x.last
    from x join venues v on v.id = x.venue_id left join venue_areas va on va.venue_id = v.id where v.lat is not null`);
}
export type VisitedVenue = { id: string; name: string; lat: number; lng: number; cc?: string | null; category?: string | null; state?: string | null;
  n: number; first: number; last: number };
type SiteRow = { collection: string; id: string; lat: number; lng: number; r: number; points?: number[][] | null };

/** Match places (anything with a centre, a radius and optional extra points) against visited venues, via a 1° grid.
 * Returns collection -> site id -> the visit (the venue with the most checkins names it), and which venues matched. */
export function matchSites(vs: VisitedVenue[], sitesRows: SiteRow[]) {
  const grid = new Map<string, VisitedVenue[]>();
  for (const v of vs) { const k = `${Math.floor(v.lat)},${Math.floor(v.lng)}`; (grid.get(k) ?? grid.set(k, []).get(k)!).push(v); }
  const out = new Map<string, Map<string, Visit>>();   // collection -> site id -> visit
  const matched = new Set<string>();
  for (const s of sitesRows) {
    const pts: number[][] = [[s.lat, s.lng], ...((s.points as number[][]) ?? [])];
    let best: Visit | null = null;
    for (const [la, lo] of pts) {
      const dLat = s.r / 111, dLng = s.r / (111 * Math.max(0.1, Math.cos(rad(la))));
      for (let gy = Math.floor(la - dLat); gy <= Math.floor(la + dLat); gy++)
        for (let gx = Math.floor(lo - dLng); gx <= Math.floor(lo + dLng); gx++)
          for (const v of grid.get(`${gy},${gx}`) ?? []) {
            if (Math.abs(v.lat - la) > dLat || Math.abs(v.lng - lo) > dLng || km(la, lo, v.lat, v.lng) > s.r) continue;
            matched.add(v.id);
            best = best ? { checkins: best.checkins + v.n, first: Math.min(best.first, v.first), last: Math.max(best.last, v.last),
              venue: best.checkins >= v.n ? best.venue : v.name, venue_id: best.checkins >= v.n ? best.venue_id : v.id }
              : { checkins: v.n, first: v.first, last: v.last, venue: v.name, venue_id: v.id };
          }
    }
    if (best) (out.get(s.collection) ?? out.set(s.collection, new Map()).get(s.collection)!).set(s.id, best);
  }
  return { visits: out, matched };
}

/** Which sites the member has been to: every visited venue (with checkins) against every site point within radius.
 * Plus parks from Foursquare's own categories that no reference list has (US / world parks). */
export async function visits(tx: Tx) {
  const vs = await visitedVenues(tx);
  const sitesRows = await queryRows(tx, sql`select collection, id, name, cc, state, lat, lng, r, points, meta from sites`);
  const { visits: out, matched } = matchSites(vs, sitesRows as SiteRow[]);
  // parks only Foursquare knows about (category match, not near any reference site of that collection)
  const extra: Record<string, any[]> = {};
  for (const c of COLLECTIONS.filter((x) => x.park)) {
    extra[c.key] = vs.filter((v) => c.park!.test(v.category ?? "") && !matched.has(v.id)
      && (c.key !== "us_state_parks" || v.cc === "US") && (c.key !== "world_national_parks" || v.cc !== "US"))
      .map((v) => ({ id: v.id, name: v.name, cc: v.cc, country: v.cc ? countryName(v.cc) : null, state: v.state, checkins: v.n, first: v.first, last: v.last }));
  }
  return { visits: out, extra, sites: sitesRows };
}

/** Summary per collection: totals, visited, and how the reference data is doing. */
export async function summary(tx: Tx, v: Awaited<ReturnType<typeof visits>>) {
  const totals = new Map<string, number>();
  for (const s of v.sites) totals.set(s.collection, (totals.get(s.collection) ?? 0) + 1);
  const st = new Map((await queryRows(tx, sql`select source, status, at, count, detail from site_sources`)).map((r) => [r.source, r]));
  return COLLECTIONS.map((c) => {
    const total = totals.get(c.key) ?? 0, seen = v.visits.get(c.key)?.size ?? 0;
    const srcs = (c.remote ?? ["curated"]).map((s) => st.get(s));
    const status = c.remote ? (srcs.every((x: any) => x?.status === "ok") ? "ok" : srcs.some((x: any) => x?.status === "ok") ? "partial"
      : srcs.some((x: any) => x?.status === "error") ? "error" : "pending") : "ok";
    const ranked = v.sites.filter((s) => s.collection === c.key && s.meta?.rank && s.meta.rank <= 20);
    // a few famous examples for the card: the best-ranked (most notable) first, curated order otherwise
    const examples = v.sites.filter((s) => s.collection === c.key).sort((a, b) => (a.meta?.rank ?? 1e9) - (b.meta?.rank ?? 1e9))
      .slice(0, 3).map((s) => s.name);
    const top20 = ranked.length ? { total: ranked.length, visited: ranked.filter((s) => v.visits.get(c.key)?.has(s.id)).length } : null;
    return { key: c.key, title: c.title, group: c.group, section: c.section ?? "wonders", source: c.source, drill: c.drill, total, visited: seen, top20, examples,
      pct: total ? Math.round((1000 * seen) / total) / 10 : 0, extra: v.extra[c.key]?.length ?? 0, status,
      sources: { ok: srcs.filter((x: any) => x?.status === "ok").length, of: srcs.length } };
  });
}

/** One collection, optionally scoped to a country or a US state: places with visits and a breakdown one level down. */
export function detail(v: Awaited<ReturnType<typeof visits>>, key: string, scope: { cc?: string; state?: string; top?: number }) {
  const c = COLLECTIONS.find((x) => x.key === key)!;
  const seen = v.visits.get(key) ?? new Map();
  const all = v.sites.filter((s) => s.collection === key);
  const inScope = all.filter((s) => (!scope.cc || s.cc === scope.cc) && (!scope.state || s.state === scope.state)
    && (!scope.top || (s.meta?.rank && s.meta.rank <= scope.top)));
  const places = inScope.map((s) => {
    const x = seen.get(s.id);
    return { id: s.id, name: s.name, cc: s.cc, country: s.cc ? countryName(s.cc) : null, state: s.state, lat: s.lat, lng: s.lng, r: s.r,
      group: s.meta?.group ?? null, rank: s.meta?.rank ?? null, value: s.meta?.v ?? null, visited: Boolean(x), checkins: x?.checkins ?? 0, first: x?.first ?? null, last: x?.last ?? null,
      venue: x?.venue ?? null, venue_id: x?.venue_id ?? null };
  }).sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9) || Number(b.visited) - Number(a.visited) || b.checkins - a.checkins || a.name.localeCompare(b.name));
  // one level down: countries (world), states (a US collection or the US), else nothing
  const level = scope.state ? null : (c.drill === "state" || scope.cc === "US") ? "state" : scope.cc ? null : "country";
  const groups = new Map<string, { key: string; name: string; total: number; visited: number }>();
  if (level) for (const p of places) {
    const k = level === "state" ? p.state : p.cc;
    if (!k) continue;
    const g = groups.get(k) ?? { key: k, name: level === "state" ? k : countryName(k) ?? k, total: 0, visited: 0 };
    g.total++; if (p.visited) g.visited++;
    groups.set(k, g);
  }
  const extra = (v.extra[key] ?? []).filter((e) => (!scope.cc || e.cc === scope.cc) && (!scope.state || e.state === scope.state));
  return { key, title: c.title, source: c.source, drill: c.drill, scope, level, section: c.section ?? "wonders",
    rank_label: c.rankLabel ?? null, unit: c.unit ?? null,
    total: places.length, visited: places.filter((p) => p.visited).length, places,
    breakdown: [...groups.values()].sort((a, b) => b.visited - a.visited || b.total - a.total || a.name.localeCompare(b.name)), extra };
}
