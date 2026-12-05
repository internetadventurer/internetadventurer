/**
 * The place reference: countries, regions and cities, every fact a sourced claim.
 *
 * Wikidata is the hub (identity, hierarchy, identifiers that build the link-outs, and its own referenced statements).
 * The World Bank supplies the yearly country statistics; the final CIA World Factbook edition supplies geography and
 * the slow-changing details; ranking publishers contribute rank, year and source only (server/data/rankings.json).
 *
 * A claim is one source's statement of one fact, pinned to that source's record and revision and to when we retrieved
 * it. A newer statement supersedes the old one (kept, with superseded_at). The page shows, for each property, the best
 * claim by rank and source order, and lists every other source that states it, so each value can be traced and checked.
 */
import { sql } from "drizzle-orm";
import { db, queryOne, queryRows } from "../db/client.js";
import { setting } from "../config.js";
import { USER_AGENT, WIKIDATA_SPARQL } from "../env.js";
import { stateGet, stateSet } from "./settings.js";
import { byId, levels, SOURCES, type Place as CardPlace } from "./sources.js";
import * as mapping from "./mapping.js";
import { simplify } from "../geo/shape.js";
import * as content from "./content.js";
import { wktPoint } from "../geo/wkt.js";

const nowS = () => Math.floor(Date.now() / 1000);
export type Claim = { property: string; value: unknown; unit?: string | null; asOf?: string | null; sourceId: string;
  sourceRef?: string | null; revision?: string | null; license?: string | null; rank?: string; qualifiers?: Record<string, unknown> | null };
type PlaceRow = { id: string; kind: "country" | "region" | "city" | "neighbourhood" | "street" | "place"; name: string; slug: string; parentId: string | null; cc: string | null;
  code: string | null; lat: number | null; lng: number | null; population: number | null };

/** Which source wins for a property when several state it (earlier wins); unlisted sources come after. */
const ORDER: Record<string, string[]> = {
  population: ["research", "worldbank", "wikidata"], gdp_per_capita: ["worldbank", "wikidata"], life_expectancy: ["research", "worldbank", "wikidata"],
  area_km2: ["wikidata", "factbook"], highest_point: ["factbook", "wikidata"], coastline_km: ["factbook"],
};
/** Place types (from the place_type mapping) that make a neighbourhood or a street-level page rather than a place. */
export const NEIGHBOURHOOD_TYPES = new Set(["neighbourhood", "district"]);
export const STREET_TYPES = new Set(["street", "avenue", "boulevard", "promenade", "square"]);
const kindOf = (type: string) => NEIGHBOURHOOD_TYPES.has(type) ? "neighbourhood" as const : STREET_TYPES.has(type) ? "street" as const : "place" as const;
const LICENSE: Record<string, string> = { wikidata: "CC0-1.0", worldbank: "CC-BY-4.0", factbook: "public-domain", nominatim: "ODbL-1.0", overture: "CDLA-Permissive-2.0", fsq_os: "Apache-2.0", mapbox: "Mapbox permanent geocoding terms" };

export function slugify(name: string, id: string) {
  const base = name.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "place";
  return `${base}-${id.toLowerCase()}`;
}

// ---------------------------------------------------------------------------------------------------- writing
async function upsertPlaces(rows: PlaceRow[]) {
  if (!rows.length) return 0;
  for (let i = 0; i < rows.length; i += 500) {
    await db().execute(sql`insert into places(id, kind, name, slug, parent_id, cc, code, lat, lng, population, updated_at)
      select id, kind, name, slug, parent_id, cc, code, lat, lng, population, ${nowS()} from json_to_recordset(${JSON.stringify(rows.slice(i, i + 500).map((r) => ({
        id: r.id, kind: r.kind, name: r.name, slug: r.slug, parent_id: r.parentId, cc: r.cc, code: r.code, lat: r.lat, lng: r.lng, population: r.population })))}::json)
      as x(id text, kind text, name text, slug text, parent_id text, cc text, code text, lat float8, lng float8, population bigint)
      on conflict (id) do update set kind = excluded.kind, name = excluded.name, slug = excluded.slug, parent_id = coalesce(excluded.parent_id, places.parent_id),
        cc = excluded.cc, code = coalesce(excluded.code, places.code), lat = excluded.lat, lng = excluded.lng,
        population = coalesce(excluded.population, places.population), updated_at = excluded.updated_at`);
  }
  return rows.length;
}

async function putIds(placeId: string, ids: Record<string, string | null | undefined>, sourceId: string) {
  await putIdsMany([{ placeId, ids }], sourceId);
}
/** Identifiers for many places in one statement, so a batch of a few hundred places is one round trip. */
export async function putIdsMany(items: { placeId: string; ids: Record<string, string | null | undefined> }[], sourceId: string) {
  const rows = items.flatMap(({ placeId, ids }) => Object.entries(ids).filter(([, v]) => v != null && String(v).length)
    .map(([scheme, value]) => ({ place_id: placeId, scheme, value: String(value) })));
  if (!rows.length) return;
  await db().execute(sql`insert into place_ids(place_id, scheme, value, source_id, first_seen, last_seen)
    select distinct place_id, scheme, value, ${sourceId}, ${nowS()}::bigint, ${nowS()}::bigint
    from json_to_recordset(${JSON.stringify(rows)}::json) as x(place_id text, scheme text, value text)
    on conflict (place_id, scheme, value) do update set last_seen = excluded.last_seen`);
}

/**
 * Record what sources state, in bulk: a statement identical to the current one only re-confirms it (retrieved_at and
 * revision move on); a changed one supersedes the current claim (kept, with superseded_at) and is inserted as new.
 */
export async function assertMany(rows: (Claim & { placeId: string })[]) {
  const clean = rows.filter((c) => !(c.value == null || c.value === "" || (Array.isArray(c.value) && !c.value.length) || (typeof c.value === "number" && !Number.isFinite(c.value))))
    .map((c) => ({ place_id: c.placeId, property: c.property, value: c.value, unit: c.unit ?? null, as_of: c.asOf ?? null, source_id: c.sourceId,
      source_ref: c.sourceRef ?? null, revision: c.revision ?? null, license: c.license ?? LICENSE[c.sourceId] ?? null, rank: c.rank ?? "normal", qualifiers: c.qualifiers ?? null }))
    // one statement per key in a batch: the last one wins
    .reduce((m, c) => m.set(`${c.place_id}|${c.property}|${c.source_id}|${c.source_ref ?? ""}`, c), new Map<string, any>());
  const list = [...clean.values()];
  let added = 0, changed = 0, confirmed = 0;
  for (let i = 0; i < list.length; i += 1000) {
    const batch = JSON.stringify(list.slice(i, i + 1000)), t = nowS();
    const incoming = sql`select * from json_to_recordset(${batch}::json) as x(place_id text, property text, value jsonb, unit text, as_of text,
      source_id text, source_ref text, revision text, license text, rank text, qualifiers jsonb)`;
    const match = sql`c.place_id = i.place_id and c.property = i.property and c.source_id = i.source_id and coalesce(c.source_ref, '') = coalesce(i.source_ref, '')
      and c.superseded_at is null and c.status <> 'rejected'`;
    const unchanged = sql`c.value = i.value and coalesce(c.as_of, '') = coalesce(i.as_of, '')`;
    await db().transaction(async (tx) => {
      // the same statement again: note we saw it, and keep its newest qualifiers (a research value re-checked on a new date)
      const a1 = await tx.execute(sql`update claims c set retrieved_at = ${t}, revision = coalesce(i.revision, c.revision), qualifiers = coalesce(i.qualifiers, c.qualifiers)
        from (${incoming}) i where ${match} and ${unchanged}`);
      const a2 = await tx.execute(sql`update claims c set superseded_at = ${t} from (${incoming}) i where ${match} and not (${unchanged})`);
      const a3 = await tx.execute(sql`insert into claims(place_id, property, value, unit, as_of, source_id, source_ref, revision, retrieved_at, license, rank, status, qualifiers)
        select i.place_id, i.property, i.value, i.unit, i.as_of, i.source_id, i.source_ref, i.revision, ${t}, i.license, coalesce(i.rank, 'normal'), 'live', i.qualifiers
        from (${incoming}) i where not exists (select 1 from claims c where ${match})`);
      confirmed += a1.rowCount ?? 0; changed += a2.rowCount ?? 0; added += (a3.rowCount ?? 0) - (a2.rowCount ?? 0);
    });
  }
  return { added, changed, confirmed };
}
export const assert = (placeId: string, cs: Claim[]) => assertMany(cs.map((c) => ({ ...c, placeId })));

