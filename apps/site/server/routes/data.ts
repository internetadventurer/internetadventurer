/** A member's own data API (checkins, places, best-of, atlas, lists, trips, photos) and its downloads. Every
 * handler runs in withMember, so it can only ever read the signed-in member's rows. */
import * as paid from "../features/paidplaces.js";
import * as fsqos from "../features/fsqos.js";
import * as collections from "../features/collections.js";
import { memberCached } from "../features/cache.js";
import * as social from "../features/social.js";
import { SAVED_OR_LIKED } from "../fsq/lists.js";
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { db, queryOne, queryRows, withMember, type Tx } from "../db/client.js";
import { kvGet, nowInt } from "../db/kv.js";
import { rateSnapshot } from "../fsq/client.js";
import { MIN_RATING_SIGNALS, MAP_MIN_RATING, TOP_MIN_RATING, TOP_MIN_SCORE } from "../env.js";
import * as atlas from "../features/atlas.js";
import * as ex from "../features/exports.js";
import { cachedGlobe, cachedOverview, cachedStatus } from "../features/snapshots.js";
import { categoryGroup, countryName, regionOf } from "../geo/taxonomy.js";
import { BEST_SQL, TOP_SQL } from "../sync/tasks.js";
import type { Env } from "./types.js";
import * as tastes from "../features/tastes.js";
import { member, visitsFor } from "./helpers.js";
import { download, exportRoute, fmtOf } from "./downloads.js";
import * as countrydays from "../features/countrydays.js";
import * as atlasHome from "../features/atlas-home.js";
import * as toplists from "../features/toplists.js";
import { discoveryOn, friendsOn, unrate } from "../features/switches.js";

const tally = <T>(xs: T[]) => { const m = new Map<T, number>(); for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); };

/** Top place: a strong rating, or a strong favorites score (ratings need paid venue details). */
const isTop = (r: any) => ((r.rating ?? 0) >= TOP_MIN_RATING && (r.rating_signals ?? 0) > MIN_RATING_SIGNALS)
  || (r.score ?? 0) >= TOP_MIN_SCORE;
/** Heat weight: rating above 7 (squared) × how established, else how far the favorites score clears the bar. */
const placeWeight = (r: any) => r.rating != null ? Math.max(0, r.rating - 7) ** 2 * Math.log10(1 + (r.rating_signals ?? 0))
  : Math.max(0, (r.score ?? 0) - 3) ** 1.5;

