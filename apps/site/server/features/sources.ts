/**
 * Every outside source a place page draws on or points to, with its licence, attribution and level.
 *
 * Levels (internal; never described in public copy):
 *   link   a reference card only: the source has information for this place, here is where to find it
 *   live   fetched when the page is viewed, shown with the source's attribution and link-back, never stored
 *   store  stored as claims, shown and refreshed on the source's cadence
 * Open sources are always `store`. Restricted sources start at `link` and can be raised where their terms change or
 * they grant an exemption. Lowering a level hides what's stored; purging deletes it (a separate, confirmed step).
 * Every change is logged with who, when and why (source_log).
 */
import { sql } from "drizzle-orm";
import { db, queryRows } from "../db/client.js";
import { stateGet, stateSet } from "./settings.js";

export type Level = "link" | "live" | "store";
type Kind = "open" | "aggregate" | "restricted";
export type Place = { id: string; kind: string; name: string; cc: string | null; code: string | null; region?: string | null; lat?: number | null; lng?: number | null; ids: Record<string, string> };
export type Source = {
  id: string; name: string; url: string; kind: Kind; license: string; attribution: string;
  levels: Level[]; level: Level; cadenceDays?: number; frozen?: boolean;
  /** What this source tells you about a place, in a few words (shown on the reference card). */
  card?: string;
  /** The deep link for a place, or null when it has nothing for it. `verified` says whether the pattern is documented. */
  link?: (p: Place) => string | null; verified?: boolean;
};

const slug = (s: string, sep = "-") => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").trim().replace(/[^A-Za-z0-9]+/g, sep).replace(new RegExp(`^\\${sep}|\\${sep}$`, "g"), "");
const enc = encodeURIComponent;
const city = (p: Place) => p.kind === "city";

