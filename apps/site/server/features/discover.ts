/**
 * Discover: the place reference seen from the globe down to the street (docs/specs/world.md).
 *
 *   - the world and continent views: what's there, the leaders (with the fun-fact guardrails), the community;
 *   - the local view on every place page: its outline (an open boundary we may keep), its parks, landmarks and culture,
 *     what's inside a neighbourhood or on a street, the community's favourites there, and every best-of list that covers it;
 *   - the best neighbourhoods of a city and its famous streets, each with why;
 *   - the best-of lists: ranking facts (rank, year and citation), editorial guides as links only, Michelin stars and
 *     awards from open award records;
 *   - comparing two neighbourhoods, and a member's own progress anywhere.
 *
 * Community figures come only from members who chose to share (approved, favourites published) and are shown only when
 * at least MIN_MEMBERS explorers stand behind them.
 */
import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { db, queryOne, queryRows, type Tx } from "../db/client.js";
import { countries as geoCountries, km } from "../geo/taxonomy.js";
import { contains } from "../geo/shape.js";
import { byId } from "./sources.js";
import * as sup from "./superlatives.js";

export const MIN_MEMBERS = 2;
export const CONTINENTS = [
  { slug: "africa", name: "Africa", code: "AF" }, { slug: "asia", name: "Asia", code: "AS" }, { slug: "europe", name: "Europe", code: "EU" },
  { slug: "north-america", name: "North America", code: "NA" }, { slug: "south-america", name: "South America", code: "SA" },
  { slug: "oceania", name: "Oceania", code: "OC" }, { slug: "antarctica", name: "Antarctica", code: "AN" },
];
/** How close counts as "in" or "on" a place that has no outline, by kind (km). */
export const RADIUS: Record<string, number> = { city: 20, neighbourhood: 0.8, street: 0.2, place: 0.15, region: 60, country: 0 };
/** Place types grouped the way a page shows them. */
export const GROUPS: { key: string; label: string; types: string[] }[] = [
  { key: "nature", label: "Parks and nature", types: ["park", "garden", "national park", "nature reserve", "protected area", "trail",
    "biosphere reserve", "geopark", "long-distance trail", "pilgrimage route", "scenic route"] },
  { key: "landmarks", label: "Landmarks", types: ["monument", "castle", "palace", "fortification", "bridge", "tower", "skyscraper", "lighthouse", "fountain", "archaeological site", "historic site", "attraction", "square",
    "World Heritage Site", "Tentative List site"] },
  { key: "culture", label: "Museums and culture", types: ["museum", "theatre", "library", "university", "place of worship", "stadium"] },
  { key: "food", label: "Michelin-starred", types: ["restaurant"] },
  { key: "transit", label: "Getting around", types: ["station", "airport"] },
];
const groupOf = (type?: string | null) => GROUPS.find((g) => g.types.includes(String(type ?? "")))?.key ?? "other";
const LEADER_PROPS = ["population", "area_km2", "world_heritage_sites", "national_parks", "tourist_arrivals", "life_expectancy", "hdi", "coastline_km"];

// --------------------------------------------------------------------------------------------- best-of lists
type ListEntry = { id: string; publisher: string; title: string; topic: string; covers: "world" | Record<string, string>; url: string; what: string; edition?: string };
let listsMemo: ListEntry[] | null = null;
/** The editorial lists and guides we point to (server/data/lists.json): links only. */
const lists = () => (listsMemo ??= (JSON.parse(readFileSync(new URL("../data/lists.json", import.meta.url), "utf8")) as { lists: ListEntry[] }).lists);
/** What topics a worldwide list is worth showing on, by kind of place. */
const TOPICS: Record<string, string[]> = { country: ["heritage", "destinations", "wonders"], region: ["destinations", "wonders"],
  city: ["restaurants", "neighbourhoods", "destinations", "wonders"], neighbourhood: ["neighbourhoods", "restaurants"], street: ["wonders"], place: ["wonders"] };