export function dataRoutes() {
  const app = new Hono<Env>();

  // Conditional GETs for read-only data views: the version is the member's data_version (bumped when synced data
  // changes, including real-time pushes) plus their last sync pass, so an unchanged dashboard costs one kv read
  // and a 304 instead of re-running its queries.
  const VERSIONED = /^\/api\/v1\/(overview|friends|places\/breakdown|globe|checkins(\/geo)?|places(\/geo)?|explore\/hotspots|top|best(\/places)?|leaderboard|atlas(\/[A-Z]{2}(\/shapes)?)?)$/;
  app.use("/api/*", async (c, next) => {
    if (c.req.method !== "GET" || !VERSIONED.test(c.req.path) || !c.get("user")) return next();
    const u = c.get("user");
    const ver = await withMember(u.id, (tx) => kvGet(tx, "data_version", 0));
    const tag = `W/"${createHash("sha1").update(`${u.id}|${ver}|${u.lastTick ?? 0}|${c.req.url}`).digest("base64url").slice(0, 22)}"`;
    if (c.req.header("if-none-match") === tag) return c.body(null, 304, { ETag: tag, "Cache-Control": "private, no-cache" });
    await next();
    if (c.res.status === 200) { c.res.headers.set("ETag", tag); c.res.headers.set("Cache-Control", "private, no-cache"); }
  });

  // ---------------------------------------------------------------------------- status + overview snapshots
  app.get("/api/v1/status", (c) => member(c, async (tx) => {
    const u = c.get("user"), snap = await cachedStatus(tx);
    return c.json({ engine: { state: u.syncState ?? "idle", message: u.syncMessage ?? "" }, sync: snap.sync,
      totals: snap.totals ?? {}, profile: snap.profile, snapshot_at: snap.at ?? null,
      data_version: (await kvGet<number>(tx, "data_version", 0)) ?? 0 });   // the SPA refetches its views when this moves
  }));
  // derived views: computed once per data version (the sync bumps it), then served from the runtime cache
  const versioned = async <T>(c: any, tx: Tx, name: string, fn: () => Promise<T>) =>
    memberCached(c.get("user").id, `${name}:${await kvGet(tx, "data_version", 0)}`, fn, 3600);
  app.get("/api/v1/friends", (c) => {
    if (!friendsOn()) throw new HTTPException(404, { message: "The Foursquare friend graph is switched off. Circles, where friends opt in themselves, are coming." });
    return member(c, async (tx) => c.json(await versioned(c, tx, "friends", () => social.friends(tx))));
  });
  app.get("/api/v1/places/breakdown", (c) => member(c, async (tx) => c.json(await versioned(c, tx, "breakdown", () => social.breakdown(tx)))));
  app.get("/api/v1/overview", (c) => member(c, async (tx) => c.json(await cachedOverview(tx))));
  // a ranked list in pages of up to 100, to the top 2,000 (features/toplists.ts): ?offset=0&limit=100
  app.get("/api/v1/top/:kind", (c) => {
    const kind = c.req.param("kind") as toplists.TopKind;
    if (!toplists.TOP_KINDS.includes(kind)) throw new HTTPException(404, { message: `No list called ${kind}. Lists: ${toplists.TOP_KINDS.join(", ")}.` });
    return member(c, async (tx) => c.json(await toplists.topList(tx, kind, Number(c.req.query("offset") ?? 0) || 0, Math.min(100, Number(c.req.query("limit") ?? 100) || 100))));
  });
  // the signed-in home: the member's own latest city, so never cached or shared (features/atlas-home.ts)
  app.get("/api/v1/atlas/home", async (c) => { c.header("Cache-Control", "private, no-store"); return c.json(await atlasHome.home(c.get("user").id)); });
  app.get("/api/v1/globe", (c) => member(c, async (tx) => c.json({ countries: await cachedGlobe(tx) })));

  // ------------------------------------------------------------------------------------- checkin explorer
  const FROM = sql.raw(`from checkins k join venues v on v.id = k.venue_id left join categories cat on cat.id = v.category_id`);
  app.get("/api/v1/checkins", (c) => member(c, async (tx) => {
    const f = ex.filters(c.req.query());
    const w = await ex.where(tx, f);
    const base = sql`${FROM} where ${w}`;
    const agg = await queryOne(tx, sql`select count(*) checkins, count(distinct v.id) venues, count(distinct v.cc) countries,
      count(distinct v.cc || '|' || coalesce(v.state, '')) states, count(distinct v.cc || '|' || coalesce(v.city, '')) cities,
      min(k.created_at) first, max(k.created_at) last,
      count(distinct to_char(to_timestamp(k.created_at) at time zone 'UTC', 'YYYY')) years,
      count(distinct to_char(to_timestamp(k.created_at) at time zone 'UTC', 'YYYY-MM-DD')) days ${base}`);
    const groups = new Map<string, number>();
    for (const r of await queryRows(tx, sql`select v.category, cat.top_name, count(*) n ${FROM} where ${await ex.where(tx, { ...f }, ["group", "category"])}
        group by v.category, cat.top_name`)) {
      const g = categoryGroup(r.category, r.top_name);
      groups.set(g, (groups.get(g) ?? 0) + r.n);
    }
    const cats = await queryRows(tx, sql`select v.category, count(*) n, count(distinct v.id) venues ${base} group by v.category order by n desc limit 100`);
    const lvl = ex.level(f);
    const stat = sql.raw(`count(*) n, count(distinct v.id) venues, count(distinct coalesce(v.city, '')) cities,
      count(distinct coalesce(v.state, '')) states, min(k.created_at) first, max(k.created_at) last, avg(v.lat) lat, avg(v.lng) lng`);
    let children: any[] = [];
    if (lvl === "world" || lvl === "region") {
      const rs = await queryRows(tx, sql`select v.cc key, ${stat} ${base} group by v.cc`);
      if (lvl === "world") {
        const by = new Map<string, any>();
        for (const r of rs) {
          const d = by.get(regionOf(r.key)) ?? { n: 0, venues: 0, cities: 0, sub: 0, first: null, last: null };
          d.n += r.n; d.venues += r.venues; d.cities += r.cities; d.sub += 1;
          d.first = d.first && r.first ? Math.min(d.first, r.first) : d.first ?? r.first;
          d.last = d.last && r.last ? Math.max(d.last, r.last) : d.last ?? r.last;
          by.set(regionOf(r.key), d);
        }
        children = [...by].map(([k, d]) => ({ name: k, param: { region: k }, sub_label: "countries", ...d }));
      } else children = rs.map((r) => ({ name: countryName(r.key), param: { cc: r.key }, n: r.n, venues: r.venues, cities: r.cities,
        sub: r.states, sub_label: "states", first: r.first, last: r.last }));
    } else if (lvl === "country") {
      children = (await queryRows(tx, sql`select coalesce(v.state, '') key, ${stat} ${base} group by coalesce(v.state, '')`)).map((r) => ({
        name: r.key || "(no state)", param: { state: r.key || "(none)" }, n: r.n, venues: r.venues, cities: r.cities, sub: r.cities,
        sub_label: "cities", first: r.first, last: r.last }));
    } else if (lvl === "state") {
      children = (await queryRows(tx, sql`select coalesce(v.city, '') key, ${stat} ${base} group by coalesce(v.city, '')`)).map((r) => ({
        name: r.key || "(no city)", param: { city: r.key || "(none)" }, n: r.n, venues: r.venues, cities: 1, sub: r.venues,
        sub_label: "places", first: r.first, last: r.last }));
    }
    children.sort((a, b) => b.n - a.n);
    const totalN = children.reduce((s, d) => s + d.n, 0) || 1;
    for (const d of children) d.share = Math.round((1000 * d.n) / totalN) / 10;
    const top = (await queryRows(tx, sql`select v.id, min(v.name) name, min(v.category) category, min(v.city) city, min(v.state) state,
        min(v.cc) cc, max(v.rating) rating, count(*) n, min(k.created_at) first, max(k.created_at) last ${base}
        group by v.id order by n desc, v.id limit 200`)).map((r) => ({ ...r, country: countryName(r.cc) }));
    const years = await queryRows(tx, sql`select to_char(to_timestamp(k.created_at) at time zone 'UTC', 'YYYY') y, count(*) n,
      count(distinct v.id) venues, count(distinct v.cc) countries, count(distinct v.cc || '|' || coalesce(v.city, '')) cities
      ${FROM} where ${await ex.where(tx, { ...f }, ["year"])} group by y order by y`);
    const months = f.year ? await queryRows(tx, sql`select to_char(to_timestamp(k.created_at) at time zone 'UTC', 'MM') m, count(*) n
      ${base} group by m order by m`) : [];
    const crumbs: any[] = [{ name: "World", param: { region: "", cc: "", state: "", city: "" } }];
    if (f.region) crumbs.push({ name: f.region, param: { region: f.region, cc: "", state: "", city: "" } });
    if (f.cc) crumbs.push({ name: countryName(f.cc), param: { cc: f.cc, state: "", city: "" } });
    if (f.state) crumbs.push({ name: f.state, param: { state: f.state, city: "" } });
    if (f.city) crumbs.push({ name: f.city, param: { city: f.city } });
    const facets = await ex.facetOptions(tx, f);
    for (const o of facets.country) o.name = countryName(o.key);
    const venueName = f.venue ? (await queryOne(tx, sql`select name from venues where id = ${f.venue}`))?.name ?? "" : "";
    return c.json({ filters: f, level: lvl, agg, children,
      child_label: ({ world: "Region", region: "Country", country: "State / province", state: "City", city: null } as any)[lvl],
      groups: [...groups].sort((a, b) => b[1] - a[1]), categories: cats, top, years, months, crumbs, facets, venue_name: venueName });
  }));

  app.get("/api/v1/checkins/geo", (c) => member(c, async (tx) => {
    const f = ex.filters(c.req.query());
    const limit = Math.min(30000, Number(c.req.query("limit") ?? 30000));
    const rs = await queryRows(tx, sql`select v.id, min(v.name) name, min(v.lat) lat, min(v.lng) lng, min(v.category) category,
      min(v.city) city, min(v.is_private) is_private, count(*) n ${FROM} where ${await ex.where(tx, f)} and v.lat is not null
      group by v.id order by n desc limit ${limit}`);
    // compact: one array per place, coordinates in 1e-5 degrees, categories and cities as indexes into shared tables
    // (a fraction of a GeoJSON FeatureCollection; the client expands it with expandGeo)
    const dict = () => { const m = new Map<string, number>(); return { m, at: (s: string | null) => {
      const k = s ?? ""; let i = m.get(k); if (i == null) m.set(k, (i = m.size)); return i; } }; };
    const cats = dict(), cities = dict();
    const rows = rs.map((r) => [Math.round(r.lng * 1e5), Math.round(r.lat * 1e5), Number(r.n), r.is_private ? 1 : 0,
      cats.at(r.category), cities.at(r.city), r.id, r.name]);
    return c.json({ format: "places-v1", categories: [...cats.m.keys()], cities: [...cities.m.keys()], rows });
  }));

  app.get(exportRoute("checkins", "csv|json|geojson|kml"), (c) => member(c, async (tx) => {
    const f = ex.filters(c.req.query()), fmt = fmtOf(c), name = ex.checkinsFilename(f);
    const rs = await ex.withGmaps(await ex.checkinRows(tx, f), "venue_id", "venue", "lat", "lng");
    const [body, type] = fmt === "csv" ? [ex.toCsv(rs, [...ex.EXPORT_COLS, "Google Maps"]), "text/csv"] : fmt === "json" ? [ex.checkinsJson(rs, f), "application/json"]
      : fmt === "geojson" ? [ex.toGeojson(rs, name, "lat", "lng"), "application/geo+json"]
      : [ex.checkinsKml(rs, name), "application/vnd.google-earth.kml+xml"];
    return download(c, body, type, `${name}.${fmt}`);
  }));

  // ------------------------------------------- Foursquare Open Source Places (the whole world, read from the bucket)
  app.get("/api/v1/places/open/categories", async (c) => c.json(await fsqos.categories(), 200, { "Cache-Control": "private, max-age=3600" }));
  app.get("/api/v1/places/open/near", async (c) => {
    const q = c.req.query();
    return c.json(await fsqos.near({ country: q.country ?? "", lat: Number(q.lat), lng: Number(q.lng),
      radius: q.radius ? Number(q.radius) : undefined, limit: q.limit ? Number(q.limit) : undefined, closed: q.closed === "1" }));
  });
  app.get("/api/v1/places/open/:id", async (c) => c.json(await fsqos.place(c.req.param("id")), 200, { "Cache-Control": "private, max-age=3600" }));

  // ------------------------------------------------------------------------------- saved places, top, best
  app.get("/api/v1/places", (c) => member(c, async (tx) => {
    const rs = unrate(await queryRows(tx, sql`select v.cc, v.category, cat.top_name, v.rating, v.rating_signals, v.score,
        exists(select 1 from checkins k where k.venue_id = v.id) visited
      from venues v left join categories cat on cat.id = v.category_id
      where v.is_private = 0 and v.id in (select venue_id from list_items where list_id in ${sql.raw(SAVED_OR_LIKED)})`));
    const by: Record<string, Map<string, any>> = { region: new Map(), country: new Map(), group: new Map() };
    for (const r of rs) {
      const top = ((r.rating ?? 0) >= MAP_MIN_RATING && (r.rating_signals ?? 0) > MIN_RATING_SIGNALS) || (r.score ?? 0) >= TOP_MIN_SCORE;
      for (const [k, v] of [["region", regionOf(r.cc)], ["country", r.cc], ["group", categoryGroup(r.category, r.top_name)]]) {
        const d = by[k].get(v) ?? { total: 0, visited: 0, top: 0 };
        d.total++; d.visited += r.visited ? 1 : 0; d.top += top ? 1 : 0;
        by[k].set(v, d);
      }
    }
    const lst = (m: Map<string, any>, name = (k: string) => k) => [...m].map(([key, v]) => ({ key, name: name(key), ...v }))
      .sort((a, b) => b.total - a.total);
    return c.json({ total: rs.length, visited: rs.filter((r) => r.visited).length, regions: lst(by.region),
      countries: lst(by.country, countryName), groups: lst(by.group) });
  }));

  app.get("/api/v1/places/geo", (c) => member(c, async (tx) => {
    const scope = c.req.query("scope") ?? "saved";
    const where = scope === "top" ? sql`v.id in (select id from (${sql.raw(TOP_SQL)}) t)`
      : scope === "best" ? sql.raw(BEST_SQL)
      : sql`v.is_private = 0 and v.id in (select venue_id from list_items where list_id in ${sql.raw(SAVED_OR_LIKED)})`;
    const rs = unrate(await queryRows(tx, sql`select v.id, v.name, v.lat, v.lng, v.rating, v.rating_signals, v.score, v.category, v.city, v.cc, cat.top_name,
      exists(select 1 from checkins k where k.venue_id = v.id) visited from venues v left join categories cat on cat.id = v.category_id
      where ${where} and v.lat is not null limit 100000`));
    return c.json({ type: "FeatureCollection", features: rs.map((r) => {
      const rating = r.rating ?? 0, sig = r.rating_signals ?? 0;
      return { type: "Feature", geometry: { type: "Point", coordinates: [Math.round(r.lng * 1e5) / 1e5, Math.round(r.lat * 1e5) / 1e5] },
        properties: { id: r.id, name: r.name, rating, ratings: sig, category: r.category ?? "", group: categoryGroup(r.category, r.top_name),
          city: r.city ?? "", cc: r.cc ?? "", country: r.cc ? countryName(r.cc) : "", visited: r.visited,
          score: r.score ?? 0, top: Number(isTop(r)), w: Math.round(placeWeight(r) * 1000) / 1000 } };
    }) });
  }));

  app.get("/api/v1/explore/hotspots", (c) => member(c, async (tx) => {
    const limit = Number(c.req.query("limit") ?? 60);
    const rs = unrate(await queryRows(tx, sql`select v.cc, v.city, v.lat, v.lng, v.rating, v.rating_signals, v.score,
        exists(select 1 from checkins k where k.venue_id = v.id) visited
      from venues v where v.is_private = 0 and v.city is not null and v.lat is not null
        and v.id in (select venue_id from list_items where list_id in ${sql.raw(SAVED_OR_LIKED)})`));
    const agg = new Map<string, any>();
    for (const r of rs) {
      const k = `${r.cc}\u0000${r.city}`;
      const d = agg.get(k) ?? { cc: r.cc, city: r.city, saved: 0, visited: 0, to_go: 0, top_to_go: 0, score: 0, lat: 0, lng: 0, rsum: 0, rn: 0 };
      agg.set(k, d);
      d.saved++; d.lat += r.lat; d.lng += r.lng;
      if (r.visited) { d.visited++; continue; }
      const rating = r.rating ?? 0;
      d.to_go++; d.top_to_go += Number(isTop(r));
      d.score += placeWeight(r);
      if (rating) { d.rsum += rating; d.rn++; }
    }
    const cities = [...agg.values()].filter((d) => d.to_go).map((d) => ({ cc: d.cc, city: d.city, country: countryName(d.cc),
      region: regionOf(d.cc), saved: d.saved, visited: d.visited, to_go: d.to_go, top_to_go: d.top_to_go,
      avg_rating: d.rn ? Math.round((100 * d.rsum) / d.rn) / 100 : null, score: Math.round(d.score * 10) / 10,
      done_pct: Math.round((1000 * d.visited) / d.saved) / 10, lat: d.lat / d.saved, lng: d.lng / d.saved }))
      .sort((a, b) => b.score - a.score);
    const countries = new Map<string, any>();
    for (const h of cities) {
      const x = countries.get(h.cc) ?? { cc: h.cc, country: h.country, region: h.region, to_go: 0, top_to_go: 0, score: 0, cities: 0 };
      x.to_go += h.to_go; x.top_to_go += h.top_to_go; x.score += h.score; x.cities++;
      countries.set(h.cc, x);
    }
    const clist = [...countries.values()].sort((a, b) => b.score - a.score).map((x) => ({ ...x, score: Math.round(x.score * 10) / 10 }));
    return c.json({ cities: cities.slice(0, limit), countries: clist.slice(0, limit) });
  }));

  app.get("/api/v1/top", (c) => member(c, async (tx) => {
    const { region = "", country = "", group = "" } = c.req.query();
    const all = await ex.topSavedRows(tx);
    const rs = all.filter((r) => (!region || r.Region === region) && (!country || r.Country === country) && (!group || r.Group === group));
    const lid = await kvGet<string>(tx, "top_list_id");
    const lst = lid ? await queryOne(tx, sql`select id, name, description, owner, kind, item_count, url, synced_run, synced_at from lists where id = ${lid}`) : null;
    const keys = ["Rank", "Name", "Category", "Group", "City", "Country", "Region", "Rating", "Ratings", "Price", "Status", "Foursquare",
      "Latitude", "Longitude", "fsq_id", "On Foursquare top-200 list"];
    return c.json({ rows: rs.map((r) => Object.fromEntries(keys.map((k) => [k, r[k]]))), total: rs.length,
      visited: rs.filter((r) => r.Status === "Visited").length, list: lst ?? null,
      facets: { region: tally(all.map((r) => r.Region)), country: tally(all.map((r) => r.Country)), group: tally(all.map((r) => r.Group)) } });
  }));

  app.get(exportRoute("top", "csv|json|geojson|kml"), (c) => member(c, async (tx) => {
    const { region = "", country = "", group = "" } = c.req.query();
    const fmt = fmtOf(c);
    const rs = await ex.withGmaps(await ex.topSavedRows(tx, { region, country, group }), "fsq_id", "Name", "Latitude", "Longitude");
    const name = `top-saved-places${[region, country, group].filter(Boolean).map((x) => `-${x}`).join("")}`.replace(/ /g, "_");
    const [body, type] = fmt === "csv" ? [ex.toCsv(rs, rs.length ? Object.keys(rs[0]) : ["Rank"]), "text/csv"]
      : fmt === "json" ? [JSON.stringify(rs, null, 1), "application/json"]
      : fmt === "geojson" ? [ex.toGeojson(rs, name), "application/geo+json"]
      : [ex.KML_HEAD("Top saved places worldwide") + rs.map((r) => ex.kmlPlacemark({ ...r, Name: `#${r.Rank} ${r.Name}` },
          r.Status === "Visited" ? "visited" : "togo")).join("") + "</Document></kml>", "application/vnd.google-earth.kml+xml"];
    return download(c, body, type, `${name}.${fmt}`);
  }));

  const SLIM = ["Rank", "World rank", "Name", "Category", "Group", "City", "Province", "State", "Macro", "Country", "cc", "Region",
    "Rating", "Ratings", "Score", "Price", "Status", "My checkins", "Saved", "On best-of list", "List", "List URL", "Foursquare",
    "Latitude", "Longitude", "fsq_id"];
  const slim = (r: any) => Object.fromEntries(SLIM.map((k) => [k, r[k]]));
  const bestFilter = (q: Record<string, string>): ex.BestFilter => ({ region: q.region ?? "", cc: (q.cc ?? "").toUpperCase(), city: q.city ?? "",
    group: q.group ?? "", status: q.status ?? "", state: q.state ?? "", macro: q.macro ?? "", province: q.province ?? "" });

  app.get("/api/v1/best", (c) => member(c, async (tx) => c.json(await ex.bestSummary(tx, await ex.bestRows(tx)))));
  app.get("/api/v1/best/places", (c) => member(c, async (tx) => {
    const f = bestFilter(c.req.query()), all = await ex.bestRows(tx);
    const rs = ex.filterBest(all, f);
    const country = ex.filterBest(all, { region: f.region, cc: f.cc });
    const inMacro = ex.filterBest(country, { macro: f.macro }), inState = ex.filterBest(inMacro, { state: f.state });
    const scope = ex.filterBest(inState, { province: f.province });
    const macros = new Map<string, any[]>();
    for (const r of country) if (r.Macro) macros.set(r.Macro, [...(macros.get(r.Macro) ?? []), r]);
    return c.json({ rows: rs.map(slim), total: rs.length, cities: ex.bestCities(scope), states: f.cc ? ex.bestStates(inMacro) : [],
      provinces: f.state ? ex.bestProvinces(inState) : [],
      macros: [...macros].map(([macro, v]) => ({ macro, ...ex.agg(v) })).sort((a, b) => b.places - a.places),
      groups: tally(scope.map((r) => r.Group)) });
  }));

  app.get("/api/v1/leaderboard", (c) => member(c, async (tx) => {
    const q = c.req.query();
    const f = bestFilter(q), limit = Number(q.limit ?? 500);
    let all = (await ex.bestRows(tx)).sort((a, b) => (a["World rank"] ?? 1e9) - (b["World rank"] ?? 1e9));
    if (q.scope === "saved") all = all.filter((r) => r.Saved === "Yes");
    const base = ex.filterBest(all, { region: f.region, cc: f.cc });
    let rs = ex.filterBest(base, { macro: f.macro, state: f.state, province: f.province, group: f.group });
    if (Number(q.unvisited ?? 0)) rs = rs.filter((r) => r.Status !== "Visited");
    const facet = (key: string, xs: any[]) => tally(xs.map((r) => r[key]).filter(Boolean));
    const inCc = f.cc ? base : [];
    return c.json({ rows: rs.slice(0, limit).map((r, i) => ({ ...slim(r), Rank: i + 1 })), total: rs.length,
      visited: rs.filter((r) => r.Status === "Visited").length,
      facets: { region: facet("Region", all), country: facet("cc", f.region ? base : all).map(([k, n]) => [k, countryName(k), n]),
        macro: facet("Macro", inCc), state: facet("State", ex.filterBest(inCc, { macro: f.macro })),
        province: f.state ? facet("Province", ex.filterBest(inCc, { macro: f.macro, state: f.state })) : [], group: facet("Group", base) } });
  }));

  app.get(exportRoute("best", "csv|json|geojson|kml"), (c) => member(c, async (tx) => {
    const f = bestFilter(c.req.query());
    const rs = await ex.withGmaps(ex.filterBest(await ex.bestRows(tx), f), "fsq_id", "Name", "Latitude", "Longitude");
    const label = f.cc ? countryName(f.cc) : f.region || "World";
    const name = `best-of-${[label, f.macro, f.state, f.province, f.city, f.group, f.status].filter(Boolean).join("-")}`.replace(/[ /]/g, "_");
    const [body, type] = ex.renderBest(rs, fmtOf(c), `Best of ${label}`);
    return download(c, body, type, `${name}.${fmtOf(c)}`);
  }));

  // ---------------------------------------------------------------------------------------------- atlas
  const atlasRows = async (tx: Tx, cc: string, level: string, stats: any, macro = "", region = "") =>
    (await atlas.areaRows(tx, cc, level, level !== "macro" ? macro : "", region))
      .filter((a) => !(level === "region" && macro && a.macro !== macro))
      .map((a) => ({ key: a.key, name: a.name, region: a.region, macro: a.macro, lat: a.lat, lng: a.lng, km2: a.km2, ...(stats[level][a.key] ?? {}) }))
      .sort((a, b) => (b.checkins ?? 0) - (a.checkins ?? 0) || (b.best_total ?? 0) - (a.best_total ?? 0) || String(a.name).localeCompare(String(b.name)));

  app.get("/api/v1/atlas", (c) => member(c, async (tx) => c.json({ countries: await atlas.world(tx) })));
  app.get("/api/v1/stats/country-days", (c) => member(c, async (tx) => c.json(await versioned(c, tx, "country-days", () => countrydays.byYear(tx)))));
  app.get("/api/v1/atlas/:cc", (c) => member(c, async (tx) => {
    const cc = c.req.param("cc").toUpperCase(), { macro = "", region = "" } = c.req.query();
    const st = await atlas.status(tx, cc);
    if (st?.status !== "ok") {   // no boundaries (yet): roll up to the country, regions from the places' own state field
      const r = await atlas.rollupStats(tx, cc);
      const areas = Object.entries(r.region).map(([name, sx]: [string, any]) => ({ key: name, name, region: name, ...sx }))
        .sort((a: any, b: any) => (b.checkins ?? 0) - (a.checkins ?? 0) || (b.best_total ?? 0) - (a.best_total ?? 0));
      return c.json({ cc, country: countryName(cc), status: st?.status ?? "pending", rollup: true, levels: {}, level: "region",
        scope: r.country, macros: [], areas });
    }
    const stats = await atlas.countryStats(tx, cc), levels = (st.levels ?? {}) as any;
    const level = region ? "province" : "region";
    const scope = region ? stats.region[region] ?? {} : macro ? stats.macro[macro] ?? {} : stats.country;
    return c.json({ cc, country: countryName(cc), status: "ok", levels, source: st.source ?? null, license: st.license ?? null, level, scope,
      macros: levels.macro ? await atlasRows(tx, cc, "macro", stats) : [],
      areas: level === "region" || levels.province ? await atlasRows(tx, cc, level, stats, macro, region) : [] });
  }));
  app.get("/api/v1/atlas/:cc/shapes", (c) => member(c, async (tx) => {
    const cc = c.req.param("cc").toUpperCase(), { level = "region", macro = "", region = "" } = c.req.query();
    const fc = await atlas.geojson(tx, cc, level);
    if (!fc) throw new HTTPException(404);
    const stats = (await atlas.countryStats(tx, cc))[level] ?? {};
    const features = (fc.features as any[]).filter((f) => !((macro && f.properties.macro !== macro)
      || (region && level === "province" && f.properties.region !== region))).map((f) => {
      const sx = stats[f.properties.key] ?? {};
      return { ...f, properties: { ...f.properties, been: Number(Boolean(sx.been)), checkins: sx.checkins ?? 0, best_total: sx.best_total ?? 0,
        best_seen: sx.best_seen ?? 0, best_pct: sx.best_pct ?? null, saved_left: sx.saved_left ?? 0, top: sx.top?.name ?? null } };
    });
    return c.json({ type: "FeatureCollection", features });
  }));
  const ATLAS_COLS = ["Country", "Macro-region", "Region", "Province", "Been", "Checkins", "Places visited", "Best places", "Best seen",
    "Best seen %", "Saved left", "Top place", "Top unvisited", "Area km2", "Latitude", "Longitude"];
  app.get(exportRoute("atlas", "csv|json|geojson|kml"), (c) => member(c, async (tx) => {
    const q = c.req.query(), fmt = fmtOf(c);
    const cc = (q.cc ?? "").toUpperCase(), level = q.level ?? "region", macro = q.macro ?? "", region = q.region ?? "";
    if (!cc) {   // the world view: one row per country, like Best of's world export
      let ws = (await atlas.world(tx)) as any[];
      if (q.only === "unvisited") ws = ws.filter((r) => !Number(r.checkins));
      const flat = ws.map((r) => ({ Country: r.country, Code: r.cc, Been: Number(r.checkins) ? "Yes" : "No", Checkins: Number(r.checkins ?? 0),
        "Places visited": Number(r.places_visited ?? 0), "Best places": Number(r.best_total ?? 0), "Best seen": Number(r.best_seen ?? 0), Latitude: r.lat, Longitude: r.lng }));
      const name = `atlas-world${q.only ? `-${q.only}` : ""}`;
      if (fmt === "csv") return download(c, ex.toCsv(flat, Object.keys(flat[0] ?? { Country: 1 })), "text/csv", `${name}.csv`);
      if (fmt === "json") return download(c, JSON.stringify(flat, null, 1), "application/json", `${name}.json`);
      const pts = flat.filter((f) => f.Latitude != null && f.Longitude != null);
      if (fmt === "geojson") return download(c, JSON.stringify({ type: "FeatureCollection", features: pts.map((f) => ({ type: "Feature",
        properties: f, geometry: { type: "Point", coordinates: [f.Longitude, f.Latitude] } })) }), "application/geo+json", `${name}.geojson`);
      return download(c, ex.KML_HEAD("Atlas — countries") + pts.map((f) => ex.kmlPlacemark({ ...f, Name: f.Country }, f.Been === "Yes" ? "visited" : "togo")).join("")
        + "</Document></kml>", "application/vnd.google-earth.kml+xml", `${name}.kml`);
    }
    let rs = await atlasRows(tx, cc, level, await atlas.countryStats(tx, cc), macro, region);
    if (q.only === "unvisited") rs = rs.filter((r: any) => !r.been);
    const flat = rs.map((r: any) => ({ Country: countryName(cc), "Macro-region": r.macro ?? "", Region: r.region ?? r.name,
      Province: level === "province" ? r.name : "", Been: r.been ? "Yes" : "No", Checkins: r.checkins ?? 0,
      "Places visited": r.places_visited ?? 0, "Best places": r.best_total ?? 0, "Best seen": r.best_seen ?? 0,
      "Best seen %": r.best_pct ?? "", "Saved left": r.saved_left ?? 0, "Top place": r.top?.name ?? "",
      "Top unvisited": r.top_unvisited?.name ?? "", "Area km2": r.km2, Latitude: r.lat, Longitude: r.lng }));
    const name = `atlas-${[countryName(cc), macro, region, level, q.only].filter(Boolean).join("-")}`.replace(/ /g, "_");
    let body: string, type: string;
    if (fmt === "csv") [body, type] = [ex.toCsv(flat, ATLAS_COLS), "text/csv"];
    else if (fmt === "json") [body, type] = [JSON.stringify(flat, null, 1), "application/json"];
    else if (fmt === "geojson") {
      const by = new Map(rs.map((r: any, i: number) => [r.key, flat[i]]));
      const fc = (await atlas.geojson(tx, cc, level)) ?? { features: [] };
      body = JSON.stringify({ type: "FeatureCollection", features: (fc.features as any[]).filter((f) => by.has(f.properties.key))
        .map((f) => ({ type: "Feature", properties: by.get(f.properties.key), geometry: f.geometry })) });
      type = "application/geo+json";
    } else [body, type] = [ex.KML_HEAD(`${countryName(cc)} — ${level}s`) + flat.map((f) => ex.kmlPlacemark({ ...f, Name: f.Province || f.Region },
      f.Been === "Yes" ? "visited" : "togo")).join("") + "</Document></kml>", "application/vnd.google-earth.kml+xml"];
    return download(c, body, type, `${name}.${fmt}`);
  }));

  // ---------------------------------------------------------------------------------------------- lists
  // Collections: parks, UNESCO sites and wonders you've been to (memoized per data and reference-data version)
  const collectionVisits = (c: Context<Env>, tx: Tx) => visitsFor(c.get("user").id, tx);
  app.get("/api/v1/collections", (c) => member(c, async (tx) => {
    const v = await collectionVisits(c, tx);
    return c.json({ collections: await collections.summary(tx, v) });
  }));
  app.get("/api/v1/collections/:key", (c) => member(c, async (tx) => {
    const key = c.req.param("key");
    if (!collections.COLLECTIONS.some((x) => x.key === key)) throw new HTTPException(404, { message: "No such collection" });
    const q = c.req.query(), cc = (q.cc ?? "").toUpperCase() || undefined, state = q.state || undefined;
    const top = Number(q.top) > 0 ? Number(q.top) : undefined;
    const d = collections.detail(await collectionVisits(c, tx), key, { cc, state, top });
    // how many explorers have been to each place (approved members, aggregates only)
    const ids = d.places.map((p) => p.id);
    const counts = ids.length ? new Map(((await db().execute(sql`select us.site_id, count(*)::int n from user_sites us
        join "user" u on u.id = us.user_id where us.collection = ${key} and us.site_id = any(${sql.param(ids)})
          and u.role in ('admin', 'member') and coalesce(u.banned, false) = false group by us.site_id`)).rows as any[])
      .map((r) => [r.site_id, r.n])) : new Map();
    return c.json({ ...d, places: d.places.map((p) => ({ ...p, explorers: counts.get(p.id) ?? 0 })) });
  }));

  // Tastes around your own cities (hotels, restaurants, bars …) from what the sync already knows
  app.get("/api/v1/tastes/local", (c) => member(c, async (tx) => {
    const out = await tastes.local(tx, c.req.query("taste") ?? "");
    if (!out) throw new HTTPException(404, { message: "No such taste" });
    return c.json(out);
  }));

  // Discovery: the best-rated places around your cities (Places search, rating order), with what you've done there.
  app.get("/api/v1/discover", (c) => member(c, async (tx) => {
    const cities = await queryRows(tx, sql`select l.id, l.name, l.raw, l.synced_at, l.item_count from lists l
      where l.kind = 'discovered' and ${discoveryOn()} order by l.item_count desc nulls last, l.name`);
    const items = await queryRows(tx, sql`select li.list_id, li.item_id::int rank, v.id, v.name, v.category, v.city, v.lat, v.lng, v.score,
        exists(select 1 from checkins k where k.venue_id = v.id) visited,
        exists(select 1 from list_items s where s.venue_id = v.id and s.list_id in ${sql.raw(SAVED_OR_LIKED)}) saved
      from list_items li join venues v on v.id = li.venue_id join lists l on l.id = li.list_id
      where l.kind = 'discovered' and ${discoveryOn()} order by li.list_id, li.item_id::int`);
    const by = new Map<string, any[]>();
    for (const r of items) by.set(r.list_id, [...(by.get(r.list_id) ?? []), r]);
    const why = await paid.blocked("discovery");
    return c.json({ budget: { enabled: !why, why },
      cities: cities.map((l) => { const meta = JSON.parse(l.raw ?? "{}"), places = by.get(l.id) ?? [];
        return { id: l.id, name: meta.city ?? l.name, cc: meta.cc, country: meta.cc ? countryName(meta.cc) : "", why: meta.why, month: meta.month,
          places, visited: places.filter((p) => p.visited).length, saved: places.filter((p) => p.saved).length }; }) });
  }));

  app.get("/api/v1/lists", (c) => member(c, async (tx) => {
    const kind = c.req.query("kind") ?? "";
    // one pass over list_items and the list_page tasks (not a subquery per list): fast with hundreds of lists
    const lists = await queryRows(tx, sql`with vis as (select distinct venue_id from checkins),
        sv as (select distinct venue_id from list_items where list_id in ${sql.raw(SAVED_OR_LIKED)}),
        agg as (select li.list_id, count(*)::int local_items, count(vis.venue_id)::int visited, count(sv.venue_id)::int saved
                from list_items li left join vis on vis.venue_id = li.venue_id left join sv on sv.venue_id = li.venue_id
                group by li.list_id),
        st as (select distinct on (payload::json->>'list_id') payload::json->>'list_id' list_id, status, last_error, next_at
               from tasks where kind = 'list_page' order by payload::json->>'list_id', updated_at desc nulls last)
      select l.id, l.name, l.description, l.owner, l.kind, l.item_count, l.synced_at, l.url,
        coalesce(agg.local_items, 0) local_items, coalesce(agg.visited, 0) visited, coalesce(agg.saved, 0) saved,
        st.status sync_status, st.last_error sync_error, st.next_at sync_next_at
      from lists l left join agg on agg.list_id = l.id left join st on st.list_id = l.id
      where (${kind} = '' or l.kind = ${kind}) order by l.kind, l.item_count desc nulls last`);
    const best = (await queryRows(tx, sql.raw(`select v.cc, count(*) qualifying,
        count(*) filter (where v.id in (select li.venue_id from list_items li join managed_lists m on m.list_id = li.list_id and m.kind = 'best_of')) added,
        count(*) filter (where v.id in (select venue_id from checkins)) visited,
        (select count(*) from managed_lists m where m.cc = v.cc and m.kind = 'best_of') parts
      from venues v where ${BEST_SQL} group by v.cc order by qualifying desc`))).map((b) => ({ ...b, country: countryName(b.cc) }));
    const sync = await queryOne(tx, sql`select count(*) filter (where status = 'pending') pending,
        count(*) filter (where status = 'running') running, count(*) filter (where status = 'done') done,
        count(*) filter (where status = 'failed') failed, count(*) filter (where status = 'skipped') skipped,
        min(next_at) filter (where status = 'pending' and next_at > ${nowInt()}) next_at,
        (select last_error from tasks t2 where t2.kind = 'list_page' and t2.last_error is not null
          order by t2.updated_at desc nulls last limit 1) last_error
      from tasks where kind in ('lists_index', 'list_page')`);
    const rate = (await rateSnapshot(tx, ["lists", "users"])).map((g) => ({ group: g.group, used: g.used, budget: g.budget,
      limit: g.limit, wait: g.wait, paused_until: g.paused_until }));
    return c.json({ lists, kinds: await queryRows(tx, sql`select kind, count(*) n, sum(item_count) items from lists group by kind`), best,
      sync: { ...sync, reindex_at: await kvGet(tx, "lists_reindex_at"), scored_run: await kvGet(tx, "scored_run") }, rate });
  }));
  // one list as a file: /lists/export.geojson?id=… (also csv, json, kml)
  app.get(exportRoute("lists", "csv|json|geojson|kml"), (c) => member(c, async (tx) => {
    const id = c.req.query("id") ?? "", fmt = fmtOf(c);
    const lst = await queryOne(tx, sql`select id, name from lists where id = ${id}`);
    if (!lst) throw new HTTPException(404, { message: "No such list" });
    const rs = await ex.withGmaps((await queryRows(tx, sql`select v.id, v.name, v.category, v.address, v.city, v.cc, v.rating, v.lat, v.lng,
        exists(select 1 from checkins k where k.venue_id = v.id) visited
      from list_items li join venues v on v.id = li.venue_id where li.list_id = ${id} and v.lat is not null
      order by v.score desc nulls last, v.rating desc nulls last limit 5000`)).map((r, i) => ({ Rank: i + 1, Name: r.name, Category: r.category ?? "",
        Address: r.address ?? "", City: r.city ?? "", Country: countryName(r.cc), Rating: r.rating ?? "", Status: r.visited ? "Visited" : "To go",
        Latitude: r.lat, Longitude: r.lng, Foursquare: `https://app.foursquare.com/v/${r.id}`, fsq_id: r.id })), "fsq_id", "Name", "Latitude", "Longitude");
    const name = String(lst.name).replace(/[^\w\- ]+/g, "").trim().replace(/ +/g, "_") || "list";
    const [body, type] = fmt === "csv" ? [ex.toCsv(rs, rs.length ? Object.keys(rs[0]) : ["Rank"]), "text/csv"]
      : fmt === "json" ? [JSON.stringify({ list: lst.name, places: rs }, null, 1), "application/json"]
      : fmt === "geojson" ? [ex.toGeojson(rs, lst.name), "application/geo+json"]
      : [ex.KML_HEAD(lst.name) + rs.map((r) => ex.kmlPlacemark(r, r.Status === "Visited" ? "visited" : "togo")).join("") + "</Document></kml>",
        "application/vnd.google-earth.kml+xml"];
    return download(c, body, type, `${name}.${fmt}`);
  }));
  app.get("/api/v1/lists/:id{.+}", (c) => member(c, async (tx) => {
    const id = c.req.param("id");
    const lst = await queryOne(tx, sql`select id, name, description, owner, kind, item_count, url, synced_at from lists where id = ${id}`);
    if (!lst) throw new HTTPException(404);
    const items = (await queryRows(tx, sql`select v.id, v.name, v.category, v.city, v.cc, v.rating, v.rating_signals, v.lat, v.lng,
        exists(select 1 from checkins k where k.venue_id = v.id) visited
      from list_items li join venues v on v.id = li.venue_id where li.list_id = ${id} order by v.score desc nulls last, v.rating desc nulls last limit 5000`))
      .map((r) => ({ ...r, country: countryName(r.cc) }));
    return c.json({ list: lst, items });
  }));

  return app;
}
