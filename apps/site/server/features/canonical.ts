/**
 * The canonical place record (the atlas view of a place). Every useful fact we hold about it, from every source (Wikidata, the World
 * Bank, the final World Factbook, UNESCO's lists, OpenStreetMap, published rankings, our own research and the
 * authorities archive), arranged by theme (people, culture, economy, business, quality of life, health, education,
 * nature, land, getting around, moving there, government) and put in context.
 *
 * Like an atlas page that sets a country's figures beside the world's, each number says where it stands: its rank among
 * the same kind of place (countries worldwide; regions, metros and cities within their country; neighbourhoods within
 * their city), the share of peers it's above, the peers' median, and the figure for the place above it. The same record
 * serves the place page, the API and the downloadable atlas.
 */
import { sql } from "drizzle-orm";
import { db, queryRows } from "../db/client.js";
import * as od from "./opendata.js";

type Item = { prop: string; label: string };
/** The themes, in reading order. Each lists the app's own claims; researched criteria join by their group (GROUP_THEME). */
const THEMES: { id: string; label: string; blurb: string; props: Item[] }[] = [
  { id: "people", label: "People", blurb: "How many live here, how old, how urban, where they come from and what they speak.", props: [
    { prop: "population", label: "Population" }, { prop: "population_growth_pct", label: "Population growth (a year)" }, { prop: "density_per_km2", label: "Population density" },
    { prop: "urban_pct", label: "Living in cities" }, { prop: "median_age", label: "Median age" }, { prop: "aged_65_plus_pct", label: "Aged 65 and over" },
    { prop: "fertility_rate", label: "Births per woman" }, { prop: "migrants_pct", label: "Born abroad" }, { prop: "languages", label: "Languages" }] },
  { id: "culture", label: "Culture and heritage", blurb: "World Heritage, symbols, history and what the place is known for.", props: [
    { prop: "world_heritage_sites", label: "World Heritage sites" }, { prop: "unesco_cultural_sites", label: "Cultural World Heritage" }, { prop: "unesco_mixed_sites", label: "Mixed World Heritage" },
    { prop: "unesco_tentative_sites", label: "On the Tentative List" }, { prop: "michelin_stars", label: "Michelin stars" }, { prop: "national_symbols", label: "National symbols" },
    { prop: "national_anthem", label: "National anthem" }, { prop: "independence", label: "Independence" }, { prop: "inception", label: "Founded" }, { prop: "known_for", label: "Known for" },
    { prop: "nickname", label: "Nickname" }, { prop: "fun_fact", label: "Fun fact" }] },
  { id: "economy", label: "Economy", blurb: "Income, growth, prices, jobs and trade.", props: [
    { prop: "gdp_per_capita", label: "GDP per person" }, { prop: "gni_per_capita_ppp", label: "Income per person (at local prices)" }, { prop: "gdp_growth_pct", label: "Economic growth" },
    { prop: "inflation_pct", label: "Inflation" }, { prop: "price_level", label: "Price level (US = 1)" }, { prop: "unemployment_pct", label: "Unemployment" },
    { prop: "women_in_work_pct", label: "Women in the workforce" }, { prop: "gini", label: "Income inequality (Gini)" }, { prop: "exports_pct_gdp", label: "Exports (share of GDP)" },
    { prop: "tax_revenue_pct_gdp", label: "Tax revenue (share of GDP)" }, { prop: "tourist_arrivals", label: "International visitors" }] },
  { id: "business", label: "Business and work", blurb: "Starting and running a company, and employing people.", props: [
    { prop: "new_business_density", label: "New companies (per 1,000 adults)" }] },
  { id: "taxes", label: "Taxes", blurb: "What a person pays, and where the rate is set.", props: [] },
  { id: "cost", label: "Cost of living", blurb: "Prices, homes and rent.", props: [] },
  { id: "quality", label: "Quality of life", blurb: "Wellbeing, development, safety, clean air and published liveability rankings.", props: [
    { prop: "hdi", label: "Human Development Index" }, { prop: "life_expectancy", label: "Life expectancy" }, { prop: "homicides_per_100k", label: "Homicide rate" },
    { prop: "pm25", label: "Air pollution (PM2.5)" }, { prop: "safe_water_pct", label: "Safe drinking water" }, { prop: "electricity_access_pct", label: "Access to electricity" }] },
  { id: "health", label: "Health", blurb: "Doctors, hospitals, spending and outcomes.", props: [
    { prop: "physicians_per_1000", label: "Doctors" }, { prop: "hospital_beds_per_1000", label: "Hospital beds" }, { prop: "infant_mortality_per_1000", label: "Infant mortality" },
    { prop: "health_spending_pct_gdp", label: "Health spending (share of GDP)" }] },
  { id: "education", label: "Education", blurb: "Reading, university and spending on schools.", props: [
    { prop: "literacy_pct", label: "Adults who can read" }, { prop: "tertiary_enrolment_pct", label: "University enrolment" }, { prop: "education_spending_pct_gdp", label: "Education spending (share of GDP)" }] },
  { id: "connected", label: "Getting connected", blurb: "Internet, broadband and mobile.", props: [
    { prop: "internet_users_pct", label: "People online" }, { prop: "broadband_per_100", label: "Home broadband" }, { prop: "mobile_per_100", label: "Mobile subscriptions" }, { prop: "internet_code", label: "Internet domain" }] },
  { id: "nature", label: "Nature and environment", blurb: "Parks, protected land, forests, coast, trails and energy.", props: [
    { prop: "national_parks", label: "National parks" }, { prop: "unesco_natural_sites", label: "Natural World Heritage" }, { prop: "biosphere_reserves", label: "Biosphere Reserves" },
    { prop: "global_geoparks", label: "Global Geoparks" }, { prop: "botanical_gardens", label: "Botanical gardens" }, { prop: "forest_pct", label: "Forest cover" },
    { prop: "long_distance_trails", label: "Long-distance trails" }, { prop: "renewable_energy_pct", label: "Renewable energy" }, { prop: "environmental_issues", label: "Environmental issues" }] },
  { id: "land", label: "Land, climate and hazards", blurb: "Size, shape, height, climate and what nature can throw at it.", props: [
    { prop: "area_km2", label: "Area" }, { prop: "area_comparative", label: "Size, compared" }, { prop: "coastline_km", label: "Coastline" }, { prop: "elevation_m", label: "Elevation" },
    { prop: "highest_point", label: "Highest point" }, { prop: "lowest_point", label: "Lowest point" }, { prop: "mean_elevation", label: "Mean elevation" }, { prop: "climate", label: "Climate" },
    { prop: "terrain", label: "Terrain" }, { prop: "natural_hazards", label: "Natural hazards" }, { prop: "natural_resources", label: "Natural resources" }] },
  { id: "transport", label: "Getting around", blurb: "Airports, rail and roads.", props: [
    { prop: "airports", label: "Airports" }, { prop: "railways_km", label: "Railways" }, { prop: "roadways_km", label: "Roads" }] },
  { id: "moving", label: "Moving there", blurb: "Visas, remote-work permits and the rules for people who live on the road.", props: [] },
  { id: "government", label: "Government and how it works", blurb: "The name, the capital and how it is divided.", props: [
    { prop: "official_name", label: "Official name" }, { prop: "capital", label: "Capital" }, { prop: "continent", label: "Continent" }] },
];
const GROUP_THEME: Record<string, string> = { taxes: "taxes", legal: "government", cost: "cost", quality: "quality", health: "health", risk: "land", transport: "transport",
  nomad: "moving", residency: "moving", "company-tax": "business", "company-fees": "business", employing: "business", standard: "people", nature: "nature", culture: "culture",
  wellbeing: "quality", safety: "quality", connectivity: "connected", environment: "nature", economy: "economy", people: "people", visitors: "economy", education: "education" };

