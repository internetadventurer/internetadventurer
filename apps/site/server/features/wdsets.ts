/**
 * Open-data collections from Wikidata, defined declaratively. Each set names its classes (with the English label we
 * expect, so a wrong or merged class is caught and looked up by label instead), how notable a place must be (number of
 * Wikipedia editions), and optionally a ranking property (height, visitors, capacity, population, founding year).
 * Special sets: national capitals, megacities, film locations. Derived: off the beaten path (built from other sets).
 */
export type WdSet = {
  key: string;                  // also the source and collection key
  title: string; group: string; section: "wonders" | "tastes"; source: string; r: number;
  classes?: { q: string; label: RegExp; lookup: string }[];
  subclasses?: boolean; minLinks?: number; limit?: number;
  rank?: { prop: string; order: "asc" | "desc"; unit?: string; label: string };
  open?: boolean;               // still operating (no dissolved/closed date)
  special?: "capitals" | "megacities" | "films" | "off_path";
  weight?: number;              // value in Next journeys (0 = not a reason to travel)
};

const C = (q: string, label: RegExp, lookup: string) => ({ q, label, lookup });

export const WD_SETS: WdSet[] = [
  // ── Wonders: scenic & curious
  { key: "scenic_views", title: "Scenic Views & Lookouts", group: "Scenic & curious", section: "wonders", source: "Wikidata (most notable)", r: 1.5,
    classes: [C("Q6017969", /viewpoint|vista|lookout/i, "scenic viewpoint"), C("Q1440300", /observation tower/i, "observation tower")],
    minLinks: 4, limit: 400, weight: 1.2 },
  { key: "oddities", title: "Oddities & Curiosities", group: "Scenic & curious", section: "wonders", source: "Wikidata (follies, ghost towns, natural arches, sinkholes)", r: 1.5,
    classes: [C("Q17715832", /folly/i, "folly"), C("Q74047", /ghost town/i, "ghost town"), C("Q1199327", /natural arch/i, "natural arch"),
      C("Q1186761", /sinkhole/i, "sinkhole")], minLinks: 4, limit: 400, weight: 1 },
  { key: "off_path", title: "Off the Beaten Path", group: "Scenic & curious", section: "wonders", source: "Remarkable places far from the big cities", r: 2,
    special: "off_path", weight: 1.5 },
  // ── Wonders: built world
  { key: "skylines", title: "Skylines: Tallest Buildings", group: "Built world", section: "wonders", source: "Wikidata, ranked by height", r: 0.5,
    classes: [C("Q11303", /skyscraper/i, "skyscraper")], minLinks: 3, limit: 150, rank: { prop: "P2048", order: "desc", unit: "m", label: "height" }, weight: 0.5 },
  { key: "castles_palaces", title: "Castles, Palaces & Lighthouses", group: "Built world", section: "wonders", source: "Wikidata (most notable)", r: 1,
    classes: [C("Q23413", /castle/i, "castle"), C("Q16560", /palace/i, "palace"), C("Q39715", /lighthouse/i, "lighthouse")], minLinks: 25, limit: 500, weight: 1 },
  { key: "visited_museums", title: "Most-Visited Museums", group: "Built world", section: "wonders", source: "Wikidata, ranked by yearly visitors", r: 0.6,
    classes: [C("Q33506", /^museum$/i, "museum")], subclasses: true, minLinks: 10, limit: 150, rank: { prop: "P1174", order: "desc", label: "visitors a year" }, weight: 1 },
  { key: "stadiums", title: "Great Stadiums", group: "Built world", section: "wonders", source: "Wikidata, ranked by capacity", r: 0.6,
    classes: [C("Q483110", /stadium/i, "stadium")], minLinks: 15, limit: 150, rank: { prop: "P1083", order: "desc", label: "seats" }, weight: 0.3 },
  { key: "capitals", title: "National Capitals", group: "Built world", section: "wonders", source: "Wikidata", r: 12, special: "capitals", weight: 0 },
  { key: "megacities", title: "Megacities", group: "Built world", section: "wonders", source: "Wikidata, ranked by population", r: 25, special: "megacities", limit: 60, weight: 0 },
  // ── Wonders: natural world
  { key: "waterfalls_volcanoes", title: "Waterfalls, Volcanoes & Hot Springs", group: "Natural world", section: "wonders", source: "Wikidata (most notable)", r: 3,
    classes: [C("Q34038", /waterfall/i, "waterfall"), C("Q8072", /volcano/i, "volcano"), C("Q177380", /hot spring/i, "hot spring")], minLinks: 15, limit: 500, weight: 1.2 },
  { key: "beaches_islands", title: "Beaches, Islands & Dark Skies", group: "Natural world", section: "wonders", source: "Wikidata (most notable)", r: 3,
    classes: [C("Q40080", /beach/i, "beach"), C("Q23442", /^island$/i, "island"), C("Q1189441", /dark.sky/i, "dark-sky preserve")], minLinks: 25, limit: 500, weight: 0.8 },
  // ── Wonders: culture
  { key: "film_locations", title: "Film Locations", group: "Culture", section: "wonders", source: "Wikidata filming locations, by number of films", r: 1,
    special: "films", limit: 300, weight: 0.4 },
  { key: "oldest_venues", title: "Oldest Restaurants, Bars & Cafés", group: "Culture", section: "wonders", source: "Wikidata, by founding year (still open)", r: 0.3,
    classes: [C("Q11707", /restaurant/i, "restaurant"), C("Q187456", /^bar$/i, "bar"), C("Q30022", /coffee/i, "coffeehouse"), C("Q212198", /pub/i, "pub")],
    minLinks: 2, limit: 200, open: true, rank: { prop: "P571", order: "asc", label: "founded" }, weight: 0.3 },
  // ── Wonders: culture and strolls (moved from Tastes; keys kept so visits carry over)
  { key: "taste_culture", title: "Theatres, Opera & Concert Halls", group: "Culture", section: "wonders", source: "Wikidata (most notable)", r: 0.3,
    classes: [C("Q24354", /theat/i, "theatre"), C("Q153562", /opera house/i, "opera house"), C("Q1060829", /concert hall/i, "concert hall")], minLinks: 8, limit: 600 },
  { key: "taste_stroll", title: "Promenades, Plazas & Piers", group: "Strolls", section: "wonders", source: "Wikidata (most notable)", r: 0.8,
    classes: [C("Q174782", /square/i, "town square"), C("Q1123087", /promenade/i, "promenade"), C("Q863454", /pier/i, "pier"),
      C("Q7316896", /pedestrian/i, "pedestrian street")], minLinks: 8, limit: 600 },
  // ── Tastes (the world's notable places; the best in your own cities come from Foursquare). Wrong class ids are
  // caught by their label check and looked up by name, so a lookup label is the source of truth.
  // Stay & play
  { key: "taste_stay", title: "Legendary Hotels", group: "Stay & play", section: "tastes", source: "Wikidata (most notable)", r: 0.3,
    classes: [C("Q27686", /hotel/i, "hotel")], minLinks: 8, limit: 700 },
  { key: "taste_resorts", title: "Resorts & Spas", group: "Stay & play", section: "tastes", source: "Wikidata (most notable)", r: 1.5,
    classes: [C("Q1076486", /resort/i, "resort"), C("Q1500350", /^spa$/i, "spa")], minLinks: 6, limit: 400 },
  { key: "taste_play", title: "Theme, Amusement & Water Parks", group: "Stay & play", section: "tastes", source: "Wikidata (most notable)", r: 1.5,
    classes: [C("Q194195", /amusement park/i, "amusement park"), C("Q2416723", /theme park/i, "theme park"), C("Q740326", /water park/i, "water park")],
    minLinks: 5, limit: 500, open: true },
  // Eat
  { key: "taste_eat", title: "Celebrated Restaurants", group: "Eat", section: "tastes", source: "Wikidata (most notable, still open)", r: 0.2,
    classes: [C("Q11707", /restaurant/i, "restaurant")], minLinks: 4, limit: 700, open: true },
  { key: "taste_cafes", title: "Famous Cafés & Tea Houses", group: "Eat", section: "tastes", source: "Wikidata (most notable, still open)", r: 0.2,
    classes: [C("Q30022", /coffee ?house|caf/i, "coffeehouse"), C("Q1072812", /tea ?house/i, "tea house")], minLinks: 3, limit: 400, open: true },
  { key: "taste_markets", title: "Food Markets & Food Halls", group: "Eat", section: "tastes", source: "Wikidata (most notable)", r: 0.4,
    classes: [C("Q1440476", /market hall/i, "market hall"), C("Q5465545", /food hall/i, "food hall"), C("Q1192284", /food court/i, "food court")],
    minLinks: 4, limit: 400 },
  // Drinks
  { key: "taste_drink", title: "Cocktail Bars & Speakeasies", group: "Drinks", section: "tastes", source: "Wikidata (most notable, still open)", r: 0.2,
    classes: [C("Q187456", /^bar$/i, "bar"), C("Q5139938", /cocktail bar/i, "cocktail bar"), C("Q1366839", /speakeasy/i, "speakeasy")],
    minLinks: 3, limit: 400, open: true },
  { key: "taste_wine", title: "Wine Bars & Wineries", group: "Drinks", section: "tastes", source: "Wikidata (most notable, still open)", r: 0.5,
    classes: [C("Q2416692", /wine bar/i, "wine bar"), C("Q156362", /winery/i, "winery"), C("Q1131686", /wine cellar/i, "wine cellar")],
    minLinks: 3, limit: 400, open: true },
  { key: "taste_beer", title: "Beer Halls, Beer Gardens & Breweries", group: "Drinks", section: "tastes", source: "Wikidata (most notable, still open)", r: 0.3,
    classes: [C("Q857909", /beer hall/i, "beer hall"), C("Q857946", /beer garden/i, "beer garden"), C("Q131734", /brewery/i, "brewery"),
      C("Q1400264", /brewpub/i, "brewpub")], minLinks: 3, limit: 400, open: true },
  // Nightlife
  { key: "taste_night", title: "Nightclubs", group: "Nightlife", section: "tastes", source: "Wikidata (most notable)", r: 0.3,
    classes: [C("Q622425", /nightclub/i, "nightclub"), C("Q1196971", /discoth/i, "discothèque")], minLinks: 4, limit: 400, open: true },
  { key: "taste_lounges", title: "Lounges & Jazz Clubs", group: "Nightlife", section: "tastes", source: "Wikidata (most notable)", r: 0.2,
    classes: [C("Q1569860", /jazz club/i, "jazz club"), C("Q2099521", /piano bar/i, "piano bar"), C("Q8719053", /music venue/i, "music venue")],
    minLinks: 5, limit: 400, open: true },
  { key: "taste_pubs", title: "Legendary Pubs", group: "Nightlife", section: "tastes", source: "Wikidata (most notable, still open)", r: 0.2,
    classes: [C("Q212198", /pub/i, "pub")], minLinks: 3, limit: 400, open: true },
  { key: "taste_comedy", title: "Comedy Clubs & Cabarets", group: "Nightlife", section: "tastes", source: "Wikidata (most notable)", r: 0.2,
    classes: [C("Q5151225", /comedy club/i, "comedy club"), C("Q131183", /cabaret/i, "cabaret")], minLinks: 2, limit: 300, open: true },
  { key: "taste_circus", title: "Circuses & Cirque Shows", group: "Nightlife", section: "tastes", source: "Curated, plus Wikidata circus buildings", r: 0.4,
    classes: [C("Q1059324", /circus/i, "circus building")], minLinks: 2, limit: 200 },
  { key: "taste_party", title: "Party Streets & Nightlife Districts", group: "Nightlife", section: "tastes", source: "Curated, plus Wikidata entertainment districts", r: 0.6,
    classes: [C("Q5379945", /entertainment district/i, "entertainment district")], minLinks: 3, limit: 200 },
];
export const WD_SET = new Map(WD_SETS.map((s) => [s.key, s]));