// --------------------------------------------------------------------------------------------------- fetching
// the running tick's deadline: no request may outlive it, so a slow endpoint can never hold the scheduler past its limit
let deadline = Infinity;
export async function fetchJson(url: string, timeout = 60_000, accept = "application/json") {
  const wait = Math.max(1_000, Math.min(timeout, deadline - Date.now() - 2_000));
  const r = await fetch(url, { signal: AbortSignal.timeout(wait), headers: { "User-Agent": USER_AGENT, Accept: accept } });
  if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
  return r.json() as Promise<any>;
}
export async function sparql(query: string) {
  const j = await fetchJson(`${WIKIDATA_SPARQL()}?format=json&query=${encodeURIComponent(query)}`, 60_000, "application/sparql-results+json");
  return (j?.results?.bindings ?? []).map((b: any) => Object.fromEntries(Object.entries(b).map(([k, v]: any) => [k, v.value]))) as Record<string, string>[];
}
const qid = (uri?: string) => uri?.split("/").pop() ?? "";
const num = (v?: string) => (v == null || v === "" ? null : Number(v));
const point = (wkt?: string) => wktPoint(wkt);
const year = (d?: string) => d ? d.slice(0, 4) : null;

// Wikidata statements read through their best rank (truthy or BestRank), with the item's revision for every claim.
const IDS = `OPTIONAL { ?p wdt:P1566 ?gn } OPTIONAL { ?p wdt:P402 ?osm } OPTIONAL { ?p wdt:P3984 ?sub } OPTIONAL { ?p wdt:P3134 ?ta }
  OPTIONAL { ?wp schema:about ?p; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?enwiki }
  OPTIONAL { ?wv schema:about ?p; schema:isPartOf <https://en.wikivoyage.org/> ; schema:name ?voy }`;
const FACTS = `OPTIONAL { ?p p:P1082 [ ps:P1082 ?pop; a wikibase:BestRank; pq:P585 ?popAt ] } OPTIONAL { ?p wdt:P2046 ?area }
  OPTIONAL { ?p wdt:P625 ?coord } OPTIONAL { ?p wdt:P36 ?cap . ?cap rdfs:label ?capLabel FILTER(LANG(?capLabel) = "en") }
  OPTIONAL { ?p wdt:P2044 ?elev } OPTIONAL { ?p wdt:P571 ?inception } OPTIONAL { ?p wdt:P18 ?img } OPTIONAL { ?p schema:version ?rev }`;
const LABEL = `?p rdfs:label ?name FILTER(LANG(?name) = "en")`;

function idsOf(b: Record<string, string>) {
  return { wikidata: qid(b.p), geonames: b.gn, osm_relation: b.osm, subreddit: b.sub, tripadvisor: b.ta, enwiki: b.enwiki, enwikivoyage: b.voy };
}
function wdClaims(b: Record<string, string>): Claim[] {
  const ref = qid(b.p), rev = b.rev ?? null, base = { sourceId: "wikidata", sourceRef: ref, revision: rev };
  return [
    { ...base, property: "population", value: num(b.pop), asOf: year(b.popAt) },
    { ...base, property: "area_km2", value: num(b.area), unit: "km²" },
    { ...base, property: "capital", value: b.capLabel ? { name: b.capLabel, wikidata: qid(b.cap) } : null },
    { ...base, property: "elevation_m", value: num(b.elev), unit: "m" },
    { ...base, property: "inception", value: b.inception ? b.inception.slice(0, 10) : null },
    { ...base, property: "image", value: b.img ? b.img.replace(/^http:/, "https:") : null, license: "per file (Wikimedia Commons)" },
  ];
}
/** Several rows per item (multiple values): keep the first row of each item. */
const firstPer = (rows: Record<string, string>[]) => { const m = new Map<string, Record<string, string>>(); for (const r of rows) if (!m.has(r.p)) m.set(r.p, r); return [...m.values()]; };

/** Every country (Q6256 with an ISO 3166-1 code): identity, identifiers and core facts. */
async function loadCountries() {
  const rows = firstPer(await sparql(`#ia:countries
SELECT ?p ?name ?iso2 ?iso3 ?fips ?cont ?contLabel ?pop ?popAt ?area ?coord ?cap ?capLabel ?elev ?inception ?img ?rev ?hdi ?hdiAt ?gn ?osm ?sub ?ta ?enwiki ?voy WHERE {
  ?p wdt:P31 wd:Q6256; wdt:P297 ?iso2 . ${LABEL} OPTIONAL { ?p wdt:P298 ?iso3 } OPTIONAL { ?p wdt:P901 ?fips }
  OPTIONAL { ?p wdt:P30 ?cont . ?cont rdfs:label ?contLabel FILTER(LANG(?contLabel) = "en") }
  OPTIONAL { ?p p:P1081 [ ps:P1081 ?hdi; a wikibase:BestRank; pq:P585 ?hdiAt ] } ${FACTS} ${IDS} }`));
  // every continent each country is on (a separate query: one row per country and continent)
  const conts = new Map<string, string[]>();
  for (const r of await sparql(`#ia:continents
SELECT ?p ?contLabel WHERE { ?p wdt:P31 wd:Q6256; wdt:P30 ?cont . ?cont rdfs:label ?contLabel FILTER(LANG(?contLabel) = "en") }`))
    conts.set(qid(r.p), [...(conts.get(qid(r.p)) ?? []), r.contLabel]);
  const places: PlaceRow[] = [];
  for (const b of rows) {
    const c = point(b.coord), id = qid(b.p), name = (await mapping.lookup<string>("display_name", "wikidata", id, { note: false })) ?? b.name;
    places.push({ id, kind: "country", name, slug: slugify(name, id), parentId: null, cc: b.iso2, code: b.iso2, lat: c?.lat ?? null, lng: c?.lng ?? null, population: num(b.pop) });
  }
  await upsertPlaces(places);
  for (const b of rows) {
    const id = qid(b.p), raw = conts.get(id) ?? (b.contLabel ? [b.contLabel] : []);
    const mapped = [...new Set((await Promise.all(raw.map((r) => mapping.lookup<string[]>("continent", "wikidata", r)))).flat().filter((x): x is string => Boolean(x)))].sort();
    await putIds(id, { ...idsOf(b), iso2: b.iso2, iso3: b.iso3, fips: b.fips }, "wikidata");
    await assert(id, [...wdClaims(b),
      { property: "official_name", value: b.name, sourceId: "wikidata", sourceRef: id, revision: b.rev ?? null },
      { property: "continent", value: mapped.length ? mapped : null, sourceId: "wikidata", sourceRef: id, revision: b.rev ?? null, qualifiers: { raw } },
      { property: "hdi", value: num(b.hdi), asOf: year(b.hdiAt), sourceId: "wikidata", sourceRef: id, revision: b.rev ?? null }]);
  }
  await mapping.flushUnseen();
  return places.length;
}

/** First-level subdivisions (an ISO 3166-2 code, directly inside a country). */
/** First-level regions of a batch of countries: one query and one bulk write per batch, so it fits in a refresh. */
async function loadRegions(countryIds: string[]) {
  if (!countryIds.length) return 0;
  const rows = firstPer(await sparql(`#ia:regions
SELECT ?p ?name ?code ?country ?pop ?popAt ?area ?coord ?cap ?capLabel ?elev ?inception ?img ?rev ?gn ?osm ?sub ?ta ?enwiki ?voy WHERE {
  VALUES ?country { ${countryIds.map((id) => `wd:${id}`).join(" ")} } ?p wdt:P300 ?code; wdt:P131 ?country . ${LABEL} ${FACTS} ${IDS} }`));
  const countries = new Map((await queryRows<{ id: string; cc: string }>(db(), sql`select id, cc from places where kind = 'country'`)).map((r) => [r.id, r.cc]));
  const batch = new Set(countryIds), mine = rows.filter((b) => batch.has(qid(b.country)) && countries.has(qid(b.country)));
  const places: PlaceRow[] = mine.map((b) => { const c = point(b.coord); return { id: qid(b.p), kind: "region", name: b.name,
    slug: slugify(b.name, qid(b.p)), parentId: qid(b.country), cc: countries.get(qid(b.country)) ?? null, code: b.code, lat: c?.lat ?? null, lng: c?.lng ?? null, population: num(b.pop) }; });
  await upsertPlaces(places);
  await putIdsMany(mine.map((b) => ({ placeId: qid(b.p), ids: { ...idsOf(b), iso3166_2: b.code } })), "wikidata");
  await assertMany(mine.flatMap((b) => wdClaims(b).map((c) => ({ ...c, placeId: qid(b.p) }))));
  return places.length;
}