/** Every list that covers a place: a guide for it (or a city or country it is in), then worldwide lists on its topics. */
export function listsFor(kind: string, ids: string[]) {
  const own = lists().filter((l) => l.covers !== "world" && ids.some((id) => (l.covers as Record<string, string>)[id]))
    .map((l) => { const id = ids.find((x) => (l.covers as Record<string, string>)[x])!; return { ...pick(l), url: (l.covers as Record<string, string>)[id], scope: "guide" as const }; });
  const world = lists().filter((l) => l.covers === "world" && (TOPICS[kind] ?? []).includes(l.topic)).map((l) => ({ ...pick(l), scope: "worldwide" as const }));
  return [...own, ...world];
}
const pick = (l: ListEntry) => ({ id: l.id, publisher: l.publisher, title: l.title, topic: l.topic, url: l.url, what: l.what, edition: l.edition ?? null });

/** The best-of lists page: the rankings we cite (rank and year only), the guides we link to, Michelin stars and awards
 * from open records. */
export async function bestOfLists() {
  const ranks = await queryRows<any>(db(), sql`select c.property, c.source_id, c.as_of, c.source_ref, c.value, p.name, p.slug, p.kind, p.cc from claims c join places p on p.id = c.place_id
    where c.property like 'rank.%' and c.superseded_at is null and c.status = 'live' order by c.source_id, (c.value->>'rank')::int`);
  const rankings = new Map<string, any>();
  for (const r of ranks) {
    const k = `${r.source_id}|${r.as_of}`, s = byId.get(r.source_id);
    const g = rankings.get(k) ?? rankings.set(k, { source: r.source_id, name: s?.name ?? r.source_id, url: s?.url ?? null, edition: r.as_of, citation: r.source_ref,
      of: r.value?.of ?? null, entries: [] }).get(k);
    g.entries.push({ rank: r.value?.rank, name: r.name, slug: r.slug, kind: r.kind, cc: r.cc });
  }
  const michelin = await queryRows<any>(db(), sql`select p.name, p.slug, c.value, c.as_of, city.name city, city.slug city_slug, p.cc from claims c join places p on p.id = c.place_id
    left join places city on city.id = p.parent_id where c.property = 'michelin_stars' and c.superseded_at is null and c.status = 'live'
    order by (c.value->>'stars')::int desc nulls last, p.name limit 300`);
  const awards = await queryRows<any>(db(), sql`select a->>'name' award, a->>'wikidata' wikidata, count(distinct c.place_id)::int places,
      json_agg(json_build_object('name', p.name, 'slug', p.slug, 'year', a->>'year') order by a->>'year' desc nulls last) items
    from claims c cross join lateral jsonb_array_elements(c.value) a join places p on p.id = c.place_id
    where c.property = 'awards' and c.superseded_at is null and c.status = 'live' and jsonb_typeof(c.value) = 'array'
    group by 1, 2 order by places desc, award limit 60`);
  return { rankings: [...rankings.values()], guides: lists().map((l) => ({ ...pick(l), covers: l.covers === "world" ? "world" : Object.keys(l.covers) })),
    michelin: michelin.map((m) => ({ name: m.name, slug: m.slug, stars: m.value?.stars ?? null, year: m.value?.year ?? m.as_of, city: m.city, city_slug: m.city_slug, cc: m.cc })),
    awards: awards.map((a) => ({ ...a, items: (a.items as any[]).slice(0, 12) })) };
}

// ---------------------------------------------------------------------------------------------- the community
type Vote = { id: string; name: string; category: string | null; lat: number; lng: number; members: number; user_ids: string[] };
/** Approved members' published favourites in a box (aggregated per place; who saved what is never returned). */
export async function votesIn(box: { s: number; n: number; w: number; e: number } | null, cc?: string | null) {
  const rows = await queryRows<any>(db(), sql`select cv.venue_id id, max(cv.name) name, max(cv.category) category, avg(cv.lat) lat, avg(cv.lng) lng,
      count(distinct cv.user_id)::int members, array_agg(distinct cv.user_id) user_ids
    from community_votes cv join "user" u on u.id = cv.user_id
    where u.role in ('admin', 'member') and coalesce(u.banned, false) = false and cv.lat is not null
      ${cc ? sql`and cv.cc = ${cc}` : sql``}
      ${box ? sql`and cv.lat between ${box.s} and ${box.n} and cv.lng between ${box.w} and ${box.e}` : sql``}
    group by cv.venue_id`);
  return rows as Vote[];
}
export const boxAround = (lat: number, lng: number, r: number) => {
  const dLng = r / (111 * Math.max(0.1, Math.cos((lat * Math.PI) / 180)));
  return { s: lat - r / 111, n: lat + r / 111, w: lng - dLng, e: lng + dLng };
};
/** Is a point in a place: inside its outline, or within its kind's radius of its centre. */
const inPlace = (p: { lat: number | null; lng: number | null; kind: string }, shape: any, lat: number, lng: number) =>
  shape ? contains(shape, lng, lat) : p.lat != null && p.lng != null && km(p.lat, p.lng, lat, lng) <= (RADIUS[p.kind] ?? 0.2);