/** Who a place is compared with: the same kind, in the same scope. */
function peerScope(p: { kind: string; cc: string | null; parent_id: string | null }) {
  if (p.kind === "country") return { where: sql`kind = 'country'`, label: "countries" };
  if (p.kind === "neighbourhood" || p.kind === "street" || p.kind === "venue" || p.kind === "place") return { where: sql`kind = ${p.kind} and parent_id = ${p.parent_id}`, label: `${p.kind}s here` };
  return { where: sql`kind = ${p.kind} and cc = ${p.cc}`, label: `${({ region: "regions", metro: "metro areas", city: "cities" } as Record<string, string>)[p.kind] ?? `${p.kind}s`} in the country` };
}
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const num = (v: any) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/**
 * The canonical record for a place: built from its page (facts, chain, children), the research block, the authorities
 * and the rankings, with context for every number.
 */
export async function forPlace(pg: { place: any; chain: any[]; facts: Record<string, any>; children: any[]; sources: any[] },
  extra: { research?: any; authorities?: any; ranks?: any[] } = {}) {
  const p = pg.place, level = p.kind === "venue" ? "place" : p.kind;
  const r = od.release();
  // researched criteria (not those the app fills itself, which are already among the facts)
  const crits = r.criteria.filter((c) => od.appliesAt(c, level, p.cc) && !od.fromClaims(c, level));
  const researched = new Map<string, any>((extra.research?.groups ?? []).flatMap((g: any) => g.items).map((i: any) => [i.id, i]));
  const numericProps = [...new Set([...THEMES.flatMap((t) => t.props.map((x) => x.prop)), ...crits.map((c) => c.id)])]
    .filter((k) => num(pg.facts[k]?.value) != null || num(researched.get(k)?.value) != null);
  // every peer's value for each numeric fact, best source first, in one query
  const scope = peerScope(p);
  const peers = numericProps.length ? await queryRows<{ place_id: string; property: string; value: any }>(db(), sql`select distinct on (k.place_id, k.property) k.place_id, k.property, k.value
      from claims k where k.property = any(${sql.param(numericProps)}) and k.superseded_at is null and k.status = 'live' and jsonb_typeof(k.value) = 'number'
        and k.place_id in (select id from places where ${scope.where})
      order by k.place_id, k.property, case k.source_id when 'research' then 0 when 'worldbank' then 1 when 'wikidata' then 2 else 3 end, k.retrieved_at desc`) : [];
  const byProp = new Map<string, number[]>();
  for (const x of peers) (byProp.get(x.property) ?? byProp.set(x.property, []).get(x.property)!).push(Number(x.value));
  // the same facts for the place above (a state's figure beside the country's)
  const parent = pg.chain.at(-1);
  const up = parent && numericProps.length ? new Map((await queryRows<{ property: string; value: any }>(db(), sql`select distinct on (property) property, value from claims
      where place_id = ${parent.id} and property = any(${sql.param(numericProps)}) and superseded_at is null and status = 'live'
      order by property, case source_id when 'research' then 0 when 'worldbank' then 1 when 'wikidata' then 2 else 3 end, retrieved_at desc`)).map((x) => [x.property, x.value])) : new Map();
  const context = (prop: string, v: number | null, better?: string | null) => {
    const xs = byProp.get(prop);
    if (v == null || !xs || xs.length < 5) return up.has(prop) ? { parent: { name: parent.name, value: up.get(prop) } } : null;
    const above = xs.filter((x) => x < v).length, rank = xs.filter((x) => x > v).length + 1;
    return { rank, of: xs.length, above_pct: Math.round((above / xs.length) * 100), median: median(xs), scope: scope.label, better: better ?? null,
      ...(up.has(prop) ? { parent: { name: parent.name, value: up.get(prop) } } : {}) };
  };
  const critBy = new Map(r.criteria.map((c) => [c.id, c]));
  const themes = THEMES.map((t) => {
    const items: any[] = [];
    for (const x of t.props) {
      const f = pg.facts[x.prop];
      if (!f) continue;
      const top = f.claims[0], c = critBy.get(x.prop);
      items.push({ prop: x.prop, label: x.label, value: f.value, unit: f.unit, as_of: f.as_of, source: top?.source_name ?? top?.source, source_id: top?.source, url: top?.url ?? null,
        license: top?.license ?? null, others: f.claims.length - 1, context: context(x.prop, num(f.value), c?.better) });
    }
    for (const c of crits.filter((c) => GROUP_THEME[c.group] === t.id)) {
      const i = researched.get(c.id);
      if (!i || i.value == null || items.some((x) => x.prop === c.id)) continue;
      items.push({ prop: c.id, label: c.label, value: i.value, unit: c.unit, as_of: i.as_of, source: i.publisher ?? "Internet Adventurer research", source_id: "research", url: i.source_url,
        status: i.status, checked: i.checked, next_check: i.next_check, overdue: i.overdue, note: i.note, context: context(c.id, num(i.value), c.better) });
    }
    if (t.id === "government" && extra.authorities?.structure?.length) {
      for (const s of extra.authorities.structure) for (const tier of s.tiers) items.push({ prop: `tiers.${s.id}.${tier.level}`, label: tier.name, value: tier.count, unit: null, note: tier.notes ?? null, source: "Authorities archive", source_id: "research" });
    }
    if (t.id === "moving" && extra.authorities?.licences?.length) {
      for (const l of extra.authorities.licences.filter((l: any) => ["residency", "immigration_visas", "driver_license"].includes(l.topic))) items.push({ prop: `who.${l.topic}`, label: l.label, value: l.items.map((x: any) => x.authority_name).join("; "), unit: null, source: "Authorities archive", source_id: "research", url: l.items[0]?.url ?? null });
    }
    return { id: t.id, label: t.label, blurb: t.blurb, items };
  }).filter((t) => t.items.length);
  const ranks = Object.keys(pg.facts).filter((k) => k.startsWith("rank.")).map((k) => ({ ranking: k.slice(5), rank: pg.facts[k].value?.rank, of: pg.facts[k].value?.of, edition: pg.facts[k].as_of, url: pg.facts[k].claims[0]?.url ?? null }));
  const children = Object.entries(pg.children.reduce((m: Record<string, number>, c: any) => ({ ...m, [c.kind]: (m[c.kind] ?? 0) + 1 }), {})).map(([kind, count]) => ({ kind, count }));
  const items = themes.flatMap((t) => t.items);
  return { place: { id: p.id, name: p.name, kind: p.kind, cc: p.cc, code: p.code, slug: p.slug, parent: parent ? { id: parent.id, name: parent.name, slug: parent.slug } : null },
    themes, published_ranks: ranks, profile_ranks: extra.ranks ?? [], children,
    totals: { facts: items.length, themes: themes.length, in_context: items.filter((x) => x.context?.rank).length, sources: new Set(items.map((x) => x.source_id)).size },
    sources: pg.sources, release: r.version };
}
