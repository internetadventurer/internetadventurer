/**
 * The world's designated places (docs/specs/world.md, "Wonders and collections"):
 *   - UNESCO in full: World Heritage by category (cultural, natural or mixed, read from each site's selection criteria),
 *     the sites in danger, the Tentative List, Biosphere Reserves and Global Geoparks. Ids and facts come from Wikidata;
 *     UNESCO's own pages are linked (whc.unesco.org for each site), never copied.
 *   - The world's park systems: national parks (Q46169 and every subclass of it, which is how Wikidata models a
 *     country's own system) and the equivalent systems named in the park_class mapping, by country. Protected Planet is
 *     linked through each park's WDPA id, never copied.
 *   - Long-distance trails, pilgrimage routes and scenic routes (Wikidata), with the OpenStreetMap route relation's id
 *     and its distance tag only: route geometry is ODbL (share-alike) and is never stored, so pages link to it.
 *
 * Each loader is a step of the place-reference refresh (reference.ts calls tick): every request goes through its
 * deadline-bounded fetch, every step catches and reports its own error and waits 3 hours before trying again, writes
 * are in bulk (assertMany, putIdsMany, one statement per 500 rows), and the per-country park batches resume where the
 * last tick stopped. Every designated place gets a page (places, with sourced claims) and a row in the designations
 * index that landing pages, fun-fact counts and members' progress read.
 *
 * Wikidata classes and designation items are found by their English label (the designation, park_class and trail_class
 * mappings), so an item that is merged or renumbered is found again; labels that find nothing are reported by the step.
 */
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { db, queryOne, queryRows, type Tx } from "../db/client.js";
import { env, OVERPASS } from "../env.js";
import { countryName, km } from "../geo/taxonomy.js";
import { gridOf, myVenues } from "./discover.js";
import * as mapping from "./mapping.js";
import { assertMany, fetchJson, putIdsMany, slugify, sparql, type Claim } from "./reference.js";
import { stateGet, stateSet } from "./settings.js";
import * as sup from "./superlatives.js";
import { wktPoint } from "../geo/wkt.js";

const nowS = () => Math.floor(Date.now() / 1000);
const qid = (uri?: string) => uri?.split("/").pop() ?? "";
const num = (v?: string) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const point = (wkt?: string) => wktPoint(wkt);
const yearOf = (d?: string) => { const m = d?.match(/^[+-]?0*(\d{3,4})-/); return m ? Number(m[1]) : null; };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const inList = (xs: string[]) => sql.join(xs.map((x) => sql`${x}`), sql`, `);
const LABELS = `SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul,es,fr,de,it,pt". }`;
const ENWIKI = `OPTIONAL { ?wp schema:about ?x; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?enwiki }`;

const NATIONAL_PARK = "Q46169";
type Kind = "unesco" | "tentative" | "biosphere" | "geopark" | "park" | "trail";
/** How close a check-in must be to count as a visit, when a place has no area (km). */
const RADIUS: Record<Kind, number> = { unesco: 2, tentative: 2, biosphere: 10, geopark: 10, park: 5, trail: 2 };
/** A place's area (km²) as a match radius: the radius of a circle that size, a little generous, within 1 to 80 km. */
const radiusOf = (km2: number | null, kind: Kind) => km2 && km2 > 0 ? Math.min(80, Math.max(1, 1.1 * Math.sqrt(km2 / Math.PI))) : RADIUS[kind];

/** UNESCO's categories, each a landing page; the links go to UNESCO's own lists. */
export const HERITAGE = [
  { key: "cultural", title: "Cultural World Heritage", kind: "unesco", url: "https://whc.unesco.org/en/list/?type=cultural",
    blurb: "Sites inscribed for their cultural value (selection criteria i to vi): old towns, temples, palaces, landscapes shaped by people." },
  { key: "natural", title: "Natural World Heritage", kind: "unesco", url: "https://whc.unesco.org/en/list/?type=natural",
    blurb: "Sites inscribed for their natural value (criteria vii to x): mountains, reefs, forests, deserts and the life in them." },
  { key: "mixed", title: "Mixed World Heritage", kind: "unesco", url: "https://whc.unesco.org/en/list/?type=mixed",
    blurb: "Sites inscribed for both their cultural and their natural value." },
  { key: "danger", title: "World Heritage in Danger", kind: "unesco", url: "https://whc.unesco.org/en/danger/",
    blurb: "World Heritage sites UNESCO lists as in danger: threatened by conflict, development, disaster or neglect." },
  { key: "tentative", title: "The Tentative List", kind: "tentative", url: "https://whc.unesco.org/en/tentativelists/",
    blurb: "Places countries have put forward for World Heritage: the inscriptions of the years ahead." },
  { key: "biosphere", title: "Biosphere Reserves", kind: "biosphere", url: "https://www.unesco.org/en/mab/wnbr",
    blurb: "UNESCO's Man and the Biosphere reserves: places where people and nature are managed together." },
  { key: "geopark", title: "UNESCO Global Geoparks", kind: "geopark", url: "https://www.unesco.org/en/iggp/geoparks",
    blurb: "Landscapes of international geological significance, from volcanoes to fossil coasts." },
] as const;
type HeritageKey = (typeof HERITAGE)[number]["key"];
const heritageWhere = (key: HeritageKey) => key === "danger" ? sql`d.kind = 'unesco' and d.danger`
  : key === "cultural" || key === "natural" || key === "mixed" ? sql`d.kind = 'unesco' and d.category = ${key}` : sql`d.kind = ${key}`;

/** The kinds of route we list, each a landing page. */
export const TRAIL_TYPES = [
  { key: "long-distance trail", slug: "long-distance", title: "Long-distance trails", blurb: "National trails and the great walks: days or months on foot." },
  { key: "pilgrimage route", slug: "pilgrimage", title: "Pilgrimage routes", blurb: "The old ways to holy places, many still walked." },
  { key: "scenic route", slug: "scenic", title: "Scenic routes and byways", blurb: "Roads chosen for the view: scenic byways and tourist routes." },
] as const;

// ---------------------------------------------------------------------------------------------------- classes
type Classes = { designation: Record<string, string[]>; national: { q: string; label: string | null; iso: string | null }[];
  equivalent: { q: string; label: string; name: string }[]; trail: { q: string; label: string; type: string }[]; unresolved: string[] };

/** Find every class and designation item by its English label (best: a class, then the most Wikipedias), and every
 * subclass of national park. */