/** The community's favourites in a place, only when enough explorers stand behind them. */
function communityOf(votes: Vote[]) {
  const people = new Set(votes.flatMap((v) => v.user_ids));
  if (people.size < MIN_MEMBERS) return null;
  const places = votes.filter((v) => v.members >= MIN_MEMBERS).sort((a, b) => b.members - a.members || a.name.localeCompare(b.name)).slice(0, 10)
    .map((v) => ({ id: v.id, name: v.name, category: v.category, lat: v.lat, lng: v.lng, members: v.members }));
  return { explorers: people.size, places, min_members: MIN_MEMBERS };
}

// ------------------------------------------------------------------------------------------------ outlines
async function shapeOf(placeId: string) {
  const r = await queryOne<any>(db(), sql`select geometry, license, source_id, source_ref, retrieved_at, note from place_shapes where place_id = ${placeId} and geometry is not null`);
  if (!r) return null;
  const s = byId.get(r.source_id);
  return { geometry: r.geometry, license: r.license, source: r.source_id, source_name: s?.name ?? r.source_id, attribution: s?.attribution ?? null, licence_url: s?.url ?? null,
    record: r.source_id === "whosonfirst" && r.source_ref ? `https://spelunker.whosonfirst.org/id/${r.source_ref}/` : null, retrieved_at: r.retrieved_at, note: r.note };
}
async function shapesOf(ids: string[]) {
  if (!ids.length) return new Map<string, any>();
  return new Map((await queryRows<any>(db(), sql`select place_id, geometry from place_shapes where geometry is not null and place_id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`))
    .map((r) => [r.place_id, r.geometry]));
}

// -------------------------------------------------------------------------- neighbourhoods and famous streets
type Local = { id: string; name: string; slug: string; kind: string; lat: number | null; lng: number | null; type: string | null; notability: number | null;
  population: number | null; heritage: string | null; length_m: number | null; named_after: any; inception: string | null; area_km2: number | null };
async function localsOf(parentId: string, kinds: string[]) {
  return queryRows<Local>(db(), sql`select p.id, p.name, p.slug, p.kind, p.lat, p.lng, p.population,
      max(c.value #>> '{}') filter (where c.property = 'type') type, max((c.value #>> '{}')::float8) filter (where c.property = 'notability') notability,
      max(c.value #>> '{}') filter (where c.property = 'heritage') heritage, max((c.value #>> '{}')::float8) filter (where c.property = 'length_m') length_m,
      max(c.value::text) filter (where c.property = 'named_after') named_after, max(c.value #>> '{}') filter (where c.property = 'inception') inception,
      max((c.value #>> '{}')::float8) filter (where c.property = 'area_km2') area_km2
    from places p left join claims c on c.place_id = p.id and c.superseded_at is null and c.status = 'live'
      and c.property in ('type', 'notability', 'heritage', 'length_m', 'named_after', 'inception', 'area_km2')
    where p.parent_id = ${parentId} and p.kind in (${sql.join(kinds.map((k) => sql`${k}`), sql`, `)})
    group by p.id`).then((rows) => rows.map((r) => ({ ...r, named_after: r.named_after ? JSON.parse(r.named_after as any) : null })));
}
/** Ranking facts (rank, year, publisher) per place, for the "named by lists" reason. */
async function ranksOf(ids: string[]) {
  if (!ids.length) return new Map<string, { rank: number; edition: string | null; source: string; name: string }[]>();
  const rows = await queryRows<any>(db(), sql`select place_id, source_id, as_of, value from claims where property like 'rank.%' and superseded_at is null and status = 'live'
    and place_id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`);
  const m = new Map<string, any[]>();
  for (const r of rows) (m.get(r.place_id) ?? m.set(r.place_id, []).get(r.place_id)!).push({ rank: r.value?.rank, edition: r.as_of, source: r.source_id, name: byId.get(r.source_id)?.name ?? r.source_id });
  return m;
}
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The best neighbourhoods of a city, named by ranking publishers, by the community and by how much is written about
 * them, each with why. */
