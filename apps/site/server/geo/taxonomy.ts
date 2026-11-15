/** Countries, regions and tourist-oriented category groups (GeoNames extract in data/geo_small.json.gz). */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import macrosData from "../data/macros.json" with { type: "json" };

type Country = { name: string; continentcode?: string; isonumeric?: number; iso3?: string; [k: string]: unknown };
let geo: { countries: Record<string, Country> } | undefined;

function data() {
  geo ??= JSON.parse(gunzipSync(readFileSync(new URL("../data/geo_small.json.gz", import.meta.url))).toString());
  return geo!;
}

const MIDDLE_EAST = new Set(["AE", "BH", "IL", "IQ", "IR", "JO", "KW", "LB", "OM", "PS", "QA", "SA", "SY", "YE"]);
const EUROPE_EXTRA = new Set(["TR", "CY", "GE", "AM", "AZ", "RU"]); // transcontinental: grouped with Europe

export const countries = () => data().countries;

export function countryName(cc?: string | null): string {
  if (!cc) return "Unknown";
  return countries()[cc.toUpperCase()]?.name ?? cc.toUpperCase();
}

export function regionOf(cc?: string | null): string {
  if (!cc) return "Unknown";
  const c = cc.toUpperCase();
  if (c === "US") return "USA";
  if (EUROPE_EXTRA.has(c)) return "Europe";
  if (MIDDLE_EAST.has(c)) return "Middle East & Africa";
  const cont = countries()[c]?.continentcode;
  return ({ EU: "Europe", AS: "Asia", NA: "Americas (ex-USA)", SA: "Americas (ex-USA)", AF: "Middle East & Africa",
    OC: "Oceania", AN: "Oceania" } as Record<string, string>)[cont ?? ""] ?? "Unknown";
}

export function km(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const p = Math.PI / 180;
  const h = Math.sin(((bLat - aLat) * p) / 2) ** 2
    + Math.cos(aLat * p) * Math.cos(bLat * p) * Math.sin(((bLng - aLng) * p) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

// ---- category groups --------------------------------------------------------------------------------------

const RULES: [string, RegExp][] = [
  ["Hotels & Stays", /hotel|hostel|resort|motel|\binn\b|bed & breakfast|b&b|lodg|guest ?house|vacation rental|boarding house|ryokan/i],
  ["Cafés & Bakeries", /caf[eé]|coffee|bakery|patisserie|pastry|tea ?room|tea house|dessert|ice cream|gelat|donut|cupcake|juice|creperie|bagel|chocolate|frozen yogurt/i],
  ["Bars & Nightlife", /\bbar\b|bars\b|pub\b|brewery|winery|wine|cocktail|speakeasy|lounge|night ?club|nightlife|beer|sake|distillery|karaoke|tiki|hookah|taproom|izakaya|biergarten|beer garden/i],
  ["Museums & Culture", /museum|gallery|\bart\b|arts\b|theater|theatre|opera|concert|library|cultural|exhibit|performing|planetarium|aquarium|symphony|jazz/i],
  ["Sights & Landmarks", /monument|landmark|historic|castle|palace|church|cathedral|basilica|temple|mosque|shrine|synagogue|chapel|monastery|spiritual|bridge|plaza|square|tower|ruins|memorial|fort|lighthouse|scenic|lookout|observation|government building|capitol|city hall|street|neighborhood|town|village|city|pier|harbor|canal/i],
  ["Nature, Parks & Beaches", /park|beach|garden|mountain|lake|trail|forest|island|waterfall|river|bay|nature|volcano|canyon|cave|hot spring|reservoir|valley|desert|reef|glacier|field|outdoor|dive|surf|campground|vineyard|botanical|cliff|summit|national/i],
  ["Shopping & Markets", /market|shop|store|mall|boutique|bookstore|souvenir|flea|bazaar|deli|grocery|supermarket|butcher|cheese|wine shop|outlet|department/i],
  ["Activities & Entertainment", /stadium|arena|zoo|theme park|amusement|water park|spa|gym|golf|ski|casino|cinema|movie|bowling|sport|race|track|pool|music venue|festival|event|club|tour|attraction|escape room|arcade|stables|marina/i],
  ["Food", /restaurant|food|steak|pizza|burger|sushi|ramen|noodle|bbq|barbecue|taco|diner|bistro|brasserie|trattoria|tapas|grill|seafood|kitchen|eatery|breakfast|brunch|sandwich|dumpling|fried chicken|hot dog|snack|gastropub|buffet|cuisine|joint|place|truck|churrasc|tavern|osteria|chophouse|deli/i],
];

const TOP_FALLBACK: Record<string, string> = {
  Food: "Food", "Nightlife Spot": "Bars & Nightlife", "Arts & Entertainment": "Activities & Entertainment",
  "Outdoors & Recreation": "Nature, Parks & Beaches", "Shop & Service": "Shopping & Markets",
  "Travel & Transport": "Other", "College & University": "Other", Event: "Activities & Entertainment",
  "Professional & Other Places": "Other", Residence: "Other",
  "Dining and Drinking": "Food", "Arts and Entertainment": "Activities & Entertainment",
  "Landmarks and Outdoors": "Nature, Parks & Beaches", Retail: "Shopping & Markets",
  "Sports and Recreation": "Activities & Entertainment", "Travel and Transportation": "Other",
};

export function categoryGroup(name?: string | null, topName?: string | null): string {
  const n = name ?? "";
  if (/airport|train station|bus|metro|subway|office|coworking|home|residential|hospital|school|university|parking|gas station|bank|atm|car rental/i.test(n)
      && !/lounge|bar/i.test(n)) return "Other";
  for (const [g, rx] of RULES) if (rx.test(n)) return g;
  return TOP_FALLBACK[topName ?? ""] ?? "Other";
}

// ---- macro-regions (level above states/regions) -----------------------------------------------------------
const MACROS = macrosData.macros as Record<string, Record<string, string>>;
export const MACRO_EN = macrosData.macro_en as Record<string, string>;

export function macroOf(cc?: string | null, region?: string | null): string | null {
  if (!cc || !region) return null;
  return MACROS[cc.toUpperCase()]?.[region] ?? null;
}