export const SOURCES: Source[] = [
  // ------------------------------------------------------------------------------------------ open: stored as claims
  { id: "wikidata", name: "Wikidata", url: "https://www.wikidata.org", kind: "open", license: "CC0-1.0", attribution: "Wikidata (CC0)",
    levels: ["store"], level: "store", cadenceDays: 7, card: "Structured facts, identifiers and references",
    link: (p) => p.ids.wikidata ? `https://www.wikidata.org/wiki/${p.ids.wikidata}` : null, verified: true },
  { id: "worldbank", name: "World Bank, World Development Indicators", url: "https://data.worldbank.org", kind: "open", license: "CC-BY-4.0",
    attribution: "World Bank, World Development Indicators (CC BY 4.0)", levels: ["store"], level: "store", cadenceDays: 30,
    link: (p) => p.kind === "country" && p.ids.iso3 ? `https://data.worldbank.org/country/${p.ids.iso3.toLowerCase()}` : null, verified: true },
  { id: "factbook", name: "CIA World Factbook (final 2025 edition)", url: "https://github.com/factbook/factbook.json", kind: "open", license: "public-domain",
    attribution: "CIA World Factbook, final edition (US government work, public domain); archived by factbook.json", levels: ["store"], level: "store", frozen: true },
  { id: "nps", name: "US National Park Service", url: "https://www.nps.gov/subjects/developer/api-documentation.htm", kind: "open", license: "public-domain",
    attribution: "National Park Service (US government work, public domain)", levels: ["store"], level: "store", cadenceDays: 7,
    card: "Entrance fees, passes, opening hours and current alerts", link: (p) => p.ids.nps ? `https://www.nps.gov/${p.ids.nps}/` : null, verified: true },
  { id: "nominatim", name: "OpenStreetMap Nominatim", url: "https://nominatim.openstreetmap.org", kind: "open", license: "ODbL-1.0",
    attribution: "© OpenStreetMap contributors (ODbL), via Nominatim", levels: ["store"], level: "store", cadenceDays: 180 },
  { id: "overture", name: "Overture Maps", url: "https://overturemaps.org", kind: "open", license: "CDLA-Permissive-2.0",
    attribution: "Overture Maps Foundation (CDLA Permissive 2.0)", levels: ["store"], level: "store", cadenceDays: 30 },
  // Boundaries for neighbourhoods and cities. Who's On First is attribution-licensed per source (CC0, CC BY or public
  // domain; https://whosonfirst.org/docs/licenses/): each stored shape keeps the licence of its geometry's source, through
  // the wof_geom_licence mapping, and a share-alike geometry (OpenStreetMap) is not stored. Overture's divisions theme is
  // ODbL (it includes OpenStreetMap), so its boundaries are not stored either; Overture places (CDLA) are, above.
  { id: "whosonfirst", name: "Who's On First", url: "https://whosonfirst.org/docs/licenses/", kind: "open",
    license: "Attribution (CC0, CC BY or public domain, per source; link back required)", attribution: "Data from Who's On First (licence: whosonfirst.org/docs/licenses)",
    levels: ["store"], level: "store", cadenceDays: 180, card: "Neighbourhood and city boundaries",
    link: (p) => p.ids.whosonfirst ? `https://spelunker.whosonfirst.org/id/${p.ids.whosonfirst}/` : null, verified: true },
  { id: "fsq_os", name: "Foursquare Open Source Places", url: "https://opensource.foursquare.com/os-places/", kind: "open", license: "Apache-2.0",
    attribution: "Foursquare Open Source Places (Apache 2.0)", levels: ["store"], level: "store", cadenceDays: 30 },
  { id: "mapbox", name: "Mapbox permanent geocoding", url: "https://www.mapbox.com", kind: "restricted", license: "Mapbox permanent geocoding terms",
    attribution: "© Mapbox", levels: ["link", "store"], level: "store" },
  { id: "openmeteo", name: "Open-Meteo", url: "https://open-meteo.com", kind: "open", license: "CC-BY-4.0",
    attribution: "Weather data by Open-Meteo.com (CC BY 4.0)", levels: ["store"], level: "store", cadenceDays: 365 },
  { id: "nager", name: "Nager.Date", url: "https://date.nager.at", kind: "open", license: "MIT",
    attribution: "Public holidays from Nager.Date (MIT)", levels: ["store"], level: "store", cadenceDays: 365 },
  // OpenStreetMap route relations (long-distance trails, scenic byways) for the themed tours: only sampled points along
  // each route are kept (an insubstantial extract of the ODbL database), credited on every tour page. Set to link and
  // the route tours stop being built (tourdefs.ts).
  { id: "osm_routes", name: "OpenStreetMap route relations (trails and byways)", url: "https://wiki.openstreetmap.org/wiki/Relation:route", kind: "open",
    license: "ODbL-1.0 (sampled points only, an insubstantial extract)", attribution: "© OpenStreetMap contributors (ODbL)",
    levels: ["link", "store"], level: "store", cadenceDays: 90 },
  // OpenStreetMap route relations, read through Overpass for one tag only (distance) where Wikidata has no length.
  // Tags only, never geometry; each length keeps the relation it came from.
  { id: "overpass", name: "OpenStreetMap route relations (via Overpass)", url: "https://www.openstreetmap.org/copyright", kind: "open", license: "ODbL-1.0",
    attribution: "© OpenStreetMap contributors (ODbL): route lengths only", levels: ["store"], level: "store", cadenceDays: 90 },
  { id: "research", name: "Internet Adventurer open data", url: "https://github.com/internetadventurer/data", kind: "open", license: "CC0-1.0",
    attribution: "Internet Adventurer open data (CC0), each value citing its own source", levels: ["store"], level: "store", cadenceDays: 30 },
  { id: "community", name: "Internet Adventurer community", url: "https://internetadventurer.com/open/impact", kind: "open", license: "CC0-1.0",
    attribution: "Internet Adventurer members (CC0)", levels: ["store"], level: "store" },
  // ----------------------------------------------------------------------- aggregate: rank, year and source only
  ...([
    ["world_happiness", "World Happiness Report", "https://worldhappiness.report"],
    ["eiu_liveability", "EIU Global Liveability Index", "https://www.eiu.com/n/campaigns/global-liveability-index/"],
    ["happy_city", "Happy City Index", "https://happy-city-index.com"],
    ["oxford_cities", "Oxford Economics Global Cities Index", "https://www.oxfordeconomics.com/global-cities-index/"],
    ["monocle_qol", "Monocle Quality of Life Survey", "https://monocle.com"],
    ["usnews_states", "U.S. News Best States", "https://www.usnews.com/news/best-states"],
    ["usnews_places", "U.S. News Best Places to Live", "https://realestate.usnews.com/places/rankings/best-places-to-live"],
    ["wallethub_happiest", "WalletHub Happiest States", "https://wallethub.com/edu/happiest-states/6959"],
    ["timeout_coolest", "Time Out: the coolest neighbourhoods in the world", "https://www.timeout.com/travel/coolest-neighbourhoods-in-the-world-2025"],
  ] as const).map(([id, name, url]): Source => ({ id, name, url, kind: "aggregate", license: "facts (rank, year) with citation",
    attribution: name, levels: ["link", "store"], level: "store", card: "Ranking", link: () => url, verified: true })),
  // ------------------------------------------------------------------- restricted: reference cards (link) by default
  { id: "wikipedia", name: "Wikipedia", url: "https://en.wikipedia.org", kind: "restricted", license: "CC-BY-SA-4.0", attribution: "Wikipedia (CC BY-SA 4.0)",
    levels: ["link", "store"], level: "link", card: "The encyclopedia article", link: (p) => p.ids.enwiki ? `https://en.wikipedia.org/wiki/${enc(p.ids.enwiki.replace(/ /g, "_"))}` : null, verified: true },
  // the planner's suggestions read a destination's listings live (name, kind and coordinates as facts, and a link back,
  // credited CC BY-SA); listing descriptions are never copied or stored
  { id: "wikivoyage", name: "Wikivoyage", url: "https://en.wikivoyage.org", kind: "restricted", license: "CC-BY-SA-4.0", attribution: "Wikivoyage (CC BY-SA 4.0)",
    levels: ["link", "store"], level: "link", card: "The free travel guide", link: (p) => p.ids.enwikivoyage ? `https://en.wikivoyage.org/wiki/${enc(p.ids.enwikivoyage.replace(/ /g, "_"))}` : null, verified: true },
  { id: "openstreetmap", name: "OpenStreetMap", url: "https://www.openstreetmap.org", kind: "restricted", license: "ODbL-1.0", attribution: "© OpenStreetMap contributors (ODbL)",
    levels: ["link", "store"], level: "link", card: "The map, and its edit history", link: (p) => p.ids.osm_relation ? `https://www.openstreetmap.org/relation/${p.ids.osm_relation}` : null, verified: true },
  { id: "geonames", name: "GeoNames", url: "https://www.geonames.org", kind: "restricted", license: "CC-BY-4.0", attribution: "GeoNames (CC BY 4.0)",
    levels: ["link", "store"], level: "link", card: "Names in every language and nearby places", link: (p) => p.ids.geonames ? `https://www.geonames.org/${p.ids.geonames}` : null, verified: true },
  { id: "unesco", name: "UNESCO World Heritage Centre", url: "https://whc.unesco.org", kind: "restricted", license: "© UNESCO/WHC, permission required", attribution: "UNESCO World Heritage Centre",
    levels: ["link"], level: "link", card: "World Heritage sites and the official list",
    // a World Heritage site's own page (its id from Wikidata, P757), or a country's page; nothing from UNESCO is copied
    link: (p) => p.ids.unesco_whs ? `https://whc.unesco.org/en/list/${enc(p.ids.unesco_whs)}` : p.kind === "country" && p.cc ? `https://whc.unesco.org/en/statesparties/${p.cc.toLowerCase()}` : null, verified: true },
  { id: "protected_planet", name: "Protected Planet", url: "https://www.protectedplanet.net", kind: "restricted", license: "UNEP-WCMC terms, display only", attribution: "UNEP-WCMC and IUCN, Protected Planet",
    levels: ["link", "live"], level: "link", card: "Protected areas: parks, reserves and marine areas",
    // a protected area's own page by its WDPA id (Wikidata P809, whose formatter URL this is), or a country's page
    link: (p) => p.ids.wdpa ? `https://www.protectedplanet.net/${enc(p.ids.wdpa)}` : p.kind === "country" && p.ids.iso3 ? `https://www.protectedplanet.net/en/country/${p.ids.iso3}` : null, verified: true },
  // Long-distance trails and scenic routes (world.ts): the route itself is drawn on OpenStreetMap and Waymarked Trails.
  // Their geometry is ODbL (share-alike) and is never stored: we keep only the relation id (from Wikidata) and, where
  // Wikidata has no length, the relation's distance tag read through Overpass (the "overpass" source above).
  { id: "waymarked_trails", name: "Waymarked Trails", url: "https://waymarkedtrails.org", kind: "restricted", license: "map data © OpenStreetMap contributors (ODbL), link only",
    attribution: "Waymarked Trails", levels: ["link"], level: "link", card: "The route on a hiking map, with its stages and elevation",
    link: (p) => p.ids.osm_route ? `https://hiking.waymarkedtrails.org/#route?id=${enc(p.ids.osm_route)}` : null, verified: false },
  { id: "atlas_obscura", name: "Atlas Obscura", url: "https://www.atlasobscura.com", kind: "restricted", license: "© Atlas Obscura, link only", attribution: "Atlas Obscura",
    levels: ["link"], level: "link", card: "Hidden wonders and curious places",
    link: (p) => p.ids.atlas_obscura ? `https://www.atlasobscura.com/places/${p.ids.atlas_obscura}` : `https://www.atlasobscura.com/search?q=${enc(p.name)}`, verified: true },
  { id: "hoodmaps", name: "Hoodmaps", url: "https://hoodmaps.com", kind: "restricted", license: "credit and link back", attribution: "Hoodmaps",
    levels: ["link"], level: "link", card: "What locals call each neighbourhood", link: (p) => city(p) ? `https://hoodmaps.com/${slug(p.name).toLowerCase()}-neighborhood-map` : null, verified: true },
  { id: "nomads", name: "Nomads.com", url: "https://nomads.com", kind: "restricted", license: "link only", attribution: "Nomads.com",
    levels: ["link"], level: "link", card: "Cost, internet and life for remote workers", link: (p) => city(p) ? `https://nomads.com/digital-nomad-guide/${slug(p.name).toLowerCase()}` : null, verified: true },
  { id: "numbeo", name: "Numbeo", url: "https://www.numbeo.com", kind: "restricted", license: "link only (no copying)", attribution: "Numbeo",
    levels: ["link", "live", "store"], level: "link", card: "Cost of living, crowd-sourced",
    link: (p) => city(p) ? `https://www.numbeo.com/cost-of-living/in/${slug(p.name)}` : p.kind === "country" ? `https://www.numbeo.com/cost-of-living/country_result.jsp?country=${enc(p.name)}` : null, verified: false },
  { id: "walkscore", name: "Walk Score", url: "https://www.walkscore.com", kind: "restricted", license: "Walk Score terms (no caching by default)", attribution: "Walk Score®",
    levels: ["link", "live", "store"], level: "link", card: "Walk, transit and bike scores",
    // by coordinates: Walk Score covers the US, Canada, Australia and New Zealand
    link: (p) => (p.kind === "city" || p.kind === "neighbourhood" || p.kind === "place") && ["US", "CA", "AU", "NZ"].includes(p.cc ?? "") && p.lat != null && p.lng != null
      ? `https://www.walkscore.com/score/loc/lat=${p.lat.toFixed(4)}/lng=${p.lng.toFixed(4)}` : null, verified: true },
  { id: "reddit", name: "Reddit", url: "https://www.reddit.com", kind: "restricted", license: "link only", attribution: "Reddit",
    levels: ["link"], level: "link", card: "The local community", link: (p) => p.ids.subreddit ? `https://www.reddit.com/r/${p.ids.subreddit}/` : null, verified: true },
  { id: "tripadvisor", name: "Tripadvisor", url: "https://www.tripadvisor.com", kind: "restricted", license: "link only", attribution: "Tripadvisor",
    levels: ["link"], level: "link", card: "Reviews and things to do", link: (p) => p.ids.tripadvisor ? `https://www.tripadvisor.com/${p.ids.tripadvisor}` : null, verified: true },
  // the Michelin Guide: stars come from Wikidata's open award records (CC0); the guide's own pages are only ever linked
  { id: "michelin_guide", name: "The Michelin Guide", url: "https://guide.michelin.com", kind: "restricted", license: "© Michelin, link only", attribution: "The Michelin Guide",
    levels: ["link"], level: "link", card: "Restaurants, stars and inspectors' notes", link: (p) => `https://guide.michelin.com/en/search?q=${enc(p.name)}`, verified: false },
  // school holidays: the OpenHolidays API's database is ODbL (share-alike), so by default it's fetched for a dated plan,
  // shown with credit and kept only in memory for a few hours; "store" keeps it as claims under the ODbL
  { id: "openholidays", name: "OpenHolidays API", url: "https://www.openholidaysapi.org", kind: "restricted", license: "ODbL-1.0",
    attribution: "School holidays from the OpenHolidays API (ODbL)", levels: ["link", "live", "store"], level: "live", card: "School holidays by region",
    link: () => "https://www.openholidaysapi.org", verified: true },
  { id: "google_maps", name: "Google Maps", url: "https://www.google.com/maps", kind: "restricted", license: "link only", attribution: "Google Maps",
    levels: ["link"], level: "link", card: "Directions and what's open", link: (p) => `https://www.google.com/maps/search/?api=1&query=${enc(p.name)}`, verified: true },
];
export const byId = new Map(SOURCES.map((s) => [s.id, s]));