/** Cities of 100,000 or more in one country, placed in their region when Wikidata says which. */
async function loadCities(countryId: string) {
  const rows = firstPer(await sparql(`#ia:cities
SELECT ?p ?name ?r ?pop ?popAt ?area ?coord ?cap ?capLabel ?elev ?inception ?img ?rev ?gn ?osm ?sub ?ta ?enwiki ?voy ?ao WHERE {
  ?p wdt:P17 wd:${countryId}; wdt:P1082 ?popf . FILTER(?popf >= 100000)
  VALUES ?t { wd:Q515 wd:Q1549591 wd:Q1637706 wd:Q200250 } ?p wdt:P31 ?t . ${LABEL}
  OPTIONAL { ?p wdt:P131 ?r1 . ?r1 wdt:P300 [] . BIND(?r1 AS ?r) } OPTIONAL { ?p wdt:P7772 ?ao } ${FACTS} ${IDS} }`));
  const [country] = await queryRows<{ cc: string }>(db(), sql`select cc from places where id = ${countryId}`);
  const regions = new Set((await queryRows<{ id: string }>(db(), sql`select id from places where kind = 'region' and parent_id = ${countryId}`)).map((r) => r.id));
  const places: PlaceRow[] = rows.map((b) => { const c = point(b.coord), r = qid(b.r); return { id: qid(b.p), kind: "city", name: b.name, slug: slugify(b.name, qid(b.p)),
    parentId: regions.has(r) ? r : countryId, cc: country?.cc ?? null, code: null, lat: c?.lat ?? null, lng: c?.lng ?? null, population: num(b.pop) }; });
  await upsertPlaces(places);
  await putIdsMany(rows.map((b) => ({ placeId: qid(b.p), ids: { ...idsOf(b), atlas_obscura: b.ao } })), "wikidata");
  await assertMany(rows.flatMap((b) => wdClaims(b).map((c) => ({ ...c, placeId: qid(b.p) }))));
  return places.length;
}

/** Neighbourhoods and notable places (museums, parks, monuments…) directly inside a batch of cities. The classes come
 * from the mapping table's place_type domain, so adding a mapping there extends what we load. Only items with articles
 * in at least three Wikipedias count as notable, which keeps stray items out. */
async function loadWithin(cityIds: string[]) {
  if (!cityIds.length) return 0;
  const types = (await mapping.list()).filter((m: any) => m.domain === "place_type" && m.canonical != null && !STREET_TYPES.has(m.canonical)) as { raw: string; canonical: string }[];
  const typeOf = new Map(types.map((t) => [t.raw, t.canonical]));
  const rows = await sparql(`#ia:within
SELECT ?x ?name ?city ?t ?coord ?img ?rev ?sl ?inception ?heritageLabel ?visitors ?height ?web ?ao ?enwiki ?voy ?osm WHERE {
  VALUES ?city { ${cityIds.map((c) => `wd:${c}`).join(" ")} } VALUES ?t { ${types.map((t) => `wd:${t.raw}`).join(" ")} }
  ?x wdt:P131 ?city; wdt:P31 ?t; wikibase:sitelinks ?sl . FILTER(?sl >= 3) ?x rdfs:label ?name FILTER(LANG(?name) = "en")
  OPTIONAL { ?x wdt:P625 ?coord } OPTIONAL { ?x wdt:P18 ?img } OPTIONAL { ?x schema:version ?rev } OPTIONAL { ?x wdt:P571 ?inception }
  OPTIONAL { ?x wdt:P1435 ?heritage . ?heritage rdfs:label ?heritageLabel FILTER(LANG(?heritageLabel) = "en") }
  OPTIONAL { ?x wdt:P1174 ?visitors } OPTIONAL { ?x wdt:P2048 ?height } OPTIONAL { ?x wdt:P856 ?web } OPTIONAL { ?x wdt:P7772 ?ao } OPTIONAL { ?x wdt:P402 ?osm }
  OPTIONAL { ?wp schema:about ?x; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?enwiki }
  OPTIONAL { ?wv schema:about ?x; schema:isPartOf <https://en.wikivoyage.org/> ; schema:name ?voy } }`);
  const cities = new Map((await queryRows<{ id: string; cc: string }>(db(), sql`select id, cc from places where id = any(${sql.param(cityIds)})`)).map((r) => [r.id, r.cc]));
  const items = new Map<string, Record<string, string>>();
  for (const r of rows) if (!items.has(r.x)) items.set(r.x, r);
  const places: PlaceRow[] = [], claims: (Claim & { placeId: string })[] = [];
  for (const b of items.values()) {
    const id = qid(b.x), type = typeOf.get(qid(b.t)) ?? "place", c = point(b.coord);
    places.push({ id, kind: kindOf(type), name: b.name, slug: slugify(b.name, id), parentId: qid(b.city), cc: cities.get(qid(b.city)) ?? null, code: null, lat: c?.lat ?? null, lng: c?.lng ?? null, population: null });
    const base = { placeId: id, sourceId: "wikidata", sourceRef: id, revision: b.rev ?? null };
    claims.push({ ...base, property: "type", value: type, qualifiers: { raw: qid(b.t) } }, { ...base, property: "notability", value: num(b.sl), qualifiers: { method: "Wikipedia articles about it" } },
      { ...base, property: "inception", value: b.inception ? b.inception.slice(0, 10) : null }, { ...base, property: "heritage", value: b.heritageLabel ?? null },
      { ...base, property: "visitors_per_year", value: num(b.visitors) }, { ...base, property: "height_m", value: num(b.height), unit: "m" },
      { ...base, property: "website", value: b.web ?? null }, { ...base, property: "image", value: b.img ? b.img.replace(/^http:/, "https:") : null, license: "per file (Wikimedia Commons)" });
  }
  await upsertPlaces(places);
  await putIdsMany([...items.values()].map((b) => ({ placeId: qid(b.x), ids: { wikidata: qid(b.x), enwiki: b.enwiki, enwikivoyage: b.voy, osm_relation: b.osm, atlas_obscura: b.ao } })), "wikidata");
  await assertMany(claims);
  return places.length;
}

const inList = (ids: string[]) => sql.join(ids.map((i) => sql`${i}`), sql`, `);
/** A street needs this many Wikipedia articles about it to count as famous; a neighbourhood needs NEIGHBOURHOOD_MIN. */
const STREET_MIN = 5, NEIGHBOURHOOD_MIN = 3;

/** Neighbourhoods and famous streets, promenades and squares of a batch of cities: inside the city or one division down
 * (a street in a borough of the city), typed through the place_type mapping, with length, population, area, what it's
 * named after and its Who's On First id (for its boundary). */
