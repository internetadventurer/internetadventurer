/**
 * The checkin explorer's filters and facets, the "Best of" roll-up, top saved places, and the on-the-fly downloads
 * (CSV / JSON / KML). Call inside withMember.
 */
import { memberCached } from "./cache.js";
import { SAVED_OR_LIKED } from "../fsq/lists.js";
import { sql, type SQL } from "drizzle-orm";
import { queryOne, queryRows, type Tx } from "../db/client.js";
import { kvGet } from "../db/kv.js";
import { BEST_MIN_RATING, BEST_MIN_SIGNALS, LIST_CAP, TOP_LIST_SIZE, TOP_MIN_RATING, WORLD_LIST_SIZE } from "../env.js";
import { categoryGroup, countryName, regionOf } from "../geo/taxonomy.js";
import { BEST_SQL, TOP_SQL } from "../sync/tasks.js";
import { ratingsOn } from "./switches.js";

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function toCsv(rows: Record<string, unknown>[], cols: string[]): string {
  const cell = (v: unknown) => {
    const s = v == null ? "" : typeof v === "boolean" ? (v ? "True" : "False") : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\r\n") + "\r\n";
}

// ------------------------------------------------------------------------------------------- KML pieces ---
export const KML_HEAD = (name: string) => '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document>'
  + `<name>${esc(name)}</name>`
  + '<Style id="visited"><IconStyle><color>ff3cb371</color><Icon><href>https://maps.google.com/mapfiles/kml/paddle/grn-circle.png</href></Icon></IconStyle></Style>'
  + '<Style id="togo"><IconStyle><color>ff3c14dc</color><Icon><href>https://maps.google.com/mapfiles/kml/paddle/red-circle.png</href></Icon></IconStyle></Style>'
  + '<Style id="checkin"><IconStyle><scale>0.6</scale><Icon><href>https://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href></Icon></IconStyle></Style>';

export function kmlPlacemark(r: Record<string, any>, style: string): string {
  const ext = Object.entries(r).filter(([k, v]) => !["Latitude", "Longitude", "Name"].includes(k) && v !== "" && v != null)
    .map(([k, v]) => `<Data name="${esc(k)}"><value>${esc(v)}</value></Data>`).join("");
  const desc = `${r.Category ?? ""} · ★${r.Rating ?? ""} (${r.Ratings ?? ""}) · ${r.Status ?? ""}<br/><a href="${r.Foursquare ?? ""}">Foursquare</a>`;
  return `<Placemark><name>${esc(r.Name)}</name><styleUrl>#${style}</styleUrl><description><![CDATA[${desc}]]></description>`
    + `<ExtendedData>${ext}</ExtendedData><Point><coordinates>${r.Longitude},${r.Latitude}</coordinates></Point></Placemark>`;
}

// ------------------------------------------------------------------------------------------ place rows ---
const PLACE_SQL = `select v.*, c.top_name,
  exists(select 1 from checkins k where k.venue_id = v.id) as visited,
  (select count(*) from checkins k where k.venue_id = v.id) as my_checkins,
  exists(select 1 from list_items li where li.venue_id = v.id and li.list_id in ${SAVED_OR_LIKED}) as saved,
  (select string_agg(l.name, ' | ') from list_items li join lists l on l.id = li.list_id
     where li.venue_id = v.id and l.kind in ('followed','created','best_of')) as on_lists
  from venues v left join categories c on c.id = v.category_id
  where v.is_private = 0 and v.lat is not null and coalesce(v.closed, 0) = 0`;

const placeRow = (v: any) => ({
  Name: v.name, Latitude: v.lat, Longitude: v.lng, Group: categoryGroup(v.category, v.top_name), Category: v.category ?? "",
  Rating: ratingsOn() ? v.rating ?? "" : "", Ratings: ratingsOn() ? v.rating_signals ?? "" : "", Price: ratingsOn() ? "$".repeat(v.price_tier ?? 0) : "",
  Status: v.visited ? "Visited" : "To go", "My checkins": v.my_checkins, Saved: v.saved ? "Yes" : "No",
  Address: v.address ?? "", City: v.city ?? "", Country: countryName(v.cc), Region: regionOf(v.cc), Website: v.url ?? "",
  Foursquare: `https://app.foursquare.com/v/${v.id}`, "On lists": v.on_lists ?? "", fsq_id: v.id });

export async function topSavedRows(tx: Tx, f: { region?: string; country?: string; group?: string; limit?: number } = {}) {
  const lid = await kvGet<string>(tx, "top_list_id");
  const onList = new Set(lid ? (await queryRows(tx, sql`select venue_id from list_items where list_id = ${lid}`)).map((r) => r.venue_id) : []);
  const ids = (await queryRows(tx, sql.raw(TOP_SQL))).map((r) => r.id as string);
  const byId = new Map((await queryRows(tx, sql`${sql.raw(PLACE_SQL)} and v.id = any(${sql.param(ids)})`)).map((v) => [v.id, v]));
  const out: any[] = [];
  for (const [i, vid] of ids.entries()) {
    const v = byId.get(vid);
    if (!v) continue;
    const r = placeRow(v);
    if ((f.region && r.Region !== f.region) || (f.country && r.Country !== f.country) || (f.group && r.Group !== f.group)) continue;
    out.push({ Rank: i + 1, ...r, "On Foursquare top-200 list": onList.has(vid) ? "Yes" : "No" });
    if (f.limit && out.length >= f.limit) break;
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ best of ---
const BEST_COLS = ["Rank", "World rank", "Name", "Category", "Group", "City", "Province", "State", "Macro", "Country", "Region",
  "Rating", "Ratings", "Score", "Price", "Status", "My checkins", "Saved", "On best-of list", "List", "Address", "Website",
  "Foursquare", "Latitude", "Longitude", "fsq_id"];

/** The member's ranked best places, cached per data/score/list version (the query scans every venue). */
export async function bestRows(tx: Tx): Promise<any[]> {
  const v = await queryOne(tx, sql`select current_setting('app.user_id', true) uid,
    (select string_agg(coalesce(k.v, ''), '.' order by k.k) from kv k where k.k in ('data_version', 'score_version', 'lists_index_run')) ver,
    (select count(*) from managed_lists) ml`);
  if (!v?.uid) return computeBestRows(tx);
  return memberCached(v.uid, `best_rows:${v.ver}:${v.ml}`, () => computeBestRows(tx), 600);
}

async function computeBestRows(tx: Tx): Promise<any[]> {
  const lists = new Map((await queryRows(tx, sql`select id, name, url from lists where kind = 'best_of'`)).map((r) => [r.id, r]));
  const world = new Map((await queryRows(tx, sql.raw(`select v.id from venues v where ${BEST_SQL} and v.lat is not null
    order by v.score desc nulls last, v.rating_signals desc, v.id`))).map((r, i) => [r.id, i + 1]));
  const rows = await queryRows(tx, sql.raw(`
    with vis as materialized (select venue_id, count(*) n, max(created_at) last from checkins group by venue_id),
         pub as materialized (select li.venue_id, min(m.key) key, min(li.list_id) list_id from list_items li
                              join managed_lists m on m.list_id = li.list_id and m.kind = 'best_of' group by li.venue_id)
    select v.id, v.name, v.lat, v.lng, v.address, v.city, v.state, v.cc, v.category, cat.top_name, v.rating, v.rating_signals,
           v.price_tier, v.url, va.macro, va.province, v.score score, coalesce(vis.n, 0) my_checkins, vis.last last_visit,
           pub.list_id best_list,
           exists(select 1 from list_items li where li.venue_id = v.id and li.list_id in ${SAVED_OR_LIKED}) saved
    from venues v left join categories cat on cat.id = v.category_id left join vis on vis.venue_id = v.id
      left join pub on pub.venue_id = v.id left join venue_areas va on va.venue_id = v.id
    where ${BEST_SQL} and v.lat is not null order by v.cc, score desc nulls last, v.rating_signals desc, v.id`));
  let rank = 0, prev: string | null = null;
  return rows.map((v) => {
    rank = v.cc === prev ? rank + 1 : 1;
    prev = v.cc;
    const lst = v.best_list ? lists.get(v.best_list) : null;
    return { Rank: rank, "World rank": world.get(v.id) ?? null, Score: v.score, Name: v.name, Province: v.province ?? "",
      Macro: v.macro ?? "", Category: v.category ?? "", Group: categoryGroup(v.category, v.top_name), City: v.city ?? "",
      State: v.state ?? "", Country: countryName(v.cc), cc: v.cc, Region: regionOf(v.cc), Rating: ratingsOn() ? v.rating : null,
      Ratings: ratingsOn() ? v.rating_signals : null, Price: ratingsOn() ? "$".repeat(v.price_tier ?? 0) : "", Status: v.my_checkins ? "Visited" : "To go",
      "My checkins": v.my_checkins, Saved: v.saved ? "Yes" : "No", "On best-of list": v.best_list ? "Yes" : "Pending",
      List: lst?.name ?? "", "List URL": lst?.url ?? "", Address: v.address ?? "", Website: v.url ?? "",
      Foursquare: `https://app.foursquare.com/v/${v.id}`, Latitude: v.lat, Longitude: v.lng, fsq_id: v.id };
  });
}

export function agg(rs: any[]) {
  const n = rs.length, vis = rs.filter((r) => r.Status === "Visited").length;
  return { places: n, visited: vis, to_go: n - vis, pct: n ? Math.round((1000 * vis) / n) / 10 : 0,
    saved: rs.filter((r) => r.Saved === "Yes").length, listed: rs.filter((r) => r["On best-of list"] === "Yes").length,
    avg_rating: n && ratingsOn() ? Math.round((100 * rs.reduce((s, r) => s + r.Rating, 0)) / n) / 100 : null,
    best_rating: n && ratingsOn() ? Math.max(...rs.map((r) => r.Rating)) : null };
}

const group = <T>(xs: T[], key: (x: T) => string) => {
  const m = new Map<string, T[]>();
  for (const x of xs) { const k = key(x); m.set(k, [...(m.get(k) ?? []), x]); }
  return m;
};

export async function bestSummary(tx: Tx, all: any[]) {
  const parts = new Map<string, any[]>();
  for (const b of await queryRows(tx, sql`select m.key, m.cc, m.region, m.province, m.list_id, m.title, m.item_count, l.url
      from managed_lists m left join lists l on l.id = m.list_id where m.kind = 'best_of' order by m.cc, m.title`))
    parts.set(b.cc, [...(parts.get(b.cc) ?? []), { key: b.key, id: b.list_id, name: b.title, url: b.url, region: b.region,
      province: b.province, items: b.item_count ?? 0, published: Boolean(b.list_id) }]);
  const countries = [...group(all, (r) => r.cc)].map(([cc, rs]) => {
    const groups = new Map<string, number>();
    for (const r of rs) groups.set(r.Group, (groups.get(r.Group) ?? 0) + 1);
    return { cc, country: rs[0].Country, region: rs[0].Region, ...agg(rs),
      lat: rs.reduce((s, r) => s + r.Latitude, 0) / rs.length, lng: rs.reduce((s, r) => s + r.Longitude, 0) / rs.length,
      top_group: [...groups].sort((a, b) => b[1] - a[1])[0][0], lists: parts.get(cc) ?? [] };
  }).sort((a, b) => b.places - a.places);
  const regions = [...group(all, (r) => r.Region)].map(([region, rs]) => ({ region, countries: new Set(rs.map((r) => r.cc)).size, ...agg(rs) }))
    .sort((a, b) => b.places - a.places);
  const topN = (await queryRows(tx, sql.raw(TOP_SQL))).length;
  const w = (await queryRows(tx, sql`select m.title, m.item_count, m.list_id, l.url from managed_lists m left join lists l on l.id = m.list_id
    where m.key = 'world'`))[0];
  const topLid = await kvGet<string>(tx, "top_list_id");
  const topList = topLid ? (await queryRows(tx, sql`select name, url, item_count from lists where id = ${topLid}`))[0] : null;
  const allParts = [...parts.values()].flat();
  return { total: agg(all), countries_n: countries.length, regions, countries, lists_n: allParts.length,
    lists_published: allParts.filter((x) => x.published).length, world: { size: WORLD_LIST_SIZE, list: w ?? null },
    rule: { min_rating: BEST_MIN_RATING, min_ratings: BEST_MIN_SIGNALS, list_cap: LIST_CAP },
    top: { places: topN, size: TOP_LIST_SIZE, min_rating: TOP_MIN_RATING, list: topList ?? null } };
}

export const bestCities = (rs: any[], limit = 40) => [...group(rs, (r) => `${r.City || "—"}\u0000${r.Country}`)]
  .map(([k, v]) => { const [city, country] = k.split("\u0000"); return { city, country, ...agg(v) }; })
  .sort((a, b) => b.places - a.places).slice(0, limit);
export const bestStates = (rs: any[]) => [...group(rs, (r) => r.State || "Unknown")]
  .map(([state, v]) => ({ state, cities: new Set(v.map((r) => r.City)).size, ...agg(v) })).sort((a, b) => b.places - a.places);
export const bestProvinces = (rs: any[]) => [...group(rs.filter((r) => r.Province), (r) => `${r.Province}\u0000${r.State}`)]
  .map(([k, v]) => { const [province, state] = k.split("\u0000"); return { province, state, ...agg(v) }; })
  .sort((a, b) => b.places - a.places);

export type BestFilter = Partial<Record<"region" | "cc" | "city" | "group" | "status" | "state" | "macro" | "province", string>>;
export const filterBest = (rs: any[], f: BestFilter) => rs.filter((r) => (!f.region || r.Region === f.region) && (!f.cc || r.cc === f.cc)
  && (!f.macro || r.Macro === f.macro) && (!f.province || r.Province === f.province)
  && (!f.state || (r.State || "Unknown") === f.state) && (!f.city || r.City === f.city) && (!f.group || r.Group === f.group)
  && (!f.status || r.Status === f.status));

export function renderBest(rs: any[], fmt: string, title: string): [string, string] {
  const cols = rs.some((r) => r["Google Maps"]) ? [...BEST_COLS, "Google Maps"] : BEST_COLS;
  if (fmt === "csv") return [toCsv(rs, cols), "text/csv"];
  if (fmt === "json") return [JSON.stringify(rs.map((r) => Object.fromEntries(cols.map((k) => [k, r[k] ?? null]))), null, 1), "application/json"];
  if (fmt === "geojson") return [toGeojson(rs.map((r) => Object.fromEntries(["Latitude", "Longitude", ...cols].map((k) => [k, r[k] ?? null]))), title), "application/geo+json"];
  if (fmt === "kml") return [KML_HEAD(title) + rs.map((r) => kmlPlacemark({ ...r, Name: `#${r.Rank} ${r.Name}`, "On lists": r.List },
    r.Status === "Visited" ? "visited" : "togo")).join("") + "</Document></kml>", "application/vnd.google-earth.kml+xml"];
  throw new Error(fmt);
}

// -------------------------------------------------------------------------------------- checkin explorer ---
/** Hierarchy: region → country (cc) → state → city. Facets: year, place-type group, category, chain, venue.
 * "chain" = a venue name at 2+ distinct venues in the current scope. */
type Filters = { region: string; cc: string; state: string; city: string; year: string; group: string; category: string;
  chain: string; venue: string; q: string };
const FILTER_KEYS = ["region", "cc", "state", "city", "year", "group", "category", "chain", "venue", "q"] as const;
export const filters = (p: Record<string, string | undefined>): Filters =>
  Object.fromEntries(FILTER_KEYS.map((k) => [k, p[k] ?? ""])) as Filters;
export const level = (f: Filters) => f.city ? "city" : f.state ? "state" : f.cc ? "country" : f.region ? "region" : "world";

const FROM = sql.raw(`from checkins k join venues v on v.id = k.venue_id left join categories cat on cat.id = v.category_id`);
const YEAR = sql.raw(`to_char(to_timestamp(k.created_at) at time zone 'UTC', 'YYYY')`);

/** WHERE clause for the filters, optionally leaving some facets out (used for facet option lists). */
export async function where(tx: Tx, f: Filters, skip: string[] = []): Promise<SQL> {
  if (f.cc && !f.region) f.region = regionOf(f.cc);
  const w: SQL[] = [sql`true`];
  if (f.region && !f.cc && !skip.includes("region")) {
    const ccs = (await queryRows(tx, sql`select distinct cc from venues where cc is not null`)).map((r) => r.cc).filter((cc) => regionOf(cc) === f.region);
    w.push(sql`v.cc = any(${sql.param(ccs)})`);
  }
  if (f.cc && !skip.includes("cc")) w.push(sql`v.cc = ${f.cc}`);
  if (f.state && !skip.includes("state")) w.push(sql`coalesce(v.state, '') = ${f.state === "(none)" ? "" : f.state}`);
  if (f.city && !skip.includes("city")) w.push(sql`coalesce(v.city, '') = ${f.city === "(none)" ? "" : f.city}`);
  if (f.year && !skip.includes("year")) w.push(sql`${YEAR} = ${f.year}`);
  if (f.category && !skip.includes("category")) w.push(sql`v.category = ${f.category}`);
  if (f.chain && !skip.includes("chain")) w.push(sql`v.name = ${f.chain}`);
  if (f.venue && !skip.includes("venue")) w.push(sql`v.id = ${f.venue}`);
  if (f.q && !skip.includes("q")) w.push(sql`v.name ilike ${`%${f.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`}`);
  if (f.group && !skip.includes("group")) {
    const cats = [...new Set((await queryRows(tx, sql`select distinct v.category, cat.top_name from venues v
      left join categories cat on cat.id = v.category_id where v.category is not null`))
      .filter((r) => categoryGroup(r.category, r.top_name) === f.group).map((r) => r.category))].sort();
    w.push(sql`v.category = any(${sql.param(cats)})`);
  }
  return sql.join(w, sql` and `);
}

export async function facetOptions(tx: Tx, f: Filters) {
  const opts = async (expr: string, skip: string[], limit = 400) =>
    queryRows(tx, sql`select ${sql.raw(expr)} key, count(*) n ${FROM} where ${await where(tx, { ...f }, skip)}
      group by key order by n desc limit ${limit}`);
  const out: Record<string, any[]> = {
    year: (await opts(`to_char(to_timestamp(k.created_at) at time zone 'UTC', 'YYYY')`, ["year"]))
      .sort((a, b) => String(b.key ?? "").localeCompare(String(a.key ?? ""))),
    category: await opts("v.category", ["category", "group"]), chain: [], country: [], state: [], city: [] };
  out.chain = await queryRows(tx, sql`select v.name key, count(*) n, count(distinct v.id) locations ${FROM}
    where ${await where(tx, { ...f }, ["chain", "venue", "q"])} group by v.name having count(distinct v.id) >= 2
    order by n desc limit 300`);
  const lvl = level(f);
  if (lvl === "world" || lvl === "region") out.country = await opts("v.cc", ["cc", "state", "city"]);
  if (["country", "state", "city"].includes(lvl) && f.cc) out.state = await opts("coalesce(v.state, '')", ["state", "city"]);
  if (lvl === "state" || lvl === "city" || (f.cc && f.state)) out.city = await opts("coalesce(v.city, '')", ["city"]);
  return out;
}

export const EXPORT_COLS = ["checkin_id", "utc_time", "local_time", "year", "venue_id", "venue", "category", "type_group",
  "address", "city", "state", "country", "cc", "region", "lat", "lng", "rating", "private", "shout", "foursquare_url"];

export async function checkinRows(tx: Tx, f: Filters, limit?: number) {
  const rs = await queryRows(tx, sql`select k.id, k.created_at, k.tz_offset, k.shout, v.id vid, v.name, v.category, cat.top_name,
      v.address, v.city, v.state, v.cc, v.lat, v.lng, v.rating, v.is_private ${FROM} where ${await where(tx, f)}
    order by k.created_at ${limit ? sql`limit ${Math.trunc(limit)}` : sql``}`);
  return rs.map((r) => {
    const utc = new Date(r.created_at * 1000), loc = new Date((r.created_at + (r.tz_offset ?? 0) * 60) * 1000);
    return { checkin_id: r.id, utc_time: `${utc.toISOString().slice(0, 19)}Z`,
      local_time: `${loc.toISOString().slice(0, 10)} ${loc.toISOString().slice(11, 16)}`, year: utc.getUTCFullYear(),
      venue_id: r.vid, venue: r.name, category: r.category, type_group: categoryGroup(r.category, r.top_name), address: r.address,
      city: r.city, state: r.state, country: countryName(r.cc), cc: r.cc, region: regionOf(r.cc), lat: r.lat, lng: r.lng,
      rating: ratingsOn() ? r.rating : null, private: Boolean(r.is_private), shout: r.shout, foursquare_url: `https://app.foursquare.com/v/${r.vid}` };
  });
}

export const checkinsJson = (rs: any[], f: Filters) =>
  JSON.stringify({ filters: Object.fromEntries(Object.entries(f).filter(([, v]) => v)), count: rs.length, checkins: rs }, null, 1);

export function checkinsKml(rs: any[], title: string): string {
  const folders = new Map<string, string[]>();
  for (const r of rs) {
    if (r.lat == null) continue;
    const desc = esc(`${r.category ?? ""} · ${r.city ?? ""}, ${r.country} · ${r.local_time}${r.shout ? ` — ${r.shout}` : ""}`);
    const ext = ["venue_id", "category", "type_group", "city", "state", "country", "rating"].filter((k) => r[k] != null && r[k] !== "")
      .map((k) => `<Data name="${k}"><value>${esc(r[k])}</value></Data>`).join("");
    const y = String(r.year);
    folders.set(y, [...(folders.get(y) ?? []), `<Placemark><name>${esc(r.venue ?? "")}</name><TimeStamp><when>${r.utc_time}</when></TimeStamp>`
      + `<description>${desc}</description><ExtendedData>${ext}</ExtendedData><Point><coordinates>${r.lng},${r.lat}</coordinates></Point></Placemark>`]);
  }
  return '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document>' + `<name>${esc(title)}</name>`
    + [...folders.keys()].sort().map((y) => `<Folder><name>${y} (${folders.get(y)!.length})</name>${folders.get(y)!.join("")}</Folder>`).join("")
    + "</Document></kml>";
}

export function checkinsFilename(f: Filters): string {
  const slug = [f.region, f.cc ? countryName(f.cc) : "", f.state, f.city, f.year, f.group, f.category, f.chain, f.q]
    .filter((b) => b && b !== "(none)").join("-") || "all";
  return `checkins-${slug.replace(/[^\p{L}\p{N}_-]/gu, "_").slice(0, 120)}`;
}

// ---------------------------------------------------------------------------------------------- GeoJSON ---
/** Rows as a GeoJSON FeatureCollection: a Point per row (rows without coordinates are left out), the rest as properties. */
export function toGeojson(rows: Record<string, any>[], name: string, lat = "Latitude", lng = "Longitude"): string {
  const features = rows.filter((r) => r[lat] != null && r[lng] != null).map((r) => {
    const { [lat]: y, [lng]: x, ...props } = r;
    return { type: "Feature", geometry: { type: "Point", coordinates: [Number(x), Number(y)] }, properties: props };
  });
  return JSON.stringify({ type: "FeatureCollection", name, features }, null, 1);
}

/** Add a "Google Maps" link to each place row (exact place when resolved, else a search near the place). */
export async function withGmaps<T extends Record<string, any>>(rows: T[], idKey: string, nameKey: string, lat: string, lng: string) {
  const { knownIds, mapsUrl } = await import("./gmaps.js");
  const ids = await knownIds([...new Set(rows.map((r) => r[idKey]).filter(Boolean))]);
  return rows.map((r) => ({ ...r, "Google Maps": mapsUrl(String(r[nameKey] ?? ""), r[lat], r[lng], ids.get(r[idKey])) }));
}

/** Any list of places (rows with Name, Latitude, Longitude…) in any format; "Visited" rows get the green pin in KML. */
export function renderPlaces(rows: Record<string, any>[], fmt: string, title: string): [string, string] {
  if (fmt === "csv") return [toCsv(rows, rows.length ? Object.keys(rows[0]) : ["Name"]), "text/csv"];
  if (fmt === "json") return [JSON.stringify({ title, count: rows.length, places: rows }, null, 1), "application/json"];
  if (fmt === "geojson") return [toGeojson(rows, title), "application/geo+json"];
  if (fmt === "gpx") return [toGpx(rows, title), "application/gpx+xml"];
  if (fmt === "kml") return [KML_HEAD(title) + rows.filter((r) => r.Latitude != null).map((r) => kmlPlacemark(r, r.Status === "Visited" ? "visited" : "togo")).join("")
    + "</Document></kml>", "application/vnd.google-earth.kml+xml"];
  throw new Error(fmt);
}

const gpxEsc = (v: unknown) => String(v ?? "").replace(/[<>&"]/g, (ch) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[ch]!);
/** Places as GPX 1.1: every place a waypoint and, when the rows carry a Day (a planned trip), each day a route in order. */
function toGpx(rows: Record<string, any>[], title: string): string {
  const located = rows.filter((r) => r.Latitude != null && r.Longitude != null);
  const pt = (tag: string, r: Record<string, any>) => `<${tag} lat="${Number(r.Latitude).toFixed(6)}" lon="${Number(r.Longitude).toFixed(6)}"><name>${gpxEsc(r.Name)}</name>`
    + `${r.Note ? `<desc>${gpxEsc(r.Note)}</desc>` : ""}${r["Google Maps"] ? `<link href="${gpxEsc(r["Google Maps"])}"/>` : ""}${r.Kind ? `<type>${gpxEsc(r.Kind)}</type>` : ""}</${tag}>`;
  const days = [...new Set(located.map((r) => r.Day).filter((d) => typeof d === "number" && d > 0))].sort((a, b) => a - b);
  const routes = days.map((d) => `<rte><name>${gpxEsc(`${title}: day ${d}${located.find((r) => r.Day === d)?.Date ? ` (${located.find((r) => r.Day === d)!.Date})` : ""}`)}</name>`
    + located.filter((r) => r.Day === d).map((r) => pt("rtept", r)).join("") + "</rte>");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Internet Adventurer" xmlns="http://www.topografix.com/GPX/1/1">`
    + `<metadata><name>${gpxEsc(title)}</name></metadata>${located.map((r) => pt("wpt", r)).join("")}${routes.join("")}</gpx>\n`;
}
