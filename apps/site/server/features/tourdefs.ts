/**
 * The built-in themed tours: finishable sets of places, each built from open data and crediting its source.
 *
 * A tour's stops come from one of three places:
 *   collection  an existing collection (server/features/collections.ts, the `sites` table), optionally one country
 *   wikidata    a SPARQL query over Wikidata, built into `tour_stops` by whichever member's sync gets there first
 *               (the same queue that builds the collections). Classes are matched by their English label rather than by
 *               id, so a merged or renumbered class still matches.
 *   curated     an ordered route in server/data/tours.json (towns along Route 66, stages of the Camino), facts only
 *
 * Kept free of imports from the features that use it, so collections.ts and tours.ts can both read it.
 */

export type TourDef = {
  key: string; title: string; blurb: string; theme: string; ordered: boolean;
  source: string; sourceUrl?: string;
  from: { collection: string; cc?: string; state?: string; top?: number } | { wikidata: string; r: number; limit: number } | { curated: string };
};

const q = (s: string) => s.replace(/\s+/g, " ").trim();
/** Every query starts with a marker comment naming its tour (handy in logs, and how the test fakes route it). */
const wd = (key: string, body: string) => `#ia:tour:${key}\n${q(body)}`;
const LABEL = `SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }`;
const ISO = `OPTIONAL { ?item wdt:P17 ?c. ?c wdt:P297 ?iso. }`;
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
    from: { wikidata: wd("presidential-libraries", `SELECT ?item ?itemLabel ?coord ?iso ?links WHERE {
      ${ofClasses(["presidential library", "presidential museum"], "Q30", 1)} ${ISO} ${LABEL} } ORDER BY DESC(?links) LIMIT 100`), r: 0.5, limit: 60 } },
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
];

export const TOUR_DEF = new Map(TOUR_DEFS.map((t) => [t.key, t]));
/** The tours built from Wikidata: one build source each ("tour:<key>"), refreshed like the collections. */
export const TOUR_SOURCES = TOUR_DEFS.filter((t) => "wikidata" in t.from).map((t) => `tour:${t.key}`);