async function bestNeighbourhoods(city: { id: string; lat: number | null; lng: number | null; cc: string | null }, limit = 12) {
  const hoods = await localsOf(city.id, ["neighbourhood"]);
  if (!hoods.length) return [];
  const [shapes, ranks] = await Promise.all([shapesOf(hoods.map((h) => h.id)), ranksOf(hoods.map((h) => h.id))]);
  const votes = city.lat != null && city.lng != null ? await votesIn(boxAround(city.lat, city.lng, RADIUS.city + 5), city.cc) : [];
  return hoods.map((h) => {
    const inside = votes.filter((v) => inPlace(h, shapes.get(h.id), v.lat, v.lng));
    const members = new Set(inside.flatMap((v) => v.user_ids)).size;
    const rk = ranks.get(h.id) ?? [];
    const why: string[] = [];
    for (const r of rk) why.push(`#${r.rank} in ${r.name}${r.edition ? ` ${r.edition}` : ""}`);
    if (members >= MIN_MEMBERS) why.push(`Favourite places of ${members} explorers`);
    if (h.notability) why.push(`Written about in ${plural(h.notability, "Wikipedia")}`);
    if (h.heritage) why.push(h.heritage);
    const score = rk.reduce((a, r) => a + Math.max(2, 12 - r.rank / 3), 0) + (members >= MIN_MEMBERS ? 3 * members : 0) + 2 * Math.log2(1 + (h.notability ?? 0));
    return { id: h.id, name: h.name, slug: h.slug, type: h.type, lat: h.lat, lng: h.lng, population: h.population, area_km2: h.area_km2, outline: shapes.has(h.id), score: Math.round(score * 10) / 10, why };
  }).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)).slice(0, limit).map((h, i) => ({ ...h, rank: i + 1 }));
}