async function loadLocal(cityIds: string[]) {
  if (!cityIds.length) return 0;
  const types = ((await mapping.list()).filter((m: any) => m.domain === "place_type" && typeof m.canonical === "string"
    && (STREET_TYPES.has(m.canonical) || NEIGHBOURHOOD_TYPES.has(m.canonical))) as { raw: string; canonical: string }[]);
  if (!types.length) return 0;
  const typeOf = new Map(types.map((t) => [t.raw, t.canonical]));
  const rows = await sparql(`#ia:local
SELECT ?x ?name ?city ?t ?sl ?coord ?img ?rev ?inception ?heritageLabel ?len ?pop ?area ?named ?namedLabel ?wof ?web ?ao ?osm ?enwiki ?voy WHERE {
  VALUES ?city { ${cityIds.map((c) => `wd:${c}`).join(" ")} } VALUES ?t { ${types.map((t) => `wd:${t.raw}`).join(" ")} }
  ?x wdt:P31 ?t; wdt:P131/wdt:P131? ?city; wikibase:sitelinks ?sl . FILTER(?sl >= ${NEIGHBOURHOOD_MIN}) ?x rdfs:label ?name FILTER(LANG(?name) = "en")
  OPTIONAL { ?x wdt:P625 ?coord } OPTIONAL { ?x wdt:P18 ?img } OPTIONAL { ?x schema:version ?rev } OPTIONAL { ?x wdt:P571 ?inception }
  OPTIONAL { ?x wdt:P1435 ?heritage . ?heritage rdfs:label ?heritageLabel FILTER(LANG(?heritageLabel) = "en") }
  OPTIONAL { ?x p:P2043/psn:P2043/wikibase:quantityAmount ?len } OPTIONAL { ?x wdt:P1082 ?pop } OPTIONAL { ?x p:P2046/psn:P2046/wikibase:quantityAmount ?area }
  OPTIONAL { ?x wdt:P138 ?named . ?named rdfs:label ?namedLabel FILTER(LANG(?namedLabel) = "en") }
  OPTIONAL { ?x wdt:P6766 ?wof } OPTIONAL { ?x wdt:P856 ?web } OPTIONAL { ?x wdt:P7772 ?ao } OPTIONAL { ?x wdt:P402 ?osm }
  OPTIONAL { ?wp schema:about ?x; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?enwiki }
  OPTIONAL { ?wv schema:about ?x; schema:isPartOf <https://en.wikivoyage.org/> ; schema:name ?voy } }`);
  const cities = new Map((await queryRows<{ id: string; cc: string }>(db(), sql`select id, cc from places where id in (${inList(cityIds)})`)).map((r) => [r.id, r.cc]));
  const items = new Map<string, Record<string, string>>();
  for (const r of rows) if (!items.has(r.x) && cities.has(qid(r.city)) && typeOf.has(qid(r.t))) items.set(r.x, r);
  const places: PlaceRow[] = [], claims: (Claim & { placeId: string })[] = [], ids: { placeId: string; ids: Record<string, string | undefined> }[] = [];
  for (const b of items.values()) {
    const id = qid(b.x), type = typeOf.get(qid(b.t))!, kind = kindOf(type), c = point(b.coord), sl = num(b.sl) ?? 0;
    if (kind === "street" && sl < STREET_MIN) continue;
    places.push({ id, kind, name: b.name, slug: slugify(b.name, id), parentId: qid(b.city), cc: cities.get(qid(b.city)) ?? null, code: null,
      lat: c?.lat ?? null, lng: c?.lng ?? null, population: kind === "neighbourhood" ? num(b.pop) : null });
    const base = { placeId: id, sourceId: "wikidata", sourceRef: id, revision: b.rev ?? null };
    const area = num(b.area), len = num(b.len);
    claims.push({ ...base, property: "type", value: type, qualifiers: { raw: qid(b.t) } }, { ...base, property: "notability", value: sl, qualifiers: { method: "Wikipedia articles about it" } },
      { ...base, property: "inception", value: b.inception ? b.inception.slice(0, 10) : null }, { ...base, property: "heritage", value: b.heritageLabel ?? null },
      { ...base, property: "length_m", value: len != null ? Math.round(len) : null, unit: "m" }, { ...base, property: "population", value: num(b.pop) },
      { ...base, property: "area_km2", value: area != null ? Math.round(area / 1e4) / 100 : null, unit: "km²" },
      { ...base, property: "named_after", value: b.namedLabel ? { name: b.namedLabel, wikidata: qid(b.named) } : null },
      { ...base, property: "website", value: b.web ?? null }, { ...base, property: "image", value: b.img ? b.img.replace(/^http:/, "https:") : null, license: "per file (Wikimedia Commons)" });
    ids.push({ placeId: id, ids: { wikidata: id, enwiki: b.enwiki, enwikivoyage: b.voy, osm_relation: b.osm, atlas_obscura: b.ao, whosonfirst: b.wof } });
  }
  await upsertPlaces(places);
  await putIdsMany(ids, "wikidata");
  await assertMany(claims);
  return places.length;
}

/** The Michelin star (Q20824563) as an open award record on Wikidata: restaurants in a batch of cities, each with the
 * number of stars and the year where the record gives them (never guessed), linking to the guide. */
const MICHELIN = "Q20824563";
async function loadMichelin(cityIds: string[]) {
  if (!cityIds.length) return 0;
  const rows = await sparql(`#ia:michelin
SELECT ?x ?name ?city ?stars ?when ?coord ?rev ?web ?sl ?enwiki WHERE {
  VALUES ?city { ${cityIds.map((c) => `wd:${c}`).join(" ")} } ?x p:P166 ?aw . ?aw ps:P166 wd:${MICHELIN} .
  OPTIONAL { ?aw pq:P1114 ?stars } OPTIONAL { ?aw pq:P585 ?when } ?x wdt:P131/wdt:P131? ?city . ?x rdfs:label ?name FILTER(LANG(?name) = "en")
  OPTIONAL { ?x wdt:P625 ?coord } OPTIONAL { ?x schema:version ?rev } OPTIONAL { ?x wdt:P856 ?web } OPTIONAL { ?x wikibase:sitelinks ?sl }
  OPTIONAL { ?wp schema:about ?x; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?enwiki } }`);
  const cities = new Map((await queryRows<{ id: string; cc: string }>(db(), sql`select id, cc from places where id in (${inList(cityIds)})`)).map((r) => [r.id, r.cc]));
  // one restaurant, several records (one a year): keep the latest
  const latest = new Map<string, Record<string, string>>();
  for (const r of rows) { if (!cities.has(qid(r.city))) continue; const cur = latest.get(r.x); if (!cur || String(r.when ?? "") > String(cur.when ?? "")) latest.set(r.x, r); }
  const places: PlaceRow[] = [], claims: (Claim & { placeId: string })[] = [];
  for (const b of latest.values()) {
    const id = qid(b.x), c = point(b.coord);
    places.push({ id, kind: "place", name: b.name, slug: slugify(b.name, id), parentId: qid(b.city), cc: cities.get(qid(b.city)) ?? null, code: null, lat: c?.lat ?? null, lng: c?.lng ?? null, population: null });
    const base = { placeId: id, sourceId: "wikidata", sourceRef: id, revision: b.rev ?? null };
    claims.push({ ...base, property: "type", value: "restaurant", qualifiers: { raw: `award ${MICHELIN}` } },
      { ...base, property: "michelin_stars", value: { stars: num(b.stars), year: year(b.when) }, asOf: year(b.when), qualifiers: { method: "Wikidata award record (P166 Michelin star)" } },
      { ...base, property: "notability", value: num(b.sl), qualifiers: { method: "Wikipedia articles about it" } }, { ...base, property: "website", value: b.web ?? null });
  }
  await upsertPlaces(places);
  await putIdsMany([...latest.values()].map((b) => ({ placeId: qid(b.x), ids: { wikidata: qid(b.x), enwiki: b.enwiki } })), "wikidata");
  await assertMany(claims);
  return places.length;
}

/** Awards from open award records (Wikidata P166, with the year): European Capital of Culture, Green Capital, prizes for
 * buildings and parks. The Michelin star has its own property. */
async function loadAwards(placeIds: string[]) {
  if (!placeIds.length) return 0;
  const rows = await sparql(`#ia:awards
SELECT ?x ?award ?awardLabel ?when WHERE { VALUES ?x { ${placeIds.map((c) => `wd:${c}`).join(" ")} } ?x p:P166 ?st . ?st ps:P166 ?award .
  ?award rdfs:label ?awardLabel FILTER(LANG(?awardLabel) = "en") OPTIONAL { ?st pq:P585 ?when } }`);
  const by = new Map<string, { name: string; wikidata: string; year: string | null }[]>();
  for (const r of rows) {
    if (qid(r.award) === MICHELIN) continue;
    const list = by.get(qid(r.x)) ?? by.set(qid(r.x), []).get(qid(r.x))!;
    if (!list.some((a) => a.wikidata === qid(r.award) && a.year === year(r.when))) list.push({ name: r.awardLabel, wikidata: qid(r.award), year: year(r.when) });
  }
  const claims = [...by].map(([id, list]) => ({ placeId: id, property: "awards", sourceId: "wikidata", sourceRef: id,
    value: list.sort((a, b) => String(b.year ?? "").localeCompare(String(a.year ?? "")) || a.name.localeCompare(b.name)).slice(0, 20),
    qualifiers: { method: "Wikidata award records (P166), with the year (P585)" } }));
  await assertMany(claims);
  return claims.length;
}

