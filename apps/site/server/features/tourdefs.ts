/**
 * The built-in themed tours: finishable sets of places, each built from open data and crediting its source.
 *
 * A tour's stops come from one of three places:
 *   collection  an existing collection (server/features/collections.ts, the `sites` table), optionally one country
 *   wikidata    a SPARQL query over Wikidata, built into `tour_stops` by whichever member's sync gets there first
 *               (the same queue that builds the collections). Classes are matched by their English label rather than by
 *               id, so a merged or renumbered class still matches.
 *   curated     an ordered route in server/data/tours.json (towns along Route 66, stages of the Camino), facts only
 *   overpass    an OpenStreetMap route relation (a long-distance trail, a scenic byway) from the configured Overpass
 *               service, cut into stretches of `stepKm` in order from `start`; built into `tour_stops` by the same queue
 *               as the Wikidata tours, and only while the osm_routes source is set to store (sources.ts)
 *   reference   places in the open place index with a claim (Michelin stars as Wikidata award records), read live
 *
 * Kept free of imports from the features that use it, so collections.ts and tours.ts can both read it.
 */

export type TourDef = {
  key: string; title: string; blurb: string; theme: string; ordered: boolean;
  source: string; sourceUrl?: string;
  from: { collection: string; cc?: string; state?: string; top?: number } | { wikidata: string; r: number; limit: number } | { curated: string }
    | { overpass: string; route: "hiking" | "road" | "bicycle"; start: [number, number]; stepKm: number; short: string }
    | { reference: "michelin_stars" };
};

const q = (s: string) => s.replace(/\s+/g, " ").trim();
/** Every query starts with a marker comment naming its tour (handy in logs, and how the test fakes route it). */
const wd = (key: string, body: string) => `#ia:tour:${key}\n${q(body)}`;
const LABEL = `SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }`;
const ISO = `OPTIONAL { ?item wdt:P17 ?c. ?c wdt:P297 ?iso. }`;
/** Units of the US National Park System by their designation (the class's English label), each stop noting it. */
const npsQ = (key: string, labels: string[]) => wd(key, `SELECT ?item ?itemLabel ?coord ?iso ?links ?designation WHERE {
  VALUES ?label { ${labels.map((l) => `"${l}"@en`).join(" ")} } ?cls rdfs:label ?label. BIND(STR(?label) AS ?designation)
  ?item wdt:P31 ?cls; wdt:P17 wd:Q30; wdt:P625 ?coord; wikibase:sitelinks ?links. FILTER NOT EXISTS { ?item wdt:P576 [] }
  OPTIONAL { ?item wdt:P17 ?c. ?c wdt:P297 ?iso. } ${LABEL} } ORDER BY DESC(?links) LIMIT 600`);
/** A route relation (and its child relations) by name, every member way with its centre. The marker names the tour. */
const osmRoute = (key: string, name: string, route: string) => `/*ia:tour:${key}*/[out:json][timeout:180];
rel["type"~"^(route|superroute)$"]["route"~"^(${route}|foot)$"]["name"="${name}"]->.r;(rel(r.r);.r;)->.all;way(r.all);out center qt;`;
/** Items of any class with one of these English labels, in one country (Q30 is the United States). */
const ofClasses = (labels: string[], country: string | null, minLinks: number) => `
  VALUES ?label { ${labels.map((l) => `"${l}"@en`).join(" ")} }
  ?cls rdfs:label ?label. ?item wdt:P31 ?cls; wdt:P625 ?coord; wikibase:sitelinks ?links.
  ${country ? `?item wdt:P17 wd:${country}.` : ""} FILTER(?links >= ${minLinks})`;