const lengthText = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(m >= 10_000 ? 0 : 1)} km long` : `${Math.round(m)} m long`);
function streetWhy(s: Local) {
  const why: string[] = [];
  if (s.notability) why.push(`Written about in ${plural(s.notability, "Wikipedia")}`);
  if (s.heritage) why.push(s.heritage);
  if (s.length_m) why.push(lengthText(s.length_m));
  if (s.named_after?.name) why.push(`Named after ${s.named_after.name}`);
  if (s.inception) why.push(`Since ${s.inception.slice(0, 4)}`);
  return why;
}
/** A city's famous streets, promenades and squares, most written-about first. */
async function famousStreets(cityId: string, limit = 12) {
  const rows = await localsOf(cityId, ["street"]);
  return rows.map((s) => ({ id: s.id, name: s.name, slug: s.slug, type: s.type, lat: s.lat, lng: s.lng, length_m: s.length_m,
    score: (s.notability ?? 0) + (s.heritage ? 5 : 0), why: streetWhy(s) }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)).slice(0, limit).map((s, i) => ({ ...s, rank: i + 1 }));
}

/** Famous streets, promenades and squares of the world, as a collection (most written-about first). */
export async function streetsCollection(cc?: string | null, limit = 500) {
  const rows = await queryRows<any>(db(), sql`select p.id, p.name, p.slug, p.cc, p.lat, p.lng, city.name city, city.slug city_slug,
      max(c.value #>> '{}') filter (where c.property = 'type') type, max((c.value #>> '{}')::float8) filter (where c.property = 'notability') notability,
      max((c.value #>> '{}')::float8) filter (where c.property = 'length_m') length_m, max(c.value #>> '{}') filter (where c.property = 'heritage') heritage
    from places p left join places city on city.id = p.parent_id
      left join claims c on c.place_id = p.id and c.superseded_at is null and c.status = 'live' and c.property in ('type', 'notability', 'length_m', 'heritage')
    where p.kind = 'street' ${cc ? sql`and p.cc = ${cc}` : sql``}
    group by p.id, city.name, city.slug order by max((c.value #>> '{}')::float8) filter (where c.property = 'notability') desc nulls last, p.name limit ${limit}`);
  return rows.map((r, i) => ({ ...r, rank: i + 1 }));
}

// -------------------------------------------------------------------------------------------- the local view
type PagePlace = { id: string; kind: string; name: string; cc: string | null; lat: number | null; lng: number | null; parent_id: string | null };
/** Everything a place page adds from Discover: outline, groups of what's there, what's inside, the community, lists. */
export async function localView(p: PagePlace, chain: { id: string; kind: string }[], children: { id: string; kind: string; type?: string | null; name: string; slug: string; lat?: number | null; lng?: number | null }[]) {
  const shape = await shapeOf(p.id);
  const groups = GROUPS.map((g) => ({ key: g.key, label: g.label, places: children.filter((c) => c.kind === "place" && groupOf(c.type) === g.key)
    .map((c) => ({ id: c.id, name: c.name, slug: c.slug, type: c.type ?? null })) })).filter((g) => g.places.length);
  const out: Record<string, unknown> = { shape, groups, lists: listsFor(p.kind, [p.id, ...chain.map((c) => c.id)]) };
  if (p.kind === "city") {
    out.neighbourhoods = await bestNeighbourhoods(p);
    out.streets = await famousStreets(p.id);
    out.michelin = (await queryRows<any>(db(), sql`select p.id, p.name, p.slug, c.value from places p join claims c on c.place_id = p.id and c.property = 'michelin_stars'
      and c.superseded_at is null and c.status = 'live' where p.parent_id = ${p.id} order by (c.value->>'stars')::int desc nulls last, p.name`))
      .map((r) => ({ id: r.id, name: r.name, slug: r.slug, stars: r.value?.stars ?? null, year: r.value?.year ?? null }));
  }
  // what's in a neighbourhood or on a street: the city's other places inside its outline or within its radius
  if ((p.kind === "neighbourhood" || p.kind === "street") && p.parent_id) {
    const around = await queryRows<any>(db(), sql`select p.id, p.name, p.slug, p.kind, p.lat, p.lng,
        (select value #>> '{}' from claims k where k.place_id = p.id and k.property = 'type' and k.superseded_at is null limit 1) type
      from places p where p.parent_id = ${p.parent_id} and p.id <> ${p.id} and p.lat is not null and p.kind in ('place', 'street', 'neighbourhood')`);
    const inside = around.filter((x) => (x.kind !== "neighbourhood" || p.kind === "street") && inPlace(p, shape?.geometry, x.lat, x.lng));
    out.inside = { how: shape ? "outline" : `within ${Math.round((RADIUS[p.kind] ?? 0.2) * 1000)} m`, places: inside.map((x) => ({ id: x.id, name: x.name, slug: x.slug, kind: x.kind, type: x.type, group: groupOf(x.type), lat: x.lat, lng: x.lng })) };
    out.compare = (await localsOf(p.parent_id, [p.kind])).filter((x) => x.id !== p.id).sort((a, b) => (b.notability ?? 0) - (a.notability ?? 0)).slice(0, 10).map((x) => ({ name: x.name, slug: x.slug }));
  }
  // the community's favourites here
  const r = p.kind === "country" ? null : RADIUS[p.kind] ?? null;
  const votes = p.kind === "country" ? (p.cc ? await votesIn(null, p.cc) : [])
    : r && p.lat != null && p.lng != null ? (await votesIn(shape ? bbox(shape.geometry) : boxAround(p.lat, p.lng, r), p.kind === "city" ? p.cc : null))
      .filter((v) => inPlace(p, shape?.geometry, v.lat, v.lng)) : [];
  out.community = communityOf(votes);
  return out;
}
function bbox(g: any) {
  const pts: number[][] = (g.type === "Polygon" ? [g.coordinates] : g.coordinates).flat(2);
  return { s: Math.min(...pts.map((x) => x[1])), n: Math.max(...pts.map((x) => x[1])), w: Math.min(...pts.map((x) => x[0])), e: Math.max(...pts.map((x) => x[0])) };
}

// ------------------------------------------------------------------------------------------- compare two
const FACTS = ["type", "population", "area_km2", "notability", "inception", "heritage", "length_m"];
/** Two neighbourhoods (or streets) side by side: facts, what's there by group, the community and the lists naming them. */
export async function compare(a: string, b: string) {
  const one = async (slug: string) => {
    const tail = slug.match(/-(q\d+)$/i)?.[1]?.toUpperCase();
    const p = await queryOne<any>(db(), sql`select * from places where slug = ${slug} or id = ${slug} or id = ${tail ?? ""} limit 1`);
    if (!p || !["neighbourhood", "street", "city"].includes(p.kind)) return null;
    const facts = Object.fromEntries((await queryRows<any>(db(), sql`select distinct on (property) property, value, unit, as_of, source_id from claims
      where place_id = ${p.id} and superseded_at is null and status = 'live' and property in (${sql.join(FACTS.map((f) => sql`${f}`), sql`, `)})
      order by property, rank, retrieved_at desc`)).map((r) => [r.property, { value: r.value, unit: r.unit, as_of: r.as_of, source: byId.get(r.source_id)?.name ?? r.source_id }]));
    const chain = p.parent_id ? [{ id: p.parent_id, kind: "city" }] : [];
    const kids = p.kind === "city" ? await queryRows<any>(db(), sql`select id, kind, name, slug, lat, lng, (select value #>> '{}' from claims k where k.place_id = p.id and k.property = 'type' and k.superseded_at is null limit 1) type
      from places p where parent_id = ${p.id}`) : [];
    const local: any = await localView(p, chain, kids);
    const inside: any[] = p.kind === "city" ? kids.filter((k: any) => k.kind === "place").map((k: any) => ({ ...k, group: groupOf(k.type) })) : local.inside?.places ?? [];
    const counts = Object.fromEntries([...GROUPS.map((g) => [g.key, inside.filter((x) => x.group === g.key).length]), ["streets", inside.filter((x) => x.kind === "street").length]]);
    const parent = p.parent_id ? await queryOne<any>(db(), sql`select name, slug from places where id = ${p.parent_id}`) : null;
    const ranks = (await ranksOf([p.id])).get(p.id) ?? [];
    return { place: { id: p.id, name: p.name, slug: p.slug, kind: p.kind, lat: p.lat, lng: p.lng, cc: p.cc }, parent, facts, counts, outline: Boolean(local.shape),
      inside_how: local.inside?.how ?? null, highlights: inside.slice(0, 10).map((x: any) => ({ name: x.name, slug: x.slug, group: x.group })),
      community: local.community ? { explorers: local.community.explorers, places: local.community.places.length } : null,
      lists: (local.lists as any[]).map((l) => ({ title: l.title, url: l.url, scope: l.scope })), ranks };
  };
  const [x, y] = await Promise.all([one(a), one(b)]);
  return { a: x, b: y, groups: [...GROUPS.map((g) => ({ key: g.key, label: g.label })), { key: "streets", label: "Famous streets and squares" }], min_members: MIN_MEMBERS };
}

// --------------------------------------------------------------------------------- the world and continents
const ccsOf = (code: string) => Object.entries(geoCountries()).filter(([, m]: any) => m.continentcode === code).map(([cc]) => cc);
async function explorersIn(ccs: string[]) {
  if (!ccs.length) return 0;
  const r = await queryOne<{ n: number }>(db(), sql`select count(distinct uc.user_id)::int n from user_countries uc join "user" u on u.id = uc.user_id
    where u.is_public = true and u.role in ('admin', 'member') and coalesce(u.banned, false) = false and uc.cc in (${sql.join(ccs.map((c) => sql`${c}`), sql`, `)})`);
  return r?.n ?? 0;
}
/** The world: every continent, the leaders by property (guardrails as fun facts), the community, every list. */
export async function globalView() {
  const counts = await queryOne<any>(db(), sql`select count(*) filter (where kind = 'country')::int countries, count(*) filter (where kind = 'region')::int regions,
    count(*) filter (where kind = 'city')::int cities, count(*) filter (where kind = 'neighbourhood')::int neighbourhoods, count(*) filter (where kind = 'street')::int streets,
    count(*) filter (where kind = 'place')::int places from places`);
  const byCont = await queryRows<any>(db(), sql`select coalesce(k.value->>0, k.value #>> '{}') continent, count(*)::int countries, sum(p.population)::float8 population
    from places p join claims k on k.place_id = p.id and k.property = 'continent' and k.superseded_at is null and k.status = 'live'
    where p.kind = 'country' group by 1`);
  const continents = [];
  for (const c of CONTINENTS) {
    const row = byCont.find((r) => r.continent === c.name);
    continents.push({ ...c, countries: row?.countries ?? 0, population: row?.population ?? null, explorers: await explorersIn(ccsOf(c.code)) });
  }
  const leaders = (await Promise.all(LEADER_PROPS.map((prop) => sup.leaders(prop, "country")))).filter(Boolean);
  return { counts, continents, leaders, lists: lists().filter((l) => l.covers === "world").map(pick),
    streets: (await streetsCollection(null, 8)).map((s) => ({ name: s.name, slug: s.slug, city: s.city })) };
}

/** One continent: its countries, leaders among them, its biggest cities, and its explorers. */
export async function continentView(slug: string) {
  const c = CONTINENTS.find((x) => x.slug === slug);
  if (!c) return null;
  const countries = await queryRows<any>(db(), sql`select p.id, p.name, p.slug, p.cc, p.population from places p
    where p.kind = 'country' and exists (select 1 from claims k where k.place_id = p.id and k.property = 'continent' and k.superseded_at is null and k.status = 'live'
      and k.value @> ${JSON.stringify([c.name])}::jsonb) order by p.name`);
  const ccs = countries.map((x) => x.cc).filter(Boolean);
  const cities = ccs.length ? await queryRows<any>(db(), sql`select p.name, p.slug, p.cc, p.population from places p where p.kind = 'city'
    and p.cc in (${sql.join(ccs.map((x) => sql`${x}`), sql`, `)}) order by p.population desc nulls last limit 12`) : [];
  const leaders = (await Promise.all(LEADER_PROPS.map((prop) => sup.leaders(prop, "country", { continent: c.name })))).filter(Boolean);
  const votes = ccs.length ? (await Promise.all(ccs.map((cc) => votesIn(null, cc)))).flat() : [];
  return { continent: c, countries, cities, leaders, explorers: await explorersIn(ccs.length ? ccs : ccsOf(c.code)), community: communityOf(votes),
    lists: lists().filter((l) => l.covers === "world").map(pick) };
}

/** Find places by name (cities by default), for choosing a city. */
export async function search(q: string, kinds = ["city"], limit = 10) {
  const term = q.trim();
  if (term.length < 2) return [];
  return queryRows<any>(db(), sql`select p.id, p.name, p.slug, p.kind, p.cc, p.lat, p.lng, p.population from places p
    where p.kind in (${sql.join(kinds.map((k) => sql`${k}`), sql`, `)}) and p.name ilike ${`%${term.replace(/[%_\\]/g, "")}%`}
    order by (p.name ilike ${`${term.replace(/[%_\\]/g, "")}%`}) desc, p.population desc nulls last, p.name limit ${limit}`);
}

// ------------------------------------------------------------------------------------------ your progress
/** The member's own checkins near anything, from their venues (read under their row security). */
export async function myVenues(tx: Tx) {
  return queryRows<{ id: string; lat: number; lng: number; cc: string | null; n: number; first: number; last: number }>(tx, sql`select v.id, v.lat, v.lng, v.cc,
      count(k.id)::int n, min(k.created_at) first, max(k.created_at) last
    from venues v join checkins k on k.venue_id = v.id where v.lat is not null group by v.id, v.lat, v.lng, v.cc`);
}
/** A 0.1° grid over points, so "anything within r km" looks at a few cells. */
export function gridOf<T extends { lat: number; lng: number }>(xs: T[]) {
  const cells = new Map<string, T[]>();
  for (const x of xs) { const k = `${Math.floor(x.lat * 10)},${Math.floor(x.lng * 10)}`; (cells.get(k) ?? cells.set(k, []).get(k)!).push(x); }
  return (lat: number, lng: number, r: number) => {
    const dy = Math.ceil((r / 111) * 10), dx = Math.ceil((r / (111 * Math.max(0.1, Math.cos((lat * Math.PI) / 180)))) * 10);
    const y0 = Math.floor(lat * 10), x0 = Math.floor(lng * 10), out: T[] = [];
    if (dy * dx > 4000) return xs.filter((p) => km(lat, lng, p.lat, p.lng) <= r);   // a wide radius: just scan
    for (let y = y0 - dy; y <= y0 + dy; y++) for (let x = x0 - dx; x <= x0 + dx; x++) for (const p of cells.get(`${y},${x}`) ?? []) if (km(lat, lng, p.lat, p.lng) <= r) out.push(p);
    return out;
  };
}
/** Your progress in a place: whether you've been, how often, and how much of what's in it you've seen. */
export async function progress(tx: Tx, slugOrId: string) {
  const tail = slugOrId.match(/-(q\d+)$/i)?.[1]?.toUpperCase();
  const p = await queryOne<any>(tx, sql`select id, kind, name, cc, lat, lng from places where slug = ${slugOrId} or id = ${slugOrId} or id = ${tail ?? ""} limit 1`);
  if (!p) return null;
  const venues = await myVenues(tx);
  const near = gridOf(venues);
  const shape = (await shapeOf(p.id))?.geometry ?? null;
  const children = await queryRows<any>(tx, sql`select id, kind, lat, lng from places where parent_id = ${p.id} and lat is not null`);
  const childShapes = await shapesOf(children.filter((c) => c.kind === "neighbourhood").map((c) => c.id));
  const mine = p.kind === "country" ? venues.filter((v) => v.cc === p.cc)
    : p.kind === "region" ? [...new Map([p, ...children].filter((x) => x.lat != null).flatMap((x) => near(x.lat, x.lng, x.kind === "city" ? RADIUS.city : RADIUS.region)).map((v) => [v.id, v])).values()]
      .filter((v) => !p.cc || v.cc === p.cc)
    : p.lat == null ? [] : shape ? near(p.lat, p.lng, 50).filter((v) => contains(shape, v.lng, v.lat)) : near(p.lat, p.lng, RADIUS[p.kind] ?? 0.2);
  const visitedIds: string[] = [];
  const kinds: Record<string, { visited: number; total: number }> = {};
  for (const c of children) {
    const k = (kinds[c.kind] ??= { visited: 0, total: 0 });
    k.total++;
    const sh = childShapes.get(c.id);
    const hit = sh ? near(c.lat, c.lng, 50).some((v) => contains(sh, v.lng, v.lat)) : near(c.lat, c.lng, RADIUS[c.kind] ?? 0.2).length > 0;
    if (hit) { k.visited++; visitedIds.push(c.id); }
  }
  return { place: { id: p.id, kind: p.kind, name: p.name }, visited: mine.length > 0, checkins: mine.reduce((a, v) => a + v.n, 0), places: mine.length,
    first: mine.length ? Math.min(...mine.map((v) => v.first)) : null, last: mine.length ? Math.max(...mine.map((v) => v.last)) : null,
    children: kinds, visited_ids: visitedIds };
}

/** Which famous streets the member has walked (a checkin within RADIUS.street). */
export async function streetsVisited(tx: Tx) {
  const near = gridOf(await myVenues(tx));
  const streets = await queryRows<any>(tx, sql`select id, lat, lng from places where kind = 'street' and lat is not null`);
  return streets.filter((s) => near(s.lat, s.lng, RADIUS.street).length > 0).map((s) => s.id as string);
}