/** Everything local for one country's cities: neighbourhoods and streets, Michelin stars, then awards for the cities and
 * what's in them. Returns null when the deadline cut it short (so the country is tried again next time). */
async function loadLocalFor(countryId: string, end: number) {
  const cities = (await queryRows<{ id: string }>(db(), sql`select id from places where kind = 'city' and cc = (select cc from places where id = ${countryId}) order by population desc nulls last`)).map((r) => r.id);
  let local = 0, michelin = 0, awards = 0;
  for (let i = 0; i < cities.length; i += 10) { if (Date.now() > end - 6_000) return null; local += await loadLocal(cities.slice(i, i + 10)); }
  for (let i = 0; i < cities.length; i += 10) { if (Date.now() > end - 6_000) return null; michelin += await loadMichelin(cities.slice(i, i + 10)); }
  const all = cities.length ? [...cities, ...(await queryRows<{ id: string }>(db(), sql`select id from places where parent_id in (${inList(cities)}) and id ~ '^Q[0-9]+$' order by id`)).map((r) => r.id)] : [];
  for (let i = 0; i < all.length; i += 150) { if (Date.now() > end - 6_000) return null; awards += await loadAwards(all.slice(i, i + 150)); }
  return { cities: cities.length, local, michelin, awards };
}

/** Boundaries of the next neighbourhoods (then cities) with a Who's On First id, each kept 180 days. A geometry is
 * stored only when its own source's licence allows it (the wof_geom_licence mapping); otherwise we note why. One file
 * a request, each with its own timeout, all written in one statement. */
async function loadShapes(limit = 12) {
  const due = await queryRows<{ place_id: string; value: string }>(db(), sql`select i.place_id, i.value from place_ids i join places p on p.id = i.place_id
    left join place_shapes s on s.place_id = i.place_id
    where i.scheme = 'whosonfirst' and p.kind in ('neighbourhood', 'city') and (s.place_id is null or s.retrieved_at < ${nowS() - 180 * 86400})
    order by (s.place_id is null) desc, (p.kind = 'neighbourhood') desc, i.place_id limit ${limit}`);
  const base = setting<string>("services.whosonfirst"), out: any[] = [];
  let kept = 0, refused = 0, failed = 0;
  for (const d of due) {
    if (Date.now() > deadline - 4_000) break;
    const id = d.value.replace(/\D/g, "");
    if (!id) continue;
    try {
      const f = await fetchJson(`${base}/${id.match(/.{1,3}/g)!.join("/")}/${id}.geojson`, 15_000, "application/geo+json, application/json");
      const src = String(f?.properties?.["src:geom"] ?? "").toLowerCase();
      const licence = await mapping.lookup<string | false>("wof_geom_licence", "whosonfirst", src || "unknown");
      const shape = licence ? simplify(f?.geometry) : null;
      if (shape) kept++; else refused++;
      out.push({ place_id: d.place_id, source_ref: id, geometry: shape?.geometry ?? null, license: shape ? licence : null,
        note: shape ? `geometry from ${src}` : licence ? "not a polygon" : `geometry from ${src || "an unnamed source"}: its licence doesn't let us keep it`,
        w: shape?.box.w ?? null, s: shape?.box.s ?? null, e: shape?.box.e ?? null, n: shape?.box.n ?? null, points: shape?.points ?? null, at: nowS() });
    } catch (e: any) {   // noted, and tried again in a week rather than every tick
      failed++;
      out.push({ place_id: d.place_id, source_ref: id, geometry: null, license: null, note: `fetch failed: ${String(e?.message ?? e).slice(0, 100)}`, at: nowS() - 173 * 86400 });
    }
  }
  const failedSql = sql`excluded.note like 'fetch failed%'`;
  if (out.length) await db().execute(sql`insert into place_shapes(place_id, source_id, source_ref, geometry, license, note, w, s, e, n, points, retrieved_at)
    select place_id, 'whosonfirst', source_ref, geometry, license, note, w, s, e, n, points, at from json_to_recordset(${JSON.stringify(out)}::json)
      as x(place_id text, source_ref text, geometry jsonb, license text, note text, w float8, s float8, e float8, n float8, points int, at bigint)
    on conflict (place_id) do update set retrieved_at = excluded.retrieved_at, source_ref = excluded.source_ref,
      -- a failed refresh keeps the outline we have and only moves the date on
      geometry = case when ${failedSql} then place_shapes.geometry else excluded.geometry end, license = case when ${failedSql} then place_shapes.license else excluded.license end,
      note = case when ${failedSql} and place_shapes.geometry is not null then place_shapes.note else excluded.note end,
      w = case when ${failedSql} then place_shapes.w else excluded.w end, s = case when ${failedSql} then place_shapes.s else excluded.s end,
      e = case when ${failedSql} then place_shapes.e else excluded.e end, n = case when ${failedSql} then place_shapes.n else excluded.n end,
      points = case when ${failedSql} then place_shapes.points else excluded.points end`);
  await mapping.flushUnseen();
  return { kept, refused, failed };
}

/** Counts that make superlatives, per country. Each kind is its own query and its own refresh step, so one slow count
 * never holds up the others. */
const COUNTS = { world_heritage_sites: "?s wdt:P1435 wd:Q9259", national_parks: "?s wdt:P31 wd:Q46169", botanical_gardens: "?s wdt:P31 wd:Q167346" } as const;
async function loadCount(prop: keyof typeof COUNTS) {
  const pattern = COUNTS[prop];
  const known = new Set((await queryRows<{ id: string }>(db(), sql`select id from places where kind = 'country'`)).map((r) => r.id));
  const rows = await sparql(`#ia:count:${prop}
SELECT ?p (COUNT(DISTINCT ?s) AS ?n) WHERE { ${pattern} ; wdt:P17 ?p . } GROUP BY ?p`);
  const all = rows.filter((b) => known.has(qid(b.p))).map((b) => ({ placeId: qid(b.p), property: prop, value: num(b.n), sourceId: "wikidata", sourceRef: `count:${prop}`,
    asOf: new Date().toISOString().slice(0, 10), qualifiers: { method: `Wikidata items: ${pattern.replace("?s ", "")}, by country (P17)` } }));
  await assertMany(all);
  return all.length;
}