export const TOUR_DEFS: TourDef[] = [
  // ── America
  { key: "battlefields-forts-america", title: "Battlefields and forts of America", theme: "History", ordered: false,
    blurb: "Every notable battlefield, fort and military park in the United States, from the Revolution to the Civil War and the frontier.",
    source: "Wikidata (battlefields, forts and military parks in the United States)", sourceUrl: "https://www.wikidata.org",
    from: { wikidata: wd("battlefields-forts-america", `SELECT ?item ?itemLabel ?coord ?iso ?links WHERE {
      ${ofClasses(["battlefield", "fort", "military park", "national battlefield", "national military park", "national battlefield park", "star fort"], "Q30", 2)}
      ${ISO} ${LABEL} } ORDER BY DESC(?links) LIMIT 800`), r: 3, limit: 600 } },
  { key: "us-national-parks", title: "Every US national park", theme: "Parks", ordered: false,
    blurb: "All 63 national parks of the United States, from Acadia to Zion.",
    source: "National Park Service", sourceUrl: "https://www.nps.gov/aboutus/national-park-system.htm", from: { collection: "us_national_parks" } },
  { key: "mlb-ballparks", title: "Every MLB ballpark", theme: "Sport", ordered: false,
    blurb: "The home ballpark of every Major League Baseball team.",
    source: "Wikidata (home venues of Major League Baseball teams)", sourceUrl: "https://www.wikidata.org",
    from: { wikidata: wd("mlb-ballparks", `SELECT ?item ?itemLabel ?coord ?iso ?links WHERE {
      ?lg rdfs:label "Major League Baseball"@en. ?team wdt:P118 ?lg; wdt:P115 ?item.
      FILTER NOT EXISTS { ?team wdt:P576 [] } FILTER NOT EXISTS { ?item wdt:P576 [] }
      ?item wdt:P625 ?coord; wikibase:sitelinks ?links. ${ISO} ${LABEL} } LIMIT 200`), r: 0.6, limit: 60 } },
  { key: "route-66", title: "Route 66", theme: "Road trips", ordered: true,
    blurb: "The Mother Road from Chicago to the Santa Monica Pier: 2,400 miles of diners, motels and small towns, in order.",
    source: "Curated from the historic US 66 alignment (Wikipedia, National Park Service Route 66 corridor)", sourceUrl: "https://www.nps.gov/subjects/route66/index.htm",
    from: { curated: "route-66" } },
  { key: "frank-lloyd-wright", title: "Frank Lloyd Wright buildings", theme: "Architecture", ordered: false,
    blurb: "Houses, temples and museums by Frank Lloyd Wright, from Fallingwater to the Guggenheim.",
    source: "Wikidata (buildings whose architect is Frank Lloyd Wright)", sourceUrl: "https://www.wikidata.org",
    from: { wikidata: wd("frank-lloyd-wright", `SELECT ?item ?itemLabel ?coord ?iso ?links WHERE {
      ?arch rdfs:label "Frank Lloyd Wright"@en; wdt:P106 ?job. ?item wdt:P84 ?arch; wdt:P625 ?coord; wikibase:sitelinks ?links.
      ${ISO} ${LABEL} } ORDER BY DESC(?links) LIMIT 600`), r: 0.3, limit: 400 } },
  { key: "presidential-libraries", title: "Presidential libraries", theme: "History", ordered: false,
    blurb: "The libraries and museums of the presidents of the United States.",
    source: "Wikidata (presidential libraries)", sourceUrl: "https://www.archives.gov/presidential-libraries",
    // Wikidata has no presidential-library class any more: the libraries are part of (P361) the system NARA runs
    from: { wikidata: wd("presidential-libraries", `SELECT ?item ?itemLabel ?coord ?iso ?links WHERE {
      ?sys rdfs:label "Presidential libraries system"@en. ?item wdt:P361 ?sys; wdt:P625 ?coord; wikibase:sitelinks ?links.
      ${ISO} ${LABEL} } ORDER BY DESC(?links) LIMIT 100`), r: 0.5, limit: 60 } },
  { key: "new-england-lighthouses", title: "Lighthouses of New England", theme: "Coast", ordered: false,
    blurb: "The lighthouses of Maine, New Hampshire, Massachusetts, Rhode Island and Connecticut.",
    source: "Wikidata (lighthouses in New England)", sourceUrl: "https://www.wikidata.org",
    from: { wikidata: wd("new-england-lighthouses", `SELECT ?item ?itemLabel ?coord ?iso ?links WHERE {
      ?cls rdfs:label "lighthouse"@en. ?item wdt:P31 ?cls; wdt:P17 wd:Q30; wdt:P625 ?coord; wikibase:sitelinks ?links;
        p:P625/psv:P625 [ wikibase:geoLatitude ?lat; wikibase:geoLongitude ?lon ].
      FILTER(?lat > 40.9 && ?lat < 47.5 && ?lon > -73.8 && ?lon < -66.8) ${ISO} ${LABEL} } ORDER BY DESC(?links) LIMIT 400`), r: 0.5, limit: 300 } },
  // ── The world
  { key: "national-parks-world", title: "National parks of the world", theme: "Parks", ordered: false,
    blurb: "Every national park on Wikidata, on every continent. Scope it to one country to make it finishable.",
    source: "Wikidata (national parks)", sourceUrl: "https://www.wikidata.org", from: { collection: "world_national_parks" } },
  { key: "unesco-world-heritage", title: "UNESCO World Heritage", theme: "Heritage", ordered: false,
    blurb: "World Heritage sites; scope it to one country for a tour you can finish.",
    source: "UNESCO World Heritage List, via Wikidata", sourceUrl: "https://whc.unesco.org/en/list/", from: { collection: "unesco" } },
  { key: "dark-sky-parks", title: "Dark sky parks", theme: "Nature", ordered: false,
    blurb: "Dark-sky preserves, parks and reserves, where the Milky Way is still bright.",
    source: "Wikidata (dark-sky preserves)", sourceUrl: "https://darksky.org/what-we-do/international-dark-sky-places/",
    from: { wikidata: wd("dark-sky-parks", `SELECT ?item ?itemLabel ?coord ?iso ?links WHERE {
      VALUES ?label { "dark-sky preserve"@en "dark-sky park"@en "dark sky park"@en "dark-sky reserve"@en "dark sky reserve"@en "dark-sky sanctuary"@en }
      ?cls rdfs:label ?label. { ?item wdt:P31 ?cls } UNION { ?item wdt:P1435 ?cls } ?item wdt:P625 ?coord; wikibase:sitelinks ?links.
      ${ISO} ${LABEL} } ORDER BY DESC(?links) LIMIT 400`), r: 10, limit: 300 } },
  { key: "wonders-of-the-world", title: "Wonders of the World", theme: "Wonders", ordered: false,
    blurb: "The New7Wonders and the Seven Natural Wonders.",
    source: "New7Wonders and the Seven Natural Wonders", from: { collection: "wonders" } },
  { key: "greatest-wonders", title: "The 50 greatest wonders", theme: "Wonders", ordered: false,
    blurb: "Fifty places everyone should see once, from Machu Picchu to the Northern Lights.", source: "Curated", from: { collection: "top50" } },
  { key: "camino-frances", title: "Camino de Santiago (Camino Francés)", theme: "Walks", ordered: true,
    blurb: "The French Way across northern Spain, from Saint-Jean-Pied-de-Port over the Pyrenees to Santiago de Compostela.",
    source: "Curated from the Camino Francés stages (Wikipedia, Wikivoyage)", sourceUrl: "https://en.wikivoyage.org/wiki/Camino_de_Santiago",
    from: { curated: "camino-frances" } },
  // ── National Park Service designations (via Wikidata, CC0)
  { key: "nps-battlefields", title: "National battlefields and military parks", theme: "History", ordered: false,
    blurb: "Every national battlefield, battlefield park and military park run by the National Park Service, from Saratoga to Little Bighorn.",
    source: "National Park Service designations, via Wikidata", sourceUrl: "https://www.nps.gov/aboutus/national-park-system.htm",
    from: { wikidata: npsQ("nps-battlefields", ["national battlefield", "national battlefield park", "national battlefield site", "national military park",
      "National Battlefield", "National Military Park", "National Battlefield Park"]), r: 3, limit: 120 } },
  { key: "nps-historic-sites", title: "National historic sites and historical parks", theme: "History", ordered: false,
    blurb: "The homes, forts, mills and towns the National Park Service keeps as national historic sites and historical parks.",
    source: "National Park Service designations, via Wikidata", sourceUrl: "https://www.nps.gov/aboutus/national-park-system.htm",
    from: { wikidata: npsQ("nps-historic-sites", ["national historic site", "National Historic Site", "national historical park", "National Historical Park",
      "national historic site of the United States"]), r: 1, limit: 300 } },
  { key: "nps-monuments", title: "US national monuments", theme: "Parks", ordered: false,
    blurb: "National monuments of the United States, from Devils Tower to the Statue of Liberty.",
    source: "National Park Service and other US designations, via Wikidata", sourceUrl: "https://www.nps.gov/aboutus/national-park-system.htm",
    from: { wikidata: npsQ("nps-monuments", ["National Monument of the United States", "national monument of the United States", "National Monument", "U.S. National Monument"]), r: 3, limit: 300 } },
  // ── Long-distance trails and scenic byways (OpenStreetMap route relations, via Overpass)
  { key: "appalachian-trail", title: "The Appalachian Trail", theme: "Walks", ordered: true,
    blurb: "One leg of the hiking Triple Crown: from Springer Mountain in Georgia to Katahdin in Maine, in stretches of about 40 km.",
    source: "OpenStreetMap route relation (© OpenStreetMap contributors, ODbL)", sourceUrl: "https://www.openstreetmap.org/search?query=Appalachian%20Trail",
    from: { overpass: osmRoute("appalachian-trail", "Appalachian Trail", "hiking"), route: "hiking", start: [34.6266, -84.194], stepKm: 40, short: "AT" } },
  { key: "pacific-crest-trail", title: "The Pacific Crest Trail", theme: "Walks", ordered: true,
    blurb: "One leg of the hiking Triple Crown: from the Mexican border at Campo to Canada, in stretches of about 40 km.",
    source: "OpenStreetMap route relation (© OpenStreetMap contributors, ODbL)", sourceUrl: "https://www.openstreetmap.org/search?query=Pacific%20Crest%20Trail",
    from: { overpass: osmRoute("pacific-crest-trail", "Pacific Crest Trail", "hiking"), route: "hiking", start: [32.5897, -116.4669], stepKm: 40, short: "PCT" } },
  { key: "continental-divide-trail", title: "The Continental Divide Trail", theme: "Walks", ordered: true,
    blurb: "One leg of the hiking Triple Crown: along the Rockies from New Mexico to Montana, in stretches of about 40 km.",
    source: "OpenStreetMap route relation (© OpenStreetMap contributors, ODbL)", sourceUrl: "https://www.openstreetmap.org/search?query=Continental%20Divide%20Trail",
    from: { overpass: osmRoute("continental-divide-trail", "Continental Divide National Scenic Trail", "hiking"), route: "hiking", start: [31.4977, -108.2056], stepKm: 40, short: "CDT" } },
  { key: "blue-ridge-parkway", title: "The Blue Ridge Parkway", theme: "Road trips", ordered: true,
    blurb: "America's favourite scenic drive, 469 miles along the Blue Ridge from Shenandoah to the Great Smokies, in stretches of about 20 km.",
    source: "OpenStreetMap route relation (© OpenStreetMap contributors, ODbL)", sourceUrl: "https://www.openstreetmap.org/search?query=Blue%20Ridge%20Parkway",
    from: { overpass: osmRoute("blue-ridge-parkway", "Blue Ridge Parkway", "road"), route: "road", start: [38.0331, -78.8586], stepKm: 20, short: "Parkway" } },
  // ── Food: stars as facts from open award records; the guide itself is linked, never copied
  { key: "michelin-starred", title: "Michelin-starred restaurants", theme: "Food", ordered: false,
    blurb: "Restaurants with a Michelin star in Wikidata's open award records. Scope it to a country and start a road trip from it.",
    source: "Michelin stars as award records on Wikidata (CC0); each stop links to the Michelin Guide", sourceUrl: "https://guide.michelin.com",
    from: { reference: "michelin_stars" } },
];

export const TOUR_DEF = new Map(TOUR_DEFS.map((t) => [t.key, t]));
/** The tours built from Wikidata or Overpass: one build source each ("tour:<key>"), refreshed like the collections. */
export const TOUR_SOURCES = TOUR_DEFS.filter((t) => "wikidata" in t.from || "overpass" in t.from).map((t) => `tour:${t.key}`);