async function resolveClasses(): Promise<Classes> {
  const maps = ((await mapping.list()) as { domain: string; raw: string; canonical: unknown }[])
    .filter((m) => ["designation", "park_class", "trail_class"].includes(m.domain) && typeof m.canonical === "string");
  const labels = [...new Set(maps.map((m) => m.raw.replace(/["\\]/g, "")))];
  const rows = labels.length ? await sparql(`#ia:world:classes
SELECT ?label ?c ?sl ?isClass WHERE { VALUES ?label { ${labels.map((l) => `"${l}"@en`).join(" ")} } ?c rdfs:label ?label .
  OPTIONAL { ?c wikibase:sitelinks ?sl } BIND(EXISTS { ?c wdt:P279 [] } AS ?isClass) }`) : [];
  const best = new Map<string, string>();
  for (const r of rows.sort((a, b) => Number(b.isClass === "true") - Number(a.isClass === "true") || (num(b.sl) ?? 0) - (num(a.sl) ?? 0)))
    if (!best.has(r.label) && /^Q\d+$/.test(qid(r.c))) best.set(r.label, qid(r.c));
  const out: Classes = { designation: {}, national: [], equivalent: [], trail: [], unresolved: labels.filter((l) => !best.has(l)) };
  for (const m of maps) {
    const q = best.get(m.raw.replace(/["\\]/g, "")), c = m.canonical as string;
    if (!q) continue;
    if (m.domain === "designation") out.designation[c] = [...new Set([...(out.designation[c] ?? []), q])];
    else if (m.domain === "park_class") { if (!out.equivalent.some((e) => e.q === q)) out.equivalent.push({ q, label: m.raw, name: c }); }
    else if (!out.trail.some((t) => t.q === q)) out.trail.push({ q, label: m.raw, type: c });
  }
  const sub = await sparql(`#ia:world:np_classes
SELECT ?cls ?clsLabel ?iso WHERE { ?cls wdt:P279+ wd:${NATIONAL_PARK} . OPTIONAL { ?cls wdt:P17 ?c . ?c wdt:P297 ?iso }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }`);
  const seen = new Set([NATIONAL_PARK]);
  out.national.push({ q: NATIONAL_PARK, label: "national park", iso: null });
  for (const r of sub) {
    const q = qid(r.cls);
    if (!/^Q\d+$/.test(q) || seen.has(q)) continue;
    seen.add(q);
    out.national.push({ q, label: r.clsLabel && !/^Q\d+$/.test(r.clsLabel) ? r.clsLabel : null, iso: r.iso ?? null });
  }
  out.equivalent = out.equivalent.filter((e) => !seen.has(e.q));
  return out;
}

// ------------------------------------------------------------------------------------------------------ writing
type Site = { id: string; name: string; cc: string | null; ccs: string[]; lat: number | null; lng: number | null; r: number; points: number[][] | null;
  category: string | null; ref: string | null; year: number | null; notability: number | null; meta: Record<string, unknown>;
  type: string; rev: string | null; ids: Record<string, string | null | undefined>; claims: Claim[]; facts: Claim[] };

/** One item's rows (several values multiply them): every value of each variable, first seen first. */
function gather(rows: Record<string, string>[], key = "x") {
  const by = new Map<string, Map<string, string[]>>();
  for (const r of rows) {
    const id = qid(r[key]);
    if (!/^Q\d+$/.test(id)) continue;
    const m = by.get(id) ?? by.set(id, new Map()).get(id)!;
    for (const [k, v] of Object.entries(r)) { const xs = m.get(k) ?? m.set(k, []).get(k)!; if (v != null && v !== "" && !xs.includes(v)) xs.push(v); }
  }
  return [...by].map(([id, m]) => ({ id, all: (k: string) => m.get(k) ?? [], one: (k: string) => m.get(k)?.[0] }));
}
type Item = ReturnType<typeof gather>[number];
const nameOf = (it: Item) => { const n = it.one("xLabel"); return n && !/^Q\d+$/.test(n) ? n : null; };
const ccsOf = (it: Item) => it.all("iso").filter((c) => /^[A-Z]{2}$/.test(c)).sort();

/** The facts every designated place carries (only on places this loader made, so another loader's values stand). */
function facts(it: Item, extra: Claim[] = []): Claim[] {
  const base = { sourceId: "wikidata", sourceRef: it.id, revision: it.one("rev") ?? null };
  const area = num(it.one("area")), img = it.one("img");
  return [{ ...base, property: "notability", value: num(it.one("sl")), qualifiers: { method: "Wikipedia articles about it" } },
    { ...base, property: "area_km2", value: area != null ? Math.round(area / 1e4) / 100 : null, unit: "km²" },
    { ...base, property: "image", value: img ? img.replace(/^http:/, "https:") : null, license: "per file (Wikimedia Commons)" }, ...extra];
}

/** Places (pages), identifiers, claims and the index for a list of sites, in bulk. Places another loader made keep
 * their kind, parent and name; ours (no parent) follow Wikidata's label. Index rows not seen this time (within `scope`
 * countries for a batch) are removed. */
async function write(kind: Kind, sites: Site[], scope?: string[]) {
  const t = nowS(), slugs = new Map<string, string>(), ours = new Set<string>();
  const uniq = [...new Map(sites.map((s) => [s.id, s])).values()];
  for (let i = 0; i < uniq.length; i += 500) {
    const rows = uniq.slice(i, i + 500).map((s) => ({ id: s.id, name: s.name, slug: slugify(s.name, s.id), cc: s.cc, lat: s.lat, lng: s.lng }));
    const r = await db().execute(sql`insert into places(id, kind, name, slug, parent_id, cc, lat, lng, updated_at)
      select id, 'place', name, slug, null, cc, lat, lng, ${t} from json_to_recordset(${JSON.stringify(rows)}::json) as x(id text, name text, slug text, cc text, lat float8, lng float8)
      on conflict (id) do update set lat = coalesce(places.lat, excluded.lat), lng = coalesce(places.lng, excluded.lng), cc = coalesce(places.cc, excluded.cc),
        name = case when places.parent_id is null and places.kind = 'place' then excluded.name else places.name end, updated_at = excluded.updated_at
      returning id, slug, (parent_id is null and kind = 'place') ours`);
    for (const x of r.rows as { id: string; slug: string; ours: boolean }[]) { slugs.set(x.id, x.slug); if (x.ours) ours.add(x.id); }
  }
  await putIdsMany(uniq.map((s) => ({ placeId: s.id, ids: { wikidata: s.id, ...s.ids } })), "wikidata");
  await assertMany(uniq.flatMap((s) => [...s.claims, ...(ours.has(s.id) ? [...s.facts, { property: "type", value: s.type, sourceId: "wikidata", sourceRef: s.id,
    revision: s.rev, qualifiers: { method: `designated place (${kind})` } }] : [])].map((c) => ({ ...c, placeId: s.id }))));
  for (let i = 0; i < uniq.length; i += 500) {
    const rows = uniq.slice(i, i + 500).map((s) => ({ place_id: s.id, category: s.category, name: s.name, slug: slugs.get(s.id) ?? slugify(s.name, s.id), cc: s.cc,
      ccs: s.ccs.length ? s.ccs : null, lat: s.lat, lng: s.lng, r: Math.round(s.r * 100) / 100, points: s.points?.length ? s.points : null, ref: s.ref, year: s.year,
      notability: s.notability, meta: s.meta }));
    await db().execute(sql`insert into designations(kind, place_id, category, name, slug, cc, ccs, lat, lng, r, points, ref, year, notability, meta, updated_at)
      select ${kind}, place_id, category, name, slug, cc, ccs, lat, lng, r, points, ref, year, notability, meta, ${t}
      from json_to_recordset(${JSON.stringify(rows)}::json) as x(place_id text, category text, name text, slug text, cc text, ccs text[], lat float8, lng float8,
        r float8, points jsonb, ref text, year int, notability int, meta jsonb)
      on conflict (kind, place_id) do update set category = excluded.category, name = excluded.name, slug = excluded.slug, cc = excluded.cc, ccs = excluded.ccs,
        lat = excluded.lat, lng = excluded.lng, r = excluded.r, points = excluded.points, ref = excluded.ref, year = excluded.year, notability = excluded.notability,
        meta = excluded.meta, updated_at = excluded.updated_at`);
  }
  const gone = await db().execute(sql`delete from designations where kind = ${kind} and updated_at < ${t} ${scope ? (scope.length ? sql`and cc in (${inList(scope)})` : sql`and false`) : sql``}`);
  return { places: uniq.length, new: [...ours].length, removed: gone.rowCount ?? 0 };
}

// ------------------------------------------------------------------------------------------------------ UNESCO
const ROMAN = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x"];
/** Criteria (i)–(vi) are cultural, (vii)–(x) natural; both make a mixed site. */
function categoryOf(criteria: string[]) {
  const ns = criteria.map((c) => ROMAN.indexOf(c)).filter((i) => i >= 0);
  const cultural = ns.some((i) => i < 6), natural = ns.some((i) => i >= 6);
  return cultural && natural ? "mixed" : cultural ? "cultural" : natural ? "natural" : null;
}
const criterion = (label: string) => label.match(/\(\s*([ivx]+)\s*\)\s*$/i)?.[1]?.toLowerCase() ?? label.match(/\b([ivx]+)\s*$/i)?.[1]?.toLowerCase() ?? null;

const HERITAGE_LOADS = [
  { step: "heritage_whs", designation: "unesco_whs", kind: "unesco" as const, type: "World Heritage Site", property: "unesco_world_heritage" },
  { step: "heritage_danger", designation: "wh_in_danger", kind: null, type: "", property: "unesco_in_danger" },
  { step: "heritage_tentative", designation: "unesco_tentative", kind: "tentative" as const, type: "Tentative List site", property: "unesco_tentative" },
  // Wikidata rarely states these as a heritage designation (P1435): a reserve is known by its UNESCO page (P2520), a
  // geopark by being one (P31) or by its Global Geoparks Network id (P2467). Dissolved or ended ones are left out.
  { step: "heritage_biosphere", designation: "biosphere_reserve", kind: "biosphere" as const, type: "biosphere reserve", property: "biosphere_reserve",
    instances: false, ids: ["P2520"], method: "Wikidata heritage designation (P1435) or UNESCO Biosphere Reserve page (P2520), not dissolved" },
  { step: "heritage_geopark", designation: "global_geopark", kind: "geopark" as const, type: "geopark", property: "global_geopark",
    instances: true, ids: ["P2467"], method: "Wikidata heritage designation (P1435), instance of (P31) or Global Geoparks Network id (P2467), not dissolved or ended" },
];
type HeritageLoad = { instances?: boolean; ids?: string[]; method?: string };

async function heritageRows(items: string[], load: HeritageLoad = {}) {
  const des = `VALUES ?des { ${items.map((q) => `wd:${q}`).join(" ")} }`;
  const by = (p: string) => `{ ${des} ?x p:${p} ?st . ?st ps:${p} ?des . FILTER NOT EXISTS { ?st pq:P582 [] } OPTIONAL { ?st pq:P580 ?from } }`;
  const more = [load.instances ? `UNION ${by("P31")}` : "", ...(load.ids ?? []).map((p) => `UNION { ?x wdt:${p} [] }`)].join(" ");
  return sparql(`#ia:world:heritage
SELECT ?x ?xLabel ?des ?iso ?coord ?whs ?crit ?critLabel ?from ?area ?sl ?rev ?img ?wdpa ?osm ?enwiki WHERE {
  ${by("P1435")} ${more} ${more ? "FILTER NOT EXISTS { ?x wdt:P576 [] }" : ""}
  OPTIONAL { ?x wdt:P17 ?c . ?c wdt:P297 ?iso } OPTIONAL { ?x wdt:P625 ?coord } OPTIONAL { ?x wdt:P757 ?whs }
  OPTIONAL { ?x wdt:P2614 ?crit } OPTIONAL { ?x p:P2046/psn:P2046/wikibase:quantityAmount ?area } OPTIONAL { ?x wikibase:sitelinks ?sl }
  OPTIONAL { ?x schema:version ?rev } OPTIONAL { ?x wdt:P18 ?img } OPTIONAL { ?x wdt:P809 ?wdpa } OPTIONAL { ?x wdt:P402 ?osm } ${ENWIKI}
  ${LABELS} }`);
}

/** One UNESCO designation: World Heritage (a serial site's parts become one site with many points), the Tentative
 * List, Biosphere Reserves, Global Geoparks; or the sites in danger, which flag World Heritage sites. */
async function loadHeritage(load: (typeof HERITAGE_LOADS)[number], classes: Classes) {
  const items = classes.designation[load.designation] ?? [];
  if (!items.length) throw new Error(`no Wikidata item found for ${load.designation}: check the designation mapping`);
  const all = gather(await heritageRows(items, load as HeritageLoad)).filter((it) => nameOf(it));
  if (!all.length) throw new Error("Wikidata returned nothing for this designation");
  if (!load.kind) {   // in danger: flag the World Heritage sites (by place, or by the site's id for a part); a site with no id is false, never null
    const refs = [...new Set(all.flatMap((it) => it.all("whs").map((w) => w.replace(/-\d+$/, ""))))], ids = all.map((it) => it.id);
    const main = new Map((await queryRows<{ ref: string; place_id: string }>(db(), sql`select ref, place_id from designations where kind = 'unesco' and ref is not null`)).map((r) => [r.ref, r.place_id]));
    const flag = await db().execute(sql`update designations set danger = coalesce(place_id in (${inList(ids)}) ${refs.length ? sql`or ref in (${inList(refs)})` : sql``}, false) where kind = 'unesco'`);
    await assertMany(all.map((it) => {
      const site = it.all("whs").map((w) => main.get(w.replace(/-\d+$/, ""))).find(Boolean) ?? it.id;
      return { placeId: site, property: load.property, value: { since: yearOf(it.one("from")) }, sourceId: "wikidata", sourceRef: it.id, revision: it.one("rev") ?? null,
        qualifiers: { method: "Wikidata heritage designation (P1435) for the List of World Heritage in Danger, without an end date" } };
    }).filter((c) => c.placeId));
    return { in_danger: all.length, checked: flag.rowCount ?? 0 };
  }
  // one site per World Heritage id (its parts share it, "123-001"), or per item; the item holding the id itself names it
  const groups = new Map<string, Item[]>();
  for (const it of all) {
    const ref = load.kind === "unesco" ? it.all("whs").map((w) => w.replace(/-\d+$/, ""))[0] : undefined;
    const k = ref ?? it.id;
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(it);
  }
  const sites: Site[] = [];
  for (const [k, its] of groups) {
    const ref = k === its[0].id ? null : k;
    const head = [...its].sort((a, b) => Number(b.all("whs").includes(k)) - Number(a.all("whs").includes(k)) || (num(b.one("sl")) ?? 0) - (num(a.one("sl")) ?? 0))[0];
    const pts = its.flatMap((it) => it.all("coord").map(point)).filter((p): p is { lat: number; lng: number } => Boolean(p));
    const at = head.all("coord").map(point).find(Boolean) ?? pts[0] ?? null;
    const criteria = [...new Set(its.flatMap((it) => it.all("critLabel").map(criterion)).filter((c): c is string => Boolean(c)))]
      .sort((a, b) => ROMAN.indexOf(a) - ROMAN.indexOf(b));
    const category = load.kind === "unesco" ? categoryOf(criteria) : null;
    const years = its.map((it) => yearOf(it.one("from"))).filter((y): y is number => y != null);
    const year = years.length ? Math.min(...years) : null, ccs = [...new Set(its.flatMap(ccsOf))].sort();
    const area = num(head.one("area")), sl = num(head.one("sl"));
    const value = load.kind === "unesco" ? { id: ref, category, criteria, year, parts: its.length } : { year };
    sites.push({ id: head.id, name: nameOf(head)!, cc: ccs[0] ?? null, ccs, lat: at?.lat ?? null, lng: at?.lng ?? null, r: radiusOf(area != null ? area / 1e6 : null, load.kind),
      points: pts.filter((p) => !at || p.lat !== at.lat || p.lng !== at.lng).slice(0, 60).map((p) => [p.lat, p.lng]), category, ref, year, notability: sl,
      meta: { criteria: criteria.length ? criteria : undefined, parts: its.length > 1 ? its.length : undefined, area_km2: area != null ? Math.round(area / 1e4) / 100 : undefined },
      type: load.type, rev: head.one("rev") ?? null, ids: { unesco_whs: ref, wdpa: head.one("wdpa"), enwiki: head.one("enwiki"), osm_relation: head.one("osm") },
      claims: [{ property: load.property, value, asOf: year ? String(year) : null, sourceId: "wikidata", sourceRef: head.id, revision: head.one("rev") ?? null,
        qualifiers: { method: load.kind === "unesco" ? "Wikidata heritage designation (P1435), with its selection criteria (P2614)" : (load as HeritageLoad).method ?? "Wikidata heritage designation (P1435)" } }],
      facts: facts(head) });
  }
  return write(load.kind, sites);
}

// ---------------------------------------------------------------------------------------------------- history
/** Which designations the archive keeps, by their mapped name. */
const HISTORY_KINDS: Record<string, string> = { unesco_whs: "unesco", wh_in_danger: "danger", unesco_tentative: "tentative",
  biosphere_reserve: "biosphere", global_geopark: "geopark" };
/** Kinds where the item is the designation itself, so the item being dissolved (P576) ends it. A World Heritage
 * site's item is the place: Persepolis "dissolved" in 330 BC, its inscription did not. */
const DISSOLVES = new Set(["biosphere", "geopark"]);

/** Designations that ended, with why where Wikidata says: a designation statement with an end time (P582) and its end
 * cause (P1534), or for a reserve or geopark the item dissolved (P576). Replaces the archive each run. */
async function loadHistory(classes: Classes) {
  const kindOf = new Map<string, string>();
  for (const [key, kind] of Object.entries(HISTORY_KINDS)) for (const q of classes.designation[key] ?? []) kindOf.set(q, kind);
  if (!kindOf.size) throw new Error("no designation items: check the designation mapping");
  const all = [...kindOf.keys()].map((q) => `wd:${q}`).join(" ");
  const dissolving = [...kindOf].filter(([, k]) => DISSOLVES.has(k)).map(([q]) => `wd:${q}`).join(", ");
  const rows = await sparql(`#ia:world:history
SELECT ?x ?xLabel ?des ?to ?from ?cause ?causeLabel ?how ?now ?iso ?coord WHERE {
  VALUES ?des { ${all} }
  { ?x p:P1435 ?st . ?st ps:P1435 ?des ; pq:P582 ?to . OPTIONAL { ?st pq:P580 ?from } OPTIONAL { ?st pq:P1534 ?cause } BIND("ended" AS ?how) }
  UNION { ?x p:P31 ?st . ?st ps:P31 ?des ; pq:P582 ?to . OPTIONAL { ?st pq:P580 ?from } OPTIONAL { ?st pq:P1534 ?cause } BIND("ended" AS ?how) }
  ${dissolving ? `UNION { ?x wdt:P1435|wdt:P31 ?des ; wdt:P576 ?to . FILTER(?des IN (${dissolving})) OPTIONAL { ?x wdt:P1534 ?cause } BIND("dissolved" AS ?how) }` : ""}
  OPTIONAL { ?x p:P1435|p:P31 ?cur . ?cur ps:P1435|ps:P31 ?des . FILTER NOT EXISTS { ?cur pq:P582 [] } BIND(1 AS ?now) }
  OPTIONAL { ?x wdt:P17/wdt:P297 ?iso } OPTIONAL { ?x wdt:P625 ?coord }
  ${LABELS} }`);
  const t = nowS(), by = new Map<string, Record<string, any>>();
  for (const r of rows) {
    const id = qid(r.x), kind = kindOf.get(qid(r.des ?? "")), name = r.xLabel && !/^Q\d+$/.test(r.xLabel) ? r.xLabel : null;
    if (!/^Q\d+$/.test(id) || !kind || !name || !r.to) continue;
    const ended = String(r.to).replace(/T.*$/, "").replace(/-01-01$/, "");   // a year alone where Wikidata gives only the year
    const k = `${kind}|${id}|${ended}`, at = r.coord ? point(r.coord) : null, cause = r.causeLabel && !/^Q\d+$/.test(r.causeLabel) ? r.causeLabel : null;
    const row = by.get(k) ?? by.set(k, { kind, place_id: id, ended, name, slug: slugify(name, id), cc: null, lat: at?.lat ?? null, lng: at?.lng ?? null,
      started: yearOf(r.from), cause: null, cause_id: null, how: r.how, current: false, updated_at: t }).get(k)!;
    if (!row.cc && /^[A-Z]{2}$/.test(r.iso ?? "")) row.cc = r.iso;
    if (cause && !row.cause) { row.cause = cause; row.cause_id = qid(r.cause); }
    if (r.now && r.how === "ended") row.current = true;   // a dissolved item keeps its old statement; that is not "again"
  }
  const list = [...by.values()];
  await db().transaction(async (tx) => {
    await tx.execute(sql`delete from designation_history`);
    for (let i = 0; i < list.length; i += 500) await tx.execute(sql`insert into designation_history
      (kind, place_id, ended, name, slug, cc, lat, lng, started, cause, cause_id, how, current, updated_at)
      select * from json_to_recordset(${JSON.stringify(list.slice(i, i + 500))}::json) as x(kind text, place_id text, ended text, name text, slug text,
        cc text, lat float8, lng float8, started int, cause text, cause_id text, how text, current bool, updated_at int8)`);
  });
  const n = (k: string) => list.filter((r) => r.kind === k).length;
  return { ended: list.length, with_reason: list.filter((r) => r.cause).length, unesco: n("unesco"), danger: n("danger"), tentative: n("tentative"),
    biosphere: n("biosphere"), geopark: n("geopark") };
}

/** The archive, for the "No longer listed" page and each place's page. */
export async function history(filter: { kind?: string; placeId?: string } = {}) {
  const rows = await queryRows<Record<string, any>>(db(), sql`select kind, place_id, ended, name, slug, cc, lat, lng, started, cause, cause_id, how, current
    from designation_history where true ${filter.kind ? sql`and kind = ${filter.kind}` : sql``} ${filter.placeId ? sql`and place_id = ${filter.placeId}` : sql``}
    order by ended desc, name`);
  return rows.map((r) => ({ id: r.place_id, kind: r.kind, name: r.name, slug: r.slug, cc: r.cc, country: r.cc ? countryName(r.cc) : null, lat: r.lat, lng: r.lng,
    started: r.started, ended: r.ended, cause: r.cause, cause_id: r.cause_id, how: r.how, again: r.current,
    source: `https://www.wikidata.org/wiki/${r.place_id}` }));
}

// ---------------------------------------------------------------------------------------------------- parks
/** The name of a park system: a mapped name, else from the class (a country's own class already says which country). */
async function systemName(cls: { q: string; label: string | null; iso: string | null } | { q: string; name: string }, cc: string) {
  const country = countryName(cc);
  if ("name" in cls) return `${cls.name} of ${country}`;
  if (cls.q === NATIONAL_PARK) return `National parks of ${country}`;
  const mapped = await mapping.lookup<string>("park_system", "wikidata", cls.q);
  if (mapped) return mapped;
  const plural = cap((cls.label ?? "national park").replace(/\b(park|reserve|preserve|forest|area|monument|seashore)\b/i, "$1s"));
  return cls.iso ? plural : `${plural} of ${country}`;
}

/** National parks and equivalent systems in a batch of countries: one query and one bulk write per batch. */
async function loadParks(countryIds: string[], classes: Classes) {
  const countries = new Map((await queryRows<{ id: string; cc: string }>(db(), sql`select id, cc from places where kind = 'country' and id in (${inList(countryIds)})`)).map((r) => [r.id, r.cc]));
  if (!countries.size) return { places: 0 };
  const eq = classes.equivalent.map((e) => `wd:${e.q}`).join(" ");
  const rows = await sparql(`#ia:world:parks
SELECT ?x ?xLabel ?cls ?country ?coord ?area ?sl ?rev ?img ?wdpa ?iucn ?iucnLabel ?inception ?web ?op ?opLabel ?osm ?enwiki WHERE {
  VALUES ?country { ${[...countries.keys()].map((c) => `wd:${c}`).join(" ")} }
  { VALUES ?cls { ${classes.national.map((c) => `wd:${c.q}`).join(" ")} } ?x wdt:P31 ?cls . }
  ${eq ? `UNION { VALUES ?cls { ${eq} } ?x wdt:P31 ?cls ; wikibase:sitelinks ?links . FILTER(?links >= 2) }` : ""}
  ?x wdt:P17 ?country . FILTER NOT EXISTS { ?x wdt:P576 [] }
  OPTIONAL { ?x wdt:P625 ?coord } OPTIONAL { ?x p:P2046/psn:P2046/wikibase:quantityAmount ?area } OPTIONAL { ?x wikibase:sitelinks ?sl }
  OPTIONAL { ?x schema:version ?rev } OPTIONAL { ?x wdt:P18 ?img } OPTIONAL { ?x wdt:P809 ?wdpa } OPTIONAL { ?x wdt:P814 ?iucn }
  OPTIONAL { ?x wdt:P571 ?inception } OPTIONAL { ?x wdt:P856 ?web } OPTIONAL { ?x wdt:P137 ?op } OPTIONAL { ?x wdt:P402 ?osm } ${ENWIKI}
  ${LABELS} }`);
  const national = new Map(classes.national.map((c) => [c.q, c])), equivalent = new Map(classes.equivalent.map((c) => [c.q, c]));
  // a park that is several kinds is listed once: a country's own national-park class, then national park, then an equivalent
  const rankOf = (q: string) => (national.has(q) ? (q === NATIONAL_PARK ? 1 : 0) : equivalent.has(q) ? 2 : 3);
  const sites: Site[] = [], names = new Map<string, string>();
  for (const it of gather(rows)) {
    const name = nameOf(it), cc = it.all("country").map((c) => countries.get(qid(c))).find(Boolean);
    if (!name || !cc) continue;
    const cls = it.all("cls").map(qid).sort((a, b) => rankOf(a) - rankOf(b))[0];
    const def = national.get(cls) ?? equivalent.get(cls);
    if (!def) continue;
    const key = `${cls}-${cc}`.toLowerCase();
    if (!names.has(key)) names.set(key, await systemName(def, cc));
    const at = it.all("coord").map(point).find(Boolean) ?? null, area = num(it.one("area")), wdpa = it.one("wdpa");
    const type = national.has(cls) ? "national park" : (def as { label: string }).label;
    const iucn = it.one("iucnLabel") && !/^Q\d+$/.test(it.one("iucnLabel")!) ? it.one("iucnLabel")! : null, op = it.one("opLabel") && !/^Q\d+$/.test(it.one("opLabel")!) ? it.one("opLabel")! : null;
    const base = { sourceId: "wikidata", sourceRef: it.id, revision: it.one("rev") ?? null };
    sites.push({ id: it.id, name, cc, ccs: [cc], lat: at?.lat ?? null, lng: at?.lng ?? null, r: radiusOf(area != null ? area / 1e6 : null, "park"), points: null,
      category: key, ref: wdpa ?? null, year: yearOf(it.one("inception")), notability: num(it.one("sl")),
      meta: { system: names.get(key), class: cls, type, iucn: iucn ?? undefined, wdpa: wdpa ?? undefined, area_km2: area != null ? Math.round(area / 1e4) / 100 : undefined },
      type, rev: it.one("rev") ?? null, ids: { wdpa, enwiki: it.one("enwiki"), osm_relation: it.one("osm") },
      claims: [{ ...base, property: "park_system", value: { key, name: names.get(key), class: cls }, qualifiers: { method: "Wikidata instance of (P31) and country (P17)" } },
        { ...base, property: "iucn_category", value: iucn }, { ...base, property: "operator", value: op ? { name: op, wikidata: qid(it.one("op")) } : null }],
      facts: facts(it, [{ ...base, property: "inception", value: it.one("inception")?.slice(0, 10) ?? null }, { ...base, property: "website", value: it.one("web") ?? null }]) });
  }
  await mapping.flushUnseen();
  return write("park", sites, [...countries.values()]);
}

// --------------------------------------------------------------------------------------------------- trails
/** Long-distance trails, pilgrimage routes and scenic routes, with their length, ends and the OpenStreetMap relation id. */
async function loadTrails(classes: Classes) {
  if (!classes.trail.length) throw new Error("no Wikidata class found for any trail type: check the trail_class mapping");
  const rows = await sparql(`#ia:world:trails
SELECT ?x ?xLabel ?cls ?iso ?coord ?startCoord ?endCoord ?len ?sl ?rev ?img ?osm ?web ?enwiki WHERE {
  VALUES ?cls { ${classes.trail.map((c) => `wd:${c.q}`).join(" ")} } ?x wdt:P31 ?cls ; wikibase:sitelinks ?sl . FILTER(?sl >= 1) FILTER NOT EXISTS { ?x wdt:P576 [] }
  OPTIONAL { ?x wdt:P17 ?c . ?c wdt:P297 ?iso } OPTIONAL { ?x wdt:P625 ?coord }
  OPTIONAL { ?x wdt:P1427 ?s . ?s wdt:P625 ?startCoord } OPTIONAL { ?x wdt:P1444 ?e . ?e wdt:P625 ?endCoord }
  OPTIONAL { ?x p:P2043/psn:P2043/wikibase:quantityAmount ?len } OPTIONAL { ?x schema:version ?rev } OPTIONAL { ?x wdt:P18 ?img }
  OPTIONAL { ?x wdt:P402 ?osm } OPTIONAL { ?x wdt:P856 ?web } ${ENWIKI} ${LABELS} } LIMIT 20000`);
  const typeOf = new Map(classes.trail.map((c) => [c.q, c.type]));
  const order = TRAIL_TYPES.map((t) => t.key as string);
  const sites: Site[] = [];
  for (const it of gather(rows)) {
    const name = nameOf(it);
    const type = it.all("cls").map((c) => typeOf.get(qid(c))).filter((t): t is string => Boolean(t)).sort((a, b) => order.indexOf(a) - order.indexOf(b))[0];
    if (!name || !type) continue;
    const start = it.all("startCoord").map(point).find(Boolean) ?? null, end = it.all("endCoord").map(point).find(Boolean) ?? null;
    const at = it.all("coord").map(point).find(Boolean) ?? start ?? end;
    const len = num(it.one("len")), ccs = ccsOf(it), osm = it.one("osm");
    const lengthKm = len != null ? Math.round(len / 100) / 10 : null;
    const base = { sourceId: "wikidata", sourceRef: it.id, revision: it.one("rev") ?? null };
    sites.push({ id: it.id, name, cc: ccs[0] ?? null, ccs, lat: at?.lat ?? null, lng: at?.lng ?? null, r: RADIUS.trail,
      points: [start, end].filter((p): p is { lat: number; lng: number } => Boolean(p) && (p!.lat !== at?.lat || p!.lng !== at?.lng)).map((p) => [p.lat, p.lng]),
      category: type, ref: osm ?? null, year: null, notability: num(it.one("sl")),
      meta: { length_km: lengthKm ?? undefined, length_source: lengthKm != null ? "Wikidata" : undefined, osm: osm ?? undefined,
        start: start ? [start.lat, start.lng] : undefined, end: end ? [end.lat, end.lng] : undefined },
      type, rev: it.one("rev") ?? null, ids: { enwiki: it.one("enwiki"), osm_relation: osm, osm_route: osm },
      claims: [{ ...base, property: "route_type", value: type }, { ...base, property: "length_km", value: lengthKm, unit: "km" },
        { ...base, property: "countries", value: ccs.length > 1 ? ccs : null }],
      facts: facts(it, [{ ...base, property: "website", value: it.one("web") ?? null }]) });
  }
  if (!sites.length) throw new Error("Wikidata returned no trails");
  return write("trail", sites);
}

/** A trail's length from its OpenStreetMap route relation's distance tag, where Wikidata has none: tags only (no
 * geometry), 50 relations a request, each tried at most every 90 days. */
async function loadTrailLengths(st: Record<string, any>) {
  const tried = (st.lengths_tried && typeof st.lengths_tried === "object" ? st.lengths_tried : {}) as Record<string, number>;
  const due = (await queryRows<{ place_id: string; osm: string }>(db(), sql`select place_id, meta->>'osm' osm from designations
    where kind = 'trail' and meta->>'osm' ~ '^[0-9]+$' and meta->>'length_km' is null order by notability desc nulls last limit 500`))
    .filter((r) => !tried[r.osm] || nowS() - tried[r.osm] > 90 * 86400).slice(0, 50);
  if (!due.length) return { checked: 0 };
  const res = await fetchJson(`${OVERPASS()}?data=${encodeURIComponent(`[out:json][timeout:60];relation(id:${due.map((d) => d.osm).join(",")});out tags;`)}`, 60_000);
  const byOsm = new Map(due.map((d) => [d.osm, d.place_id]));
  const found: { place_id: string; km: number; osm: string }[] = [];
  for (const e of (res?.elements ?? []) as any[]) {
    const m = String(e?.tags?.distance ?? "").replace(",", ".").match(/^\s*([\d.]+)\s*(km|mi|m)?\s*$/i);
    const place = byOsm.get(String(e?.id));
    if (!m || !place) continue;
    const v = Number(m[1]), unit = (m[2] ?? "km").toLowerCase();
    const kmv = unit === "mi" ? v * 1.609344 : unit === "m" ? v / 1000 : v;
    if (Number.isFinite(kmv) && kmv > 0) found.push({ place_id: place, km: Math.round(kmv * 10) / 10, osm: String(e.id) });
  }
  await assertMany(found.map((f) => ({ placeId: f.place_id, property: "length_km", value: f.km, unit: "km", sourceId: "overpass", sourceRef: `relation/${f.osm}`,
    license: "ODbL-1.0", qualifiers: { method: "The OpenStreetMap route relation's distance tag (no geometry kept)" } })));
  if (found.length) await db().execute(sql`update designations d set meta = coalesce(d.meta, '{}'::jsonb) || jsonb_build_object('length_km', x.km, 'length_source', 'OpenStreetMap')
    from json_to_recordset(${JSON.stringify(found)}::json) as x(place_id text, km float8) where d.kind = 'trail' and d.place_id = x.place_id`);
  for (const d of due) tried[d.osm] = nowS();
  st.lengths_tried = Object.fromEntries(Object.entries(tried).sort((a, b) => b[1] - a[1]).slice(0, 5000));
  return { checked: due.length, lengths: found.length };
}

// ---------------------------------------------------------------------------------------------------- counts
/** Per-country counts that feed fun facts (superlatives.ts), each from the designations index. A transnational site
 * counts for every country it's in. */
const COUNTS: [string, ReturnType<typeof sql>, string][] = [
  ["unesco_cultural_sites", sql`kind = 'unesco' and category = 'cultural'`, "cultural World Heritage sites"],
  ["unesco_natural_sites", sql`kind = 'unesco' and category = 'natural'`, "natural World Heritage sites"],
  ["unesco_mixed_sites", sql`kind = 'unesco' and category = 'mixed'`, "mixed World Heritage sites"],
  ["unesco_in_danger", sql`kind = 'unesco' and danger`, "World Heritage sites in danger"],
  ["unesco_tentative_sites", sql`kind = 'tentative'`, "sites on the Tentative List"],
  ["biosphere_reserves", sql`kind = 'biosphere'`, "Biosphere Reserves"],
  ["global_geoparks", sql`kind = 'geopark'`, "UNESCO Global Geoparks"],
  ["long_distance_trails", sql`kind = 'trail' and category = 'long-distance trail'`, "long-distance trails"],
];
async function loadCounts() {
  const countries = new Map((await queryRows<{ id: string; cc: string }>(db(), sql`select id, cc from places where kind = 'country' and cc is not null`)).map((r) => [r.cc, r.id]));
  const today = new Date().toISOString().slice(0, 10), claims: (Claim & { placeId: string })[] = [];
  for (const [prop, where, what] of COUNTS) {
    const rows = await queryRows<{ cc: string; n: number }>(db(), sql`select c cc, count(distinct place_id)::int n from designations, unnest(coalesce(ccs, array[cc])) c
      where ${where} group by c`);
    for (const r of rows) if (countries.has(r.cc) && r.n > 0) claims.push({ placeId: countries.get(r.cc)!, property: prop, value: r.n, sourceId: "wikidata", sourceRef: `count:${prop}`,
      asOf: today, qualifiers: { method: `Wikidata items we list as ${what}, by country (P17); a site in several countries counts for each` } });
  }
  await assertMany(claims);
  return claims.length;
}

// ------------------------------------------------------------------------------------------------------ the tick
/** A short fingerprint of a load's definition. */
const defSig = (o: unknown) => createHash("sha1").update(JSON.stringify(o)).digest("hex").slice(0, 12);

/** One slice of the world refresh, inside the place-reference tick: classes weekly, each UNESCO designation and the
 * trails monthly, park systems a batch of countries at a time (monthly each), trail lengths and counts daily. */
export async function tick(end: number, opts: { retry?: boolean } = {}) {
  const st = await stateGet<Record<string, any>>("world_progress", {}), ran: string[] = [];
  // a failed step waits 3 hours; `retry` (an administrator's refresh) tries it again now
  const failed = (st.failed && typeof st.failed === "object" && !opts.retry ? st.failed : {}) as Record<string, number>;
  const errors = (st.errors && typeof st.errors === "object" ? st.errors : {}) as Record<string, string>;
  const due = (k: string, days: number) => !st[k] || nowS() - st[k] > days * 86400;
  const save = () => stateSet("world_progress", { ...st, failed, errors });
  const step = async (k: string, fn: () => Promise<unknown>) => {
    if (Date.now() > end - 4_000) return false;
    // a waiting step says so, with why it failed, so a stalled load is never silent
    if (failed[k] && nowS() - failed[k] < 3 * 3600) { ran.push(`${k}: waiting after: ${errors[k] ?? "an error"}`); return false; }
    const t = Date.now();
    try { ran.push(`${k}: ${JSON.stringify(await fn())}`); st[k] = nowS(); delete failed[k]; delete errors[k]; st.dirty = true; return true; }
    catch (e: any) {
      failed[k] = nowS(); errors[k] = `${String(e?.message ?? e).slice(0, 120)} (after ${Math.round((Date.now() - t) / 1000)} s)`;
      ran.push(`${k}: error: ${errors[k]}`); return false;
    }
    finally { await save(); }
  };
  await mapping.reload();
  // the classes are looked up by their mapped labels: a changed mapping (a new spelling on Wikidata) rebuilds them now
  const sig = await mapping.signature(["designation", "park_class", "park_system", "trail_class"]);
  if (due("classes", 7) || !st.class_map || st.class_sig !== sig) await step("classes", async () => {
    const c = await resolveClasses();
    st.class_map = c; st.class_sig = sig;
    return { designations: Object.keys(c.designation).length, national: c.national.length, equivalent: c.equivalent.length, trails: c.trail.length,
      unresolved: c.unresolved.length ? c.unresolved.slice(0, 8) : undefined };
  });
  const classes = st.class_map as Classes | undefined;
  if (!classes) return { ran };
  // a load whose definition changed (a new way to find its sites) runs now rather than at its next month
  for (const load of HERITAGE_LOADS) {
    const def = defSig(load);
    if (due(load.step, 30) || st[`${load.step}:def`] !== def) if (await step(load.step, () => loadHeritage(load, classes))) { st[`${load.step}:def`] = def; await save(); }
  }
  const histDef = defSig({ HISTORY_KINDS, dissolves: [...DISSOLVES], v: 1 });
  if (due("heritage_history", 30) || st["heritage_history:def"] !== histDef) if (await step("heritage_history", () => loadHistory(classes))) { st["heritage_history:def"] = histDef; await save(); }
  // the Wikidata audit: drafts fixes for review in Admin, monthly, once the designations it compares are loaded
  if (due("wikidata_audit", 30) && st.heritage_biosphere && st.heritage_geopark) await step("wikidata_audit", async () => (await import("./wikidata.js")).audit(classes.designation));
  if (due("trails", 30)) await step("trails", () => loadTrails(classes));
  // park systems: the next countries whose parks are oldest, 15 a query, monthly each; a failed batch waits 3 hours
  const parksAt = (st.parks && typeof st.parks === "object" ? st.parks : {}) as Record<string, number>;
  const parksFailed = (st.parks_failed && typeof st.parks_failed === "object" && !opts.retry ? st.parks_failed : {}) as Record<string, number>;
  const countryIds = (await queryRows<{ id: string }>(db(), sql`select id from places where kind = 'country' order by id`)).map((r) => r.id);
  const todo = countryIds.filter((id) => (!parksAt[id] || nowS() - parksAt[id] > 30 * 86400) && !(parksFailed[id] && nowS() - parksFailed[id] < 3 * 3600))
    .sort((a, b) => (parksAt[a] ?? 0) - (parksAt[b] ?? 0));
  for (let i = 0; i < todo.length && i < 90 && Date.now() < end - 6_000; i += 15) {
    const slice = todo.slice(i, i + 15), t = Date.now();
    try {
      const r = await loadParks(slice, classes);
      for (const id of slice) { parksAt[id] = nowS(); delete parksFailed[id]; }
      st.dirty = true;
      delete errors.parks;
      ran.push(`parks ${slice[0]}…: ${JSON.stringify(r)}`);
    } catch (e: any) {
      for (const id of slice) parksFailed[id] = nowS();
      errors.parks = `${String(e?.message ?? e).slice(0, 120)} (after ${Math.round((Date.now() - t) / 1000)} s)`;
      ran.push(`parks ${slice[0]}…: error: ${errors.parks}`);
    }
    st.parks = parksAt; st.parks_failed = parksFailed; await save();
  }
  if (due("trail_lengths", 1)) await step("trail_lengths", () => loadTrailLengths(st));
  // US national parks from the National Park Service: fees, passes and hours weekly, alerts daily (needs NPS_API_KEY)
  if (env("NPS_API_KEY")) {
    const nps = await import("./nps.js");
    if (due("nps_units", 7)) await step("nps_units", nps.loadUnits);
    if (due("nps_alerts", 1)) await step("nps_alerts", nps.loadAlerts);
  }
  if (st.dirty || due("counts", 1)) { if (await step("counts", loadCounts)) { st.dirty = false; await save(); } }
  return { ran };
}

/** Where the world's load stands, for Admin: each step's last run, what's waiting and why, and the parks done so far. */
export async function status() {
  const st = await stateGet<Record<string, any>>("world_progress", {});
  const steps = Object.fromEntries(Object.entries(st).filter(([, v]) => typeof v === "number").map(([k, v]) => [k, v]));
  return { steps, failed: st.failed ?? {}, errors: st.errors ?? {}, parks_done: Object.keys(st.parks ?? {}).length,
    parks_waiting: Object.keys(st.parks_failed ?? {}).length, classes: st.class_map ? { national: st.class_map.national?.length ?? 0,
      equivalent: st.class_map.equivalent?.length ?? 0, trails: st.class_map.trail?.length ?? 0, unresolved: st.class_map.unresolved ?? [] } : null };
}

// ------------------------------------------------------------------------------------------------------ reading
type Row = { kind: Kind; place_id: string; category: string | null; name: string; slug: string; cc: string | null; ccs: string[] | null; lat: number | null; lng: number | null;
  r: number; points: number[][] | null; ref: string | null; year: number | null; danger: boolean; notability: number | null; meta: any };
const COLS = sql`d.kind, d.place_id, d.category, d.name, d.slug, d.cc, d.ccs, d.lat, d.lng, d.r, d.ref, d.year, d.danger, d.notability, d.meta`;
/** A UNESCO link for a site: its page on the World Heritage List, or the country's Tentative List. */
const unescoUrl = (d: { kind: string; ref: string | null; cc: string | null }) => d.kind === "unesco" && d.ref ? `https://whc.unesco.org/en/list/${encodeURIComponent(d.ref)}`
  : d.kind === "tentative" && d.cc ? `https://whc.unesco.org/en/tentativelists/state=${d.cc.toLowerCase()}` : null;
const card = (d: Row) => ({ id: d.place_id, kind: d.kind, name: d.name, slug: d.slug, cc: d.cc, ccs: d.ccs ?? (d.cc ? [d.cc] : []), country: d.cc ? countryName(d.cc) : null,
  category: d.category, year: d.year, danger: d.danger, lat: d.lat, lng: d.lng, notability: d.notability, unesco: unescoUrl(d),
  system: d.kind === "park" ? d.meta?.system ?? null : undefined, length_km: d.kind === "trail" ? d.meta?.length_km ?? null : undefined,
  length_source: d.kind === "trail" ? d.meta?.length_source ?? null : undefined, iucn: d.kind === "park" ? d.meta?.iucn ?? null : undefined });
const byCountry = (rows: Row[]) => {
  const m = new Map<string, number>();
  for (const r of rows) for (const c of r.ccs ?? (r.cc ? [r.cc] : [])) m.set(c, (m.get(c) ?? 0) + 1);
  return [...m].map(([cc, n]) => ({ cc, name: countryName(cc), n })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
};
const HERITAGE_LEADERS = ["unesco_cultural_sites", "unesco_natural_sites", "unesco_mixed_sites", "unesco_tentative_sites", "biosphere_reserves", "global_geoparks"];

/** UNESCO in full: each category with its count, countries and best-known examples, and the leading countries. */
export async function heritage() {
  const categories = [];
  for (const h of HERITAGE) {
    const rows = await queryRows<Row>(db(), sql`select ${COLS} from designations d where ${heritageWhere(h.key)} order by d.notability desc nulls last, d.name`);
    categories.push({ key: h.key, title: h.title, blurb: h.blurb, unesco: h.url, total: rows.length, countries: byCountry(rows).length,
      examples: rows.slice(0, 4).map((r) => ({ name: r.name, slug: r.slug, cc: r.cc })) });
  }
  const leaders = (await Promise.all(HERITAGE_LEADERS.map((p) => sup.leaders(p, "country")))).filter(Boolean);
  return { categories, leaders, source: "Wikidata (CC0); UNESCO's own lists are linked" };
}

/** One UNESCO category: every site (in a country, optionally), with the countries it spans. */
export async function heritageList(key: string, cc?: string | null) {
  const h = HERITAGE.find((x) => x.key === key);
  if (!h) return null;
  const all = await queryRows<Row>(db(), sql`select ${COLS} from designations d where ${heritageWhere(h.key)} order by d.notability desc nulls last, d.name`);
  const rows = cc ? all.filter((r) => r.cc === cc || r.ccs?.includes(cc)) : all;
  return { category: { key: h.key, title: h.title, blurb: h.blurb, unesco: h.url, kind: h.kind }, cc: cc ?? null, country: cc ? countryName(cc) : null,
    total: rows.length, countries: byCountry(all), places: rows.map(card), others: HERITAGE.filter((x) => x.key !== h.key).map((x) => ({ key: x.key, title: x.title })) };
}

type SystemRow = { key: string; name: string; cc: string; type: string; cls: string; parks: number };
async function systems(cc?: string | null) {
  return queryRows<SystemRow>(db(), sql`select d.category key, max(d.meta->>'system') name, max(d.cc) cc, max(d.meta->>'type') type, max(d.meta->>'class') cls, count(*)::int parks
    from designations d where d.kind = 'park' ${cc ? sql`and d.cc = ${cc}` : sql``} group by d.category order by count(*) desc, max(d.meta->>'system')`);
}
const iso3Of = async (cc: string) => (await queryOne<{ value: string }>(db(), sql`select i.value from place_ids i join places p on p.id = i.place_id
  where p.kind = 'country' and p.cc = ${cc} and i.scheme = 'iso3' limit 1`))?.value ?? null;
const protectedPlanet = (iso3: string | null) => (iso3 ? `https://www.protectedplanet.net/en/country/${iso3}` : null);

/** The world's park systems, by country. */
export async function parks() {
  const all = await systems();
  const by = new Map<string, SystemRow[]>();
  for (const s of all) (by.get(s.cc) ?? by.set(s.cc, []).get(s.cc)!).push(s);
  const countries = [...by].map(([cc, ss]) => ({ cc, name: countryName(cc), parks: ss.reduce((a, s) => a + s.parks, 0),
    systems: ss.map((s) => ({ key: s.key, name: s.name, type: s.type, parks: s.parks })) })).sort((a, b) => b.parks - a.parks || a.name.localeCompare(b.name));
  return { total: { systems: all.length, parks: all.reduce((a, s) => a + s.parks, 0), countries: countries.length }, countries,
    largest: all.slice(0, 12).map((s) => ({ key: s.key, name: s.name, cc: s.cc, parks: s.parks })), source: "Wikidata (CC0); Protected Planet is linked" };
}

/** One park system: its parks, and the other systems in its country. */
export async function parkSystem(key: string) {
  const rows = await queryRows<Row>(db(), sql`select ${COLS} from designations d where d.kind = 'park' and d.category = ${key} order by d.notability desc nulls last, d.name`);
  if (!rows.length) return null;
  const cc = rows[0].cc!, others = (await systems(cc)).filter((s) => s.key !== key);
  return { system: { key, name: rows[0].meta?.system ?? key, cc, country: countryName(cc), type: rows[0].meta?.type ?? null, class: rows[0].meta?.class ?? null, parks: rows.length },
    parks: rows.map(card), others: others.map((s) => ({ key: s.key, name: s.name, parks: s.parks })), protected_planet: protectedPlanet(await iso3Of(cc)) };
}

/** Every park system in one country, with its parks. */
export async function parkCountry(cc: string) {
  const rows = await queryRows<Row>(db(), sql`select ${COLS} from designations d where d.kind = 'park' and d.cc = ${cc} order by d.notability desc nulls last, d.name`);
  const by = new Map<string, Row[]>();
  for (const r of rows) (by.get(r.category ?? "") ?? by.set(r.category ?? "", []).get(r.category ?? "")!).push(r);
  const place = await queryOne<{ slug: string }>(db(), sql`select slug from places where kind = 'country' and cc = ${cc} limit 1`);
  return { cc, country: countryName(cc), slug: place?.slug ?? null, total: rows.length, protected_planet: protectedPlanet(await iso3Of(cc)),
    systems: [...by].map(([key, rs]) => ({ key, name: rs[0].meta?.system ?? key, type: rs[0].meta?.type ?? null, parks: rs.map(card) })).sort((a, b) => b.parks.length - a.parks.length) };
}

/** Trails and scenic routes: by type and country. */
export async function trails(type?: string | null, cc?: string | null) {
  const t = type ? TRAIL_TYPES.find((x) => x.slug === type || x.key === type) : null;
  if (type && !t) return null;
  const all = await queryRows<Row>(db(), sql`select ${COLS} from designations d where d.kind = 'trail' order by d.notability desc nulls last, d.name`);
  const typed = t ? all.filter((r) => r.category === t.key) : all;
  const rows = cc ? typed.filter((r) => r.cc === cc || r.ccs?.includes(cc)) : typed;
  return { type: t ? { key: t.key, slug: t.slug, title: t.title, blurb: t.blurb } : null, cc: cc ?? null, country: cc ? countryName(cc) : null,
    types: TRAIL_TYPES.map((x) => ({ key: x.key, slug: x.slug, title: x.title, blurb: x.blurb, n: all.filter((r) => r.category === x.key).length })),
    countries: byCountry(typed), total: rows.length, trails: rows.map(card),
    note: "Routes are drawn on OpenStreetMap: we keep only the relation's id and length, and link to the map." };
}

/** How far around a place its page looks for parks, heritage and trails (km). */
const AROUND: Record<string, number> = { region: 150, city: 40, neighbourhood: 8, street: 5, place: 25 };
/** A place's own designations (with UNESCO, Protected Planet and OpenStreetMap links) and what's designated around it. */
export async function forPlace(slugOrId: string) {
  const tail = slugOrId.match(/-(q\d+)$/i)?.[1]?.toUpperCase();
  const p = await queryOne<any>(db(), sql`select id, kind, name, cc, lat, lng from places where slug = ${slugOrId} or id = ${slugOrId} or id = ${tail ?? ""} order by (slug = ${slugOrId}) desc limit 1`);
  if (!p) return null;
  const own = await queryRows<Row>(db(), sql`select ${COLS} from designations d where d.place_id = ${p.id} order by d.kind`);
  const R = AROUND[p.kind] ?? null;
  let near: (Row & { km?: number })[] = [];
  if (p.kind === "country" && p.cc) near = await queryRows<Row>(db(), sql`select ${COLS} from designations d where (d.cc = ${p.cc} or ${p.cc} = any(d.ccs))
    order by d.notability desc nulls last, d.name limit 1500`);
  else if (R && p.lat != null && p.lng != null) {
    const dLat = R / 111, dLng = R / (111 * Math.max(0.1, Math.cos((p.lat * Math.PI) / 180)));
    near = (await queryRows<Row>(db(), sql`select ${COLS} from designations d where d.place_id <> ${p.id} and d.lat between ${p.lat - dLat} and ${p.lat + dLat}
      and d.lng between ${p.lng - dLng} and ${p.lng + dLng} limit 3000`)).map((d) => ({ ...d, km: km(p.lat, p.lng, d.lat!, d.lng!) })).filter((d) => d.km! <= R)
      .sort((a, b) => (b.notability ?? 0) - (a.notability ?? 0) || a.km! - b.km!);
  }
  const group = (kinds: Kind[]) => {
    const xs = [...new Map(near.filter((d) => kinds.includes(d.kind)).map((d) => [d.place_id, d])).values()];
    return { total: xs.length, places: xs.slice(0, 12).map((d) => ({ ...card(d), km: d.km != null ? Math.round(d.km) : undefined })) };
  };
  const ids = Object.fromEntries((await queryRows<{ scheme: string; value: string }>(db(), sql`select scheme, value from place_ids where place_id = ${p.id}
    and scheme in ('wdpa', 'osm_route', 'unesco_whs')`)).map((r) => [r.scheme, r.value]));
  return { place: { id: p.id, kind: p.kind, name: p.name, cc: p.cc }, radius_km: p.kind === "country" ? null : R,
    designations: own.map((d) => ({ ...card(d), ref: d.ref, criteria: d.meta?.criteria ?? null, parts: d.meta?.parts ?? null, type: d.meta?.type ?? null,
      system_key: d.kind === "park" ? d.category : undefined, wdpa: d.meta?.wdpa ?? ids.wdpa ?? null,
      protected_planet: d.kind === "park" && (d.meta?.wdpa ?? ids.wdpa) ? `https://www.protectedplanet.net/${d.meta?.wdpa ?? ids.wdpa}` : null,
      osm: d.kind === "trail" && d.meta?.osm ? `https://www.openstreetmap.org/relation/${d.meta.osm}` : null,
      waymarked: d.kind === "trail" && d.meta?.osm ? `https://hiking.waymarkedtrails.org/#route?id=${d.meta.osm}` : null,
      start: d.meta?.start ?? null, end: d.meta?.end ?? null })),
    former: await history({ placeId: p.id }),
    nearby: { heritage: group(["unesco", "tentative", "biosphere", "geopark"]), parks: group(["park"]), trails: group(["trail"]) } };
}

// ---------------------------------------------------------------------------------------------- your progress
/** Which designated places the member has been to (a check-in within the place's radius of its centre or any of its
 * points), and how far along each landing page's list they are. */
export async function progress(tx: Tx) {
  const near = gridOf(await myVenues(tx));
  const rows = await queryRows<Row>(db(), sql`select d.kind, d.place_id, d.category, d.cc, d.ccs, d.lat, d.lng, d.r, d.points, d.danger from designations d where d.lat is not null`);
  const visited = new Set<string>(), counts: Record<string, { visited: number; total: number }> = {};
  const add = (k: string, hit: boolean) => { const c = (counts[k] ??= { visited: 0, total: 0 }); c.total++; if (hit) c.visited++; };
  for (const d of rows) {
    const pts: number[][] = [[d.lat!, d.lng!], ...((d.points as number[][] | null) ?? [])];
    const hit = pts.some(([la, lo]) => near(la, lo, d.r).length > 0);
    if (hit) visited.add(d.place_id);
    if (d.kind === "unesco") { add(`heritage:${d.category ?? "unlisted"}`, hit); if (d.danger) add("heritage:danger", hit); }
    else if (d.kind === "park") { add(`park:${d.category}`, hit); if (d.cc) add(`parks:${d.cc}`, hit); }
    else if (d.kind === "trail") { add(`trail:${d.category}`, hit); add("trails", hit); }
    else add(`heritage:${d.kind}`, hit);
  }
  return { visited: [...visited], counts };
}