const WB = [["SP.POP.TOTL", "population", null], ["NY.GDP.PCAP.CD", "gdp_per_capita", "US$"], ["SP.DYN.LE00.IN", "life_expectancy", "years"],
  ["IT.NET.USER.ZS", "internet_users_pct", "%"], ["ST.INT.ARVL", "tourist_arrivals", null], ["SP.URB.TOTL.IN.ZS", "urban_pct", "%"],
  ["AG.LND.FRST.ZS", "forest_pct", "%"], ["EN.POP.DNST", "density_per_km2", "people/km²"],
  // quality of life, infrastructure, internet, health, environment and safety (countries, world.md)
  ["EG.ELC.ACCS.ZS", "electricity_access_pct", "%"], ["SH.H2O.SMDW.ZS", "safe_water_pct", "%"], ["IT.NET.BBND.P2", "broadband_per_100", "per 100 people"],
  ["IT.CEL.SETS.P2", "mobile_per_100", "per 100 people"], ["SH.MED.PHYS.ZS", "physicians_per_1000", "per 1,000 people"], ["SH.MED.BEDS.ZS", "hospital_beds_per_1000", "per 1,000 people"],
  ["SP.DYN.IMRT.IN", "infant_mortality_per_1000", "per 1,000 live births"], ["EG.FEC.RNEW.ZS", "renewable_energy_pct", "%"],
  ["EN.ATM.PM25.MC.M3", "pm25", "µg/m³"], ["VC.IHR.PSRC.P5", "homicides_per_100k", "per 100,000 people"],
  // prices compared with the US at market rates (1 = US prices): the cost side of "best places to move to"
  ["PA.NUS.PPPC.RF", "price_level", "ratio"],
  // the canonical record's people, economy, business, health and education themes
  ["SP.POP.GROW", "population_growth_pct", "%"], ["SP.POP.65UP.TO.ZS", "aged_65_plus_pct", "%"], ["SP.DYN.TFRT.IN", "fertility_rate", "births per woman"],
  ["SM.POP.TOTL.ZS", "migrants_pct", "%"], ["NY.GNP.PCAP.PP.CD", "gni_per_capita_ppp", "international $"], ["NY.GDP.MKTP.KD.ZG", "gdp_growth_pct", "%"],
  ["FP.CPI.TOTL.ZG", "inflation_pct", "%"], ["SL.UEM.TOTL.ZS", "unemployment_pct", "%"], ["SL.TLF.CACT.FE.ZS", "women_in_work_pct", "%"], ["SI.POV.GINI", "gini", "index 0-100"],
  ["NE.EXP.GNFS.ZS", "exports_pct_gdp", "%"], ["GC.TAX.TOTL.GD.ZS", "tax_revenue_pct_gdp", "%"], ["IC.BUS.NDNS.ZS", "new_business_density", "per 1,000 people aged 15-64"],
  ["SH.XPD.CHEX.GD.ZS", "health_spending_pct_gdp", "%"], ["SE.ADT.LITR.ZS", "literacy_pct", "%"], ["SE.TER.ENRR", "tertiary_enrolment_pct", "%"],
  ["SE.XPD.TOTL.GD.ZS", "education_spending_pct_gdp", "%"]] as const;
/** The latest value of one indicator for every country, pinned to the World Bank's own last-updated date. One indicator
 * a refresh step, so each saves on its own and a slow answer never loses the others. */
async function loadWorldBank(code: string, prop: string, unit: string | null) {
  const iso3 = new Map((await queryRows<{ place_id: string; value: string }>(db(), sql`select place_id, value from place_ids where scheme = 'iso3'`)).map((r) => [r.value, r.place_id]));
  const [meta, rows] = await fetchJson(`${setting<string>("services.worldbank")}/country/all/indicator/${code}?format=json&mrv=1&per_page=400`);
  const all = ((rows ?? []) as any[]).filter((r) => iso3.has(r.countryiso3code) && r.value != null).map((r) => ({ placeId: iso3.get(r.countryiso3code)!,
    property: prop, value: Number(r.value), unit, asOf: String(r.date), sourceId: "worldbank", sourceRef: code, revision: meta?.lastupdated ?? null }));
  await assertMany(all);
  return all.length;
}

/** Bump when loadFactbook reads more fields, so the frozen edition is read once more. */
const FACTBOOK_FIELDS = 2;
const strip = (s?: string) => s?.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() || null;
const firstNumber = (s?: string | null) => { const m = s?.replace(/,/g, "").match(/-?\d+(\.\d+)?/); return m ? Number(m[0]) : null; };
/** Geography and the slow-changing details from the final Factbook edition, pinned to the archive's commit. Frozen. */
async function loadFactbook() {
  const api = setting<string>("services.factbook_api"), raw = setting<string>("services.factbook");
  const head = await fetchJson(`${api}/commits/master`).catch(() => null);
  const sha: string = head?.sha ?? "master";
  const tree = await fetchJson(`${api}/git/trees/${sha}?recursive=1`);
  const files: string[] = (tree?.tree ?? []).map((t: any) => t.path).filter((p: string) => /^[a-z-]+\/[a-z]{2}\.json$/.test(p));
  const byFips = new Map((await queryRows<{ place_id: string; value: string }>(db(), sql`select place_id, value from place_ids where scheme = 'fips'`)).map((r) => [r.value.toLowerCase(), r.place_id]));
  let n = 0;
  for (const f of files) {
    const id = byFips.get(f.split("/")[1].slice(0, 2)); if (!id) continue;
    const d = await fetchJson(`${raw}/${sha}/${f}`).catch(() => null); if (!d) continue;
    const g = d.Geography ?? {}, ppl = d["People and Society"] ?? {}, gov = d.Government ?? {}, env = d.Environment ?? {}, tr = d.Transportation ?? {}, com = d.Communications ?? {};
    const t = (o: any) => strip(o?.text);
    const base = { sourceId: "factbook", sourceRef: f, revision: sha, asOf: "2025 edition" };
    await assert(id, [
      { ...base, property: "background", value: t(d.Introduction?.Background) },
      { ...base, property: "area_comparative", value: t(g["Area - comparative"]) },
      { ...base, property: "coastline_km", value: firstNumber(t(g.Coastline)), unit: "km", qualifiers: { text: t(g.Coastline) } },
      { ...base, property: "climate", value: t(g.Climate) }, { ...base, property: "terrain", value: t(g.Terrain) },
      { ...base, property: "highest_point", value: t(g.Elevation?.["highest point"]) }, { ...base, property: "lowest_point", value: t(g.Elevation?.["lowest point"]) },
      { ...base, property: "mean_elevation", value: t(g.Elevation?.["mean elevation"]) },
      { ...base, property: "natural_resources", value: t(g["Natural resources"]) }, { ...base, property: "natural_hazards", value: t(g["Natural hazards"]) },
      { ...base, property: "languages", value: t(ppl.Languages) }, { ...base, property: "median_age", value: t(ppl["Median age"]?.total) },
      { ...base, property: "national_symbols", value: t(gov["National symbol(s)"]) }, { ...base, property: "national_anthem", value: t(gov["National anthem(s)"]?.name) },   // the title only, never lyrics
      { ...base, property: "independence", value: t(gov.Independence) },
      // infrastructure and environment (field names as the archive spells them; absent fields are simply skipped)
      { ...base, property: "airports", value: firstNumber(t(tr.Airports) ?? t(tr.Airports?.total)), qualifiers: { text: t(tr.Airports) ?? t(tr.Airports?.total) } },
      { ...base, property: "railways_km", value: firstNumber(t(tr.Railways?.total) ?? t(tr.Railways)), unit: "km", qualifiers: { text: t(tr.Railways?.total) ?? t(tr.Railways) } },
      { ...base, property: "roadways_km", value: firstNumber(t(tr.Roadways?.total) ?? t(tr.Roadways)), unit: "km", qualifiers: { text: t(tr.Roadways?.total) ?? t(tr.Roadways) } },
      { ...base, property: "internet_code", value: t(com["Internet country code"]) },
      { ...base, property: "environmental_issues", value: t(env["Environmental issues"] ?? env["Environment - current issues"]) },
    ]);
    n++;
  }
  return { countries: n, revision: sha };
}

/** Ranking facts (rank, year, source and citation only), curated in server/data/rankings.json (or Admin › Content's version). */
async function loadRankings() {
  const file = JSON.parse(await content.text("rankings")) as { rankings: { source: string; edition: string; citation: string; level: string;
    entries: { place?: string; city?: string; name: string; rank: number; score?: number }[] }[] };
  const known = new Map((await queryRows<{ id: string; name: string }>(db(), sql`select id, name from places`)).map((r) => [r.id, r.name]));
  const fold = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  // entries named by city (neighbourhoods): the place of that name inside the city, if we have loaded it
  const inCity = async (city: string, name: string) => (await queryRows<{ id: string; name: string }>(db(), sql`select id, name from places where parent_id = ${city}`))
    .find((p) => fold(p.name) === fold(name))?.id;
  let n = 0;
  for (const r of file.rankings) for (const e of r.entries) {
    const raw = e.place ?? (e.city ? await inCity(e.city, e.name) : undefined);
    if (!raw) continue;
    const id = (await mapping.lookup<string>("place_id", "rankings", raw, { note: false })) ?? raw;   // the id we keep for that place
    const name = known.get(id);   // attach only to the place we expect: the id must exist and its name match (or be a known alias)
    const alias = await mapping.lookup<string>("name_alias", "rankings", e.name, { note: false });
    if (!name || !(fold(name).includes(fold(e.name)) || fold(e.name).includes(fold(name)) || alias === id)) continue;
    await assert(id, [{ property: `rank.${r.source}`, value: { rank: e.rank, score: e.score ?? null, of: r.level }, asOf: r.edition, sourceId: r.source,
      sourceRef: r.citation, license: "fact (rank and year) with citation" }]); n++;
  }
  return n;
}