const q = (s: string) => s.replace(/\s+/g, " ");
/** The English label of each class (to check our class IDs still mean what we think). */
export const labelsQ = (qs: string[]) => q(`SELECT ?c ?l WHERE { VALUES ?c { ${qs.map((x) => `wd:${x}`).join(" ")} }
  ?c rdfs:label ?l. FILTER(lang(?l) = "en") }`);
/** A class by its English label: the best-known item with that label that is itself a class. */
export const lookupQ = (label: string) => q(`SELECT ?c ?s WHERE { ?c rdfs:label "${label.replace(/"/g, "")}"@en; wdt:P279 ?sup;
  wikibase:sitelinks ?s. } ORDER BY DESC(?s) LIMIT 1`);

/** The query for a set, once its classes are known. Returns ?item ?itemLabel ?coord ?iso ?links (?v when ranked). */
export function setQuery(s: WdSet, classes: string[]): string {
  if (s.special === "capitals") return q(`SELECT ?item ?itemLabel ?coord ?iso ?links WHERE { ?country wdt:P31 wd:Q6256; wdt:P36 ?item; wdt:P297 ?iso.
    ?item wdt:P625 ?coord; wikibase:sitelinks ?links. SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }`);
  if (s.special === "megacities") return q(`SELECT ?item ?itemLabel ?coord ?iso ?links ?v WHERE { VALUES ?t { wd:Q1637706 wd:Q200250 }
    ?item wdt:P31 ?t; wdt:P1082 ?v; wdt:P625 ?coord; wikibase:sitelinks ?links. FILTER(?v > 5000000)
    OPTIONAL { ?item wdt:P17 ?c. ?c wdt:P297 ?iso. } SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }
    ORDER BY DESC(?v) LIMIT ${s.limit ?? 60}`);
  if (s.special === "films") return q(`SELECT ?item ?itemLabel ?coord ?iso (COUNT(DISTINCT ?film) AS ?v) (SAMPLE(?links0) AS ?links) WHERE {
    ?film wdt:P31 wd:Q11424; wdt:P915 ?item. ?item wdt:P625 ?coord; wikibase:sitelinks ?links0.
    OPTIONAL { ?item wdt:P17 ?c. ?c wdt:P297 ?iso. } SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }
    GROUP BY ?item ?itemLabel ?coord ?iso HAVING(COUNT(DISTINCT ?film) >= 3) ORDER BY DESC(?v) LIMIT ${s.limit ?? 300}`);
  const rank = s.rank ? `?item wdt:${s.rank.prop} ?v.` : "";
  const open = s.open ? `FILTER NOT EXISTS { ?item wdt:P576 [] } FILTER NOT EXISTS { ?item wdt:P3999 [] }` : "";
  return q(`SELECT ?item ?itemLabel ?coord ?iso ?links ${s.rank ? "?v" : ""} WHERE {
    VALUES ?cls { ${classes.map((c) => `wd:${c}`).join(" ")} }
    ?item ${s.subclasses ? "wdt:P31/wdt:P279?" : "wdt:P31"} ?cls; wdt:P625 ?coord; wikibase:sitelinks ?links. ${rank}
    FILTER(?links >= ${s.minLinks ?? 1}) ${open}
    OPTIONAL { ?item wdt:P17 ?c. ?c wdt:P297 ?iso. } SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }
    ORDER BY ${s.rank ? `${s.rank.order.toUpperCase()}(?v)` : "DESC(?links)"} LIMIT ${(s.limit ?? 300) * 2}`);
}