let memo: { at: number; v: Record<string, Level> } | null = null;
/** The configured level of every source (defaults where never set). */
export async function levels(): Promise<Record<string, Level>> {
  if (memo && Date.now() - memo.at < 30_000) return memo.v;
  const saved = await stateGet<Record<string, Level>>("source_levels", {});
  const v = Object.fromEntries(SOURCES.map((s) => [s.id, saved[s.id] && s.levels.includes(saved[s.id]) ? saved[s.id] : s.level]));
  memo = { at: Date.now(), v };
  return v;
}

/** Set a source's level, with who and why. Never deletes anything: purge does. */
export async function setLevel(id: string, level: Level, by: string, reason: string) {
  const s = byId.get(id);
  if (!s) throw new Error(`No source "${id}".`);
  if (!s.levels.includes(level)) throw new Error(`${s.name} can be: ${s.levels.join(", ")}.`);
  if (!reason.trim()) throw new Error("Say why (for example: written exemption, terms changed, request from the source).");
  const saved = await stateGet<Record<string, Level>>("source_levels", {});
  await stateSet("source_levels", { ...saved, [id]: level });
  await db().execute(sql`insert into source_log(source_id, action, level, by, reason, at) values (${id}, 'level', ${level}, ${by}, ${reason.slice(0, 500)}, ${Math.floor(Date.now() / 1000)})`);
  memo = null;
  return (await levels())[id];
}

/** Delete everything stored from a source: its claims and identifiers. The source must be at `link` first. */
export async function purge(id: string, by: string, reason: string) {
  const s = byId.get(id);
  if (!s) throw new Error(`No source "${id}".`);
  if (s.kind === "open") throw new Error(`${s.name} is open data; there is nothing to purge for licence reasons.`);
  if ((await levels())[id] !== "link") throw new Error(`Set ${s.name} to link first, then purge.`);
  const r = await db().execute(sql`delete from claims where source_id = ${id}`);
  const i = await db().execute(sql`delete from place_ids where source_id = ${id}`);
  await db().execute(sql`insert into source_log(source_id, action, level, by, reason, at) values (${id}, 'purge', null, ${by}, ${reason.slice(0, 500)}, ${Math.floor(Date.now() / 1000)})`);
  return { claims: r.rowCount ?? 0, identifiers: i.rowCount ?? 0 };
}

export const log = (limit = 100) => queryRows(db(), sql`select source_id, action, level, by, reason, at from source_log order by at desc, id desc limit ${limit}`);