// ---------------------------------------------------------------------------------------------------- the tick
/** One slice of the reference refresh (Vercel Cron): countries weekly, then regions, then cities a few countries at a
 * time, counts and World Bank monthly, the Factbook once, rankings when the file changes. */
export async function tick(budgetMs = 20_000) {
  const end = Date.now() + budgetMs; deadline = end;
  try { return await runTick(end); } finally { deadline = Infinity; }
}
async function runTick(end: number) {
  const st = await stateGet<any>("reference_progress", {}), ran: string[] = [];
  await mapping.reload();
  const due = (k: string, days: number) => !st[k] || nowS() - st[k] > days * 86400;
  // a step that fails (a slow or down source) is reported and waits 3 hours, and never stops the steps after it
  const failed = (st.failed && typeof st.failed === "object" ? st.failed : {}) as Record<string, number>;
  const step = async (k: string, fn: () => Promise<unknown>) => {
    if (Date.now() > end - 5_000 || (failed[k] && nowS() - failed[k] < 3 * 3600)) return;
    const t = Date.now();
    try { ran.push(`${k}: ${JSON.stringify(await fn())}`); st[k] = nowS(); delete failed[k]; }
    catch (e: any) { failed[k] = nowS(); ran.push(`${k}: error after ${Math.round((Date.now() - t) / 1000)} s: ${String(e?.message ?? e).slice(0, 120)}`); }
    st.failed = failed; await stateSet("reference_progress", st);
  };
  if (due("countries", 7)) await step("countries", loadCountries);
  for (const k of Object.keys(COUNTS) as (keyof typeof COUNTS)[]) if (due(`count_${k}`, 30)) await step(`count_${k}`, () => loadCount(k));
  for (const [code, prop, unit] of WB) if (due(`wb_${code}`, 30)) await step(`wb_${code}`, () => loadWorldBank(code, prop, unit));
  // the Factbook is frozen: loaded once, and again only when we read more of its fields
  if (!st.factbook || st.factbook_fields !== FACTBOOK_FIELDS) {
    await step("factbook", loadFactbook);
    if (!failed.factbook && st.factbook) { st.factbook_fields = FACTBOOK_FIELDS; await stateSet("reference_progress", st); }
  }
  if (due("rankings", 1)) await step("rankings", loadRankings);
  await mapping.flushUnseen().catch(() => 0);
  // regions: the next 20 countries whose regions are oldest, weekly each
  const countryIds = (await queryRows<{ id: string }>(db(), sql`select id from places where kind = 'country' order by id`)).map((r) => r.id);
  const regionsAt = (st.regions && typeof st.regions === "object" ? st.regions : {}) as Record<string, number>;
  const regionDue = countryIds.filter((id) => !regionsAt[id] || nowS() - regionsAt[id] > 7 * 86400);
  for (let i = 0; i < regionDue.length && i < 60 && Date.now() < end - 8_000; i += 20) {
    const slice = regionDue.slice(i, i + 20);
    const n = await loadRegions(slice).catch((e) => `error: ${String(e?.message ?? e).slice(0, 80)}`);
    if (typeof n === "number") { for (const id of slice) regionsAt[id] = nowS(); st.regions = regionsAt; await stateSet("reference_progress", st); }
    ran.push(`regions ${slice[0]}…: ${n}`);
  }
  // cities: the next few countries whose cities are oldest
  const todo = await queryRows<{ id: string }>(db(), sql`select id from places where kind = 'country' order by id`);
  const cities = (st.cities ?? {}) as Record<string, number>;
  for (const c of todo.filter((c) => !cities[c.id] || nowS() - cities[c.id] > 30 * 86400).slice(0, 25)) {
    if (Date.now() > end - 8_000) break;
    const n = await loadCities(c.id).then(async (k) => {
      // then their neighbourhoods and notable places, 40 cities a query
      const ids = (await queryRows<{ id: string }>(db(), sql`select id from places where kind = 'city' and cc = (select cc from places where id = ${c.id}) order by population desc nulls last`)).map((r) => r.id);
      let w = 0; for (let i = 0; i < ids.length && Date.now() < end - 6_000; i += 40) w += await loadWithin(ids.slice(i, i + 40));
      return `${k} cities, ${w} within`;
    }).catch((e) => `error: ${String(e?.message ?? e).slice(0, 80)}`);
    // only a finished country waits a month; one cut off by the deadline is tried again next time
    if (!n.startsWith("error")) { cities[c.id] = nowS(); st.cities = cities; await stateSet("reference_progress", st); }
    ran.push(`cities ${c.id}: ${n}`);
  }
  // our own research (the open data release bundled with this deploy), once the places it's about are loaded: only does
  // work when the release changed or more of its places have arrived
  await step("opendata", async () => (await import("./opendata.js")).sync());
  if (Date.now() < end - 8_000) ran.push(`climate: ${JSON.stringify(await (await import("./seasons.js")).tick(end - 5_000).catch((e) => ({ error: String(e?.message ?? e).slice(0, 80) })))}`);
  // neighbourhoods, famous streets, Michelin stars and awards: the countries whose cities are loaded, least recent first,
  // monthly each; a country the deadline cuts short is tried again next time
  const localAt = (st.local && typeof st.local === "object" ? st.local : {}) as Record<string, number>;
  const withCities = (await queryRows<{ id: string }>(db(), sql`select c.id from places c where c.kind = 'country'
    and exists (select 1 from places x where x.kind = 'city' and x.cc = c.cc) order by c.id`)).map((r) => r.id);
  const localFailed = (st.local_failed && typeof st.local_failed === "object" ? st.local_failed : {}) as Record<string, number>;
  for (const id of withCities.filter((id) => (!localAt[id] || nowS() - localAt[id] > 30 * 86400) && !(localFailed[id] && nowS() - localFailed[id] < 3 * 3600))
    .sort((a, b) => (localAt[a] ?? 0) - (localAt[b] ?? 0)).slice(0, 10)) {
    if (Date.now() > end - 8_000) break;
    const r = await loadLocalFor(id, end).catch((e) => `error: ${String(e?.message ?? e).slice(0, 80)}`);
    if (r && typeof r === "object") { localAt[id] = nowS(); delete localFailed[id]; }
    else if (typeof r === "string") localFailed[id] = nowS();   // a failing source waits 3 hours, like every other step
    st.local = localAt; st.local_failed = localFailed; await stateSet("reference_progress", st);
    ran.push(`local ${id}: ${r === null ? "cut off by the deadline" : JSON.stringify(r)}`);
  }
  // the world's designated places (UNESCO in full, park systems, trails) run in their own long job, longTick() below:
  // their Wikidata queries take longer than this slice has
  // boundaries: a dozen a tick, while there's time
  if (Date.now() < end - 8_000) await step("shapes", () => loadShapes(12));
  if (Date.now() < end - 6_000) ran.push(`links: ${JSON.stringify(await checkLinks(end - 3_000))}`);
  if (Date.now() < end - 4_000) ran.push(`contributors: ${await (await import("./contributors.js")).refresh(10).catch(() => 0)}`);
  return { ran };
}

/**
 * The long refresh (its own Vercel Function, up to 300 s, hourly): a slice of the reference (at most a minute, so the
 * countries the world's places attach to exist), then the world's designated places with all the time left. Their
 * queries (UNESCO in full, every country's parks) need a minute or more each, which the 30-minute scheduler's 20 s slice
 * can never give them.
 */
export async function longTick(budgetMs = 240_000, opts: { retry?: boolean } = {}) {
  const end = Date.now() + budgetMs;
  const rest = await tick(Math.min(60_000, budgetMs / 2));
  // the world's Wikidata calls share the job's deadline, so one slow query can't outlast the function
  deadline = end;
  try {
    const world = await (await import("./world.js")).tick(end - 5_000, opts).catch((e) => ({ ran: [`error: ${String(e?.message ?? e).slice(0, 120)}`] }));
    return { ran: [...rest.ran, ...world.ran.map((l) => `world ${l}`)] };
  } finally { deadline = Infinity; }
}

// ----------------------------------------------------------------------------------------------------- reading
type ClaimRow = { id: number; property: string; value: any; unit: string | null; as_of: string | null; source_id: string; source_ref: string | null;
  revision: string | null; retrieved_at: number; license: string | null; rank: string; qualifiers: any; superseded_at: number | null; status: string };
const rankOf = (r: string) => (r === "preferred" ? 0 : r === "normal" ? 1 : 2);
function best(property: string, cs: ClaimRow[]) {
  const order = ORDER[property] ?? [];
  const pos = (s: string) => { const i = order.indexOf(s); return i < 0 ? order.length + (s === "community" ? 1 : 0) : i; };
  return [...cs].sort((a, b) => rankOf(a.rank) - rankOf(b.rank) || pos(a.source_id) - pos(b.source_id) || String(b.as_of ?? "").localeCompare(String(a.as_of ?? "")));
}

/** Everything a place page shows: the place, its parents and children, every fact with its sources, link-outs. */
export async function page(slugOrId: string) {
  const tail = slugOrId.match(/-(q\d+)$/i)?.[1]?.toUpperCase();   // links keep working when a display name (and so the slug) changes
  const [p] = await queryRows<any>(db(), sql`select * from places where slug = ${slugOrId} or id = ${slugOrId} or id = ${tail ?? ""} order by (slug = ${slugOrId}) desc limit 1`);
  if (!p) return null;
  const chain: any[] = [];
  for (let cur = p.parent_id, i = 0; cur && i < 6; i++) { const [up] = await queryRows<any>(db(), sql`select id, kind, name, slug, parent_id from places where id = ${cur}`); if (!up) break; chain.unshift(up); cur = up.parent_id; }
  const ids = Object.fromEntries((await queryRows<{ scheme: string; value: string }>(db(), sql`select scheme, value from place_ids where place_id = ${p.id}`)).map((r) => [r.scheme, r.value]));
  const lv = await levels();
  const visible = new Set(SOURCES.filter((s) => lv[s.id] !== "link" || s.kind === "open").map((s) => s.id));
  const rows = await queryRows<ClaimRow>(db(), sql`select id, property, value, unit, as_of, source_id, source_ref, revision, retrieved_at, license, rank, qualifiers, superseded_at, status
    from claims where place_id = ${p.id} and status = 'live' order by property, retrieved_at desc`);
  const current = rows.filter((r) => !r.superseded_at && visible.has(r.source_id));
  const facts: Record<string, any> = {};
  for (const prop of [...new Set(current.map((r) => r.property))]) {
    const ranked = best(prop, current.filter((r) => r.property === prop));
    const history = rows.filter((r) => r.property === prop && r.superseded_at).slice(0, 10);
    facts[prop] = { value: ranked[0].value, unit: ranked[0].unit, as_of: ranked[0].as_of, claims: ranked.map(cite), history: history.map(cite) };
  }
  const children = await queryRows<any>(db(), sql`select p.id, p.kind, p.name, p.slug, p.population, p.code, p.lat, p.lng,
      (select value #>> '{}' from claims k where k.place_id = p.id and k.property = 'type' and k.superseded_at is null limit 1) type,
      (select (value #>> '{}')::int from claims k where k.place_id = p.id and k.property = 'notability' and k.superseded_at is null limit 1) notability
    from places p where p.parent_id = ${p.id}
    order by array_position(array['region', 'city', 'neighbourhood', 'street', 'place'], p.kind), p.population desc nulls last, notability desc nulls last, p.name limit 400`);
  const region = chain.find((c) => c.kind === "region");
  const cardPlace: CardPlace = { id: p.id, kind: p.kind, name: p.name, cc: p.cc, code: p.code, lat: p.lat, lng: p.lng, region: region ? (await queryRows<any>(db(), sql`select code from places where id = ${region.id}`))[0]?.code : null, ids: { ...ids, wikidata: ids.wikidata ?? p.id } };
  const links = SOURCES.filter((s) => s.link && s.kind !== "aggregate").map((s) => ({ source: s.id, name: s.name, what: s.card, url: s.link!(cardPlace), verified: s.verified ?? false }))
    .filter((l) => l.url);
  const checked = links.length ? new Map((await queryRows<any>(db(), sql`select url, status, checked_at from link_checks where url = any(${sql.param(links.map((l) => l.url!))})`)).map((r) => [r.url, r])) : new Map();
  const pending = await queryOne<{ n: number }>(db(), sql`select count(*)::int n from claims where place_id = ${p.id} and status = 'pending'`);
  return { place: p, chain, ids, facts, children, pending: pending?.n ?? 0,
    links: links.map((l) => ({ ...l, status: checked.get(l.url)?.status ?? null, checked_at: checked.get(l.url)?.checked_at ?? null })),
    sources: SOURCES.filter((s) => current.some((c) => c.source_id === s.id)).map((s) => ({ id: s.id, name: s.name, url: s.url, license: s.license, attribution: s.attribution })) };
  function cite(r: ClaimRow) {
    const s = byId.get(r.source_id);
    return { value: r.value, unit: r.unit, as_of: r.as_of, source: r.source_id, source_name: s?.name ?? r.source_id, record: r.source_ref, revision: r.revision,
      retrieved_at: r.retrieved_at, license: r.license, rank: r.rank, qualifiers: r.qualifiers, superseded_at: r.superseded_at, url: recordUrl(r) };
  }
}

/** A link to the exact record (and revision, where the source keeps them) a claim came from. */
function recordUrl(r: ClaimRow) {
  if (r.source_id === "wikidata" && r.source_ref && /^Q\d+$/.test(r.source_ref)) return r.revision ? `https://www.wikidata.org/w/index.php?oldid=${r.revision}` : `https://www.wikidata.org/wiki/${r.source_ref}`;
  if (r.source_id === "worldbank" && r.source_ref) return `https://data.worldbank.org/indicator/${r.source_ref}`;
  if (r.source_id === "factbook" && r.source_ref) return `https://github.com/factbook/factbook.json/blob/${r.revision ?? "master"}/${r.source_ref}`;
  if (r.source_id === "nps" && r.source_ref?.startsWith("https://www.nps.gov/")) return r.source_ref;
  if (byId.get(r.source_id)?.kind === "aggregate") return r.source_ref;
  if ((r.source_id === "research" || r.source_id === "community") && r.qualifiers?.url) return r.qualifiers.url;
  return null;
}

/** Hosts that answer automated checks with a sign-in wall or a block: links to them are shown but not probed. */
const NO_PROBE = /(^|\.)(reddit\.com|tripadvisor\.com|google\.com|numbeo\.com|walkscore\.com)$/;
/** Check the reference-card links of the next places in line (each link at most monthly), until the deadline. */
async function checkLinks(deadline: number) {
  const st = await stateGet<any>("reference_links", { after: "" });
  const batch = await queryRows<any>(db(), sql`select id from places where id > ${st.after ?? ""} order by id limit 20`);
  if (!batch.length) { await stateSet("reference_links", { after: "" }); return { wrapped: true }; }
  let checked = 0;
  for (const b of batch) {
    if (Date.now() > deadline) break;
    const pg = await page(b.id);
    for (const l of pg?.links ?? []) {
      if (Date.now() > deadline) break;
      const host = new URL(l.url!).hostname;
      const seen = await queryOne<any>(db(), sql`select checked_at from link_checks where url = ${l.url}`);
      if (seen?.checked_at && nowS() - seen.checked_at < 30 * 86400) continue;
      let status: number | null = null, final: string | null = null;
      if (!NO_PROBE.test(host)) {
        try { const r = await fetch(l.url!, { method: "HEAD", redirect: "follow", signal: AbortSignal.timeout(5000), headers: { "User-Agent": USER_AGENT } }); status = r.status; final = r.url; }
        catch { status = 0; }
      }
      await db().execute(sql`insert into link_checks(url, source_id, status, final_url, checked_at) values (${l.url}, ${l.source}, ${status}, ${final}, ${nowS()})
        on conflict (url) do update set status = excluded.status, final_url = excluded.final_url, checked_at = excluded.checked_at`);
      checked++;
    }
    st.after = b.id;
  }
  await stateSet("reference_links", st);
  return { checked, after: st.after };
}

