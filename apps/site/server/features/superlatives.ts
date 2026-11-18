/**
 * Fun facts that are true and provable: "Home to the most World Heritage sites in Europe", "3rd most populous city in
 * Japan". Each is computed from stored claims and carries the comparison behind it, so the page can show its working.
 *
 * Guardrails before anything is stated:
 *   - at least MIN_PEERS comparable places with a value (a "most" among three isn't a fact worth stating);
 *   - for "the most", a lead over second place of at least LEAD (1%); otherwise it says "tied";
 *   - only ranks 1 to 3, and only properties where bigger is unambiguous (no crime or "worst" rankings);
 *   - the year each value describes is shown when the peers' years differ.
 */
import { sql } from "drizzle-orm";
import { db, queryRows } from "../db/client.js";

const MIN_PEERS = 5, LEAD = 0.01;
/** How to say it: {k} is the kind of place (country, region, city). */
const PROPS: Record<string, string> = {
  population: "most populous {k}", area_km2: "largest {k} by area", world_heritage_sites: "{k} with the most World Heritage sites",
  national_parks: "{k} with the most national parks", botanical_gardens: "{k} with the most botanical gardens", coastline_km: "{k} with the longest coastline",
  life_expectancy: "{k} with the longest life expectancy", hdi: "{k} with the highest Human Development Index", forest_pct: "most forested {k} (share of land)",
  internet_users_pct: "most connected {k} (share online)", tourist_arrivals: "most visited {k} (international arrivals)", elevation_m: "highest {k}",
  physicians_per_1000: "{k} with the most doctors per person", hospital_beds_per_1000: "{k} with the most hospital beds per person",
  broadband_per_100: "{k} with the most home broadband per person", renewable_energy_pct: "{k} with the largest share of renewable energy",
  // UNESCO in full, park systems and trails (world.ts); never "the most sites in danger" (no worst rankings)
  unesco_cultural_sites: "{k} with the most cultural World Heritage sites", unesco_natural_sites: "{k} with the most natural World Heritage sites",
  unesco_mixed_sites: "{k} with the most mixed World Heritage sites", unesco_tentative_sites: "{k} with the most sites on UNESCO's Tentative List",
  biosphere_reserves: "{k} with the most UNESCO Biosphere Reserves", global_geoparks: "{k} with the most UNESCO Global Geoparks",
  long_distance_trails: "{k} with the most long-distance trails",
};
/** Neighbourhoods compare with the others in their city, streets with the city's other famous streets (same guardrails). */
const LOCAL_PROPS: Record<string, Record<string, string>> = {
  neighbourhood: { population: "most populous {k}", area_km2: "largest {k} by area" },
  street: { length_m: "longest {k}" },
};
const SOURCE_PREF: Record<string, string[]> = { population: ["worldbank", "wikidata"], life_expectancy: ["worldbank", "wikidata"] };
const ordinal = (n: number) => { const s = ["th", "st", "nd", "rd"], v = n % 100; return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`; };

type Row = { place_id: string; name: string; slug: string; value: any; as_of: string | null; source_id: string };
/** Places compare with the same type of place in the same city: "the tallest skyscraper in Madrid". */
const PLACE_PROPS: Record<string, string> = { height_m: "tallest {t}", visitors_per_year: "most visited {t}" };
async function values(prop: string, kind: string, scope: { parent?: string; cc?: string; continent?: string; type?: string }) {
  const rows = await queryRows<Row>(db(), sql`select c.place_id, p.name, p.slug, c.value, c.as_of, c.source_id from claims c join places p on p.id = c.place_id
    where c.property = ${prop} and c.superseded_at is null and c.status = 'live' and p.kind = ${kind}
      ${scope.parent ? sql`and p.parent_id = ${scope.parent}` : sql``} ${scope.cc ? sql`and p.cc = ${scope.cc}` : sql``}
      ${scope.type ? sql`and exists (select 1 from claims t where t.place_id = p.id and t.property = 'type' and t.superseded_at is null and t.value = ${JSON.stringify(scope.type)}::jsonb)` : sql``}
      ${scope.continent ? sql`and exists (select 1 from claims k where k.place_id = p.id and k.property = 'continent' and k.superseded_at is null and k.value @> ${JSON.stringify(scope.continent)}::jsonb)` : sql``}`);
  const pref = SOURCE_PREF[prop] ?? [];
  const pos = (s: string) => { const i = pref.indexOf(s); return i < 0 ? 99 : i; };
  const by = new Map<string, Row>();
  for (const r of rows) { const cur = by.get(r.place_id); if (typeof r.value === "number" && (!cur || pos(r.source_id) < pos(cur.source_id))) by.set(r.place_id, r); }
  return [...by.values()].sort((a, b) => b.value - a.value);
}

type Superlative = { text: string; property: string; rank: number; of: number; scope: string; tied: boolean;
  value: number; as_of: string | null; source: string; runner_up?: { name: string; slug: string; value: number } };

/** Superlatives for one place among its peers: countries in the world and on their continent; regions and cities in their country. */
export async function forPlace(p: { id: string; kind: string; name: string; cc: string | null; parent_id: string | null }, continents?: string[] | string | null) {
  const conts = Array.isArray(continents) ? continents : continents ? [continents] : [];
  const scopes: { label: string; kind: string; scope: Parameters<typeof values>[2] }[] =
    p.kind === "country" ? [{ label: "in the world", kind: "country", scope: {} }, ...conts.map((continent) => ({ label: `in ${continent}`, kind: "country", scope: { continent } }))]
    : p.kind === "region" ? [{ label: `in ${await nameOf(p.parent_id)}`, kind: "region", scope: { parent: p.parent_id ?? undefined } }]
    : p.kind === "neighbourhood" || p.kind === "street" ? [{ label: `in ${await nameOf(p.parent_id)}`, kind: p.kind, scope: { parent: p.parent_id ?? undefined } }]
    : [{ label: `in ${await countryName(p.cc)}`, kind: "city", scope: { cc: p.cc ?? undefined } }];
  const out: Superlative[] = [];
  if (p.kind === "place") {
    const [t] = await queryRows<{ v: string }>(db(), sql`select value #>> '{}' v from claims where place_id = ${p.id} and property = 'type' and superseded_at is null limit 1`);
    const city = await nameOf(p.parent_id);
    if (t?.v) for (const [prop, words] of Object.entries(PLACE_PROPS)) {
      const list = await values(prop, "place", { parent: p.parent_id ?? undefined, type: t.v });
      const i = list.findIndex((r) => r.place_id === p.id);
      if (list.length < 3 || i < 0 || i > 2) continue;   // fewer peers than a country comparison, but still a real field
      const what = words.replace("{t}", t.v), next = list[i + 1], prev = list[i - 1];
      out.push({ text: i === 0 ? `The ${what} in ${city}` : `${ordinal(i + 1)} ${what} in ${city}`, property: prop, rank: i + 1, of: list.length, scope: `in ${city}`, tied: false,
        value: list[i].value, as_of: list[i].as_of, source: list[i].source_id, runner_up: i === 0 && next ? { name: next.name, slug: next.slug, value: next.value } : prev ? { name: prev.name, slug: prev.slug, value: prev.value } : undefined });
    }
    return out;
  }
  for (const [prop, words] of Object.entries(LOCAL_PROPS[p.kind] ?? PROPS)) for (const s of scopes) {
    const list = await values(prop, s.kind, s.scope);
    if (list.length < MIN_PEERS) continue;
    const i = list.findIndex((r) => r.place_id === p.id);
    if (i < 0 || i > 2) continue;
    const me = list[i], next = list[i + 1], prev = list[i - 1];
    const tied = (i === 0 && next && (me.value - next.value) / Math.max(Math.abs(me.value), 1e-9) < LEAD) || (prev && (prev.value - me.value) / Math.max(Math.abs(prev.value), 1e-9) < LEAD);
    const what = words.replace("{k}", s.kind);
    const phrase = i === 0 ? `${tied ? "Tied as the" : "The"} ${what} ${s.label}` : `${ordinal(i + 1)} ${what} ${s.label}`;
    out.push({ text: phrase.charAt(0).toUpperCase() + phrase.slice(1), property: prop, rank: i + 1, of: list.length, scope: s.label, tied: Boolean(tied),
      value: me.value, as_of: me.as_of, source: me.source_id, runner_up: i === 0 && next ? { name: next.name, slug: next.slug, value: next.value } : prev ? { name: prev.name, slug: prev.slug, value: prev.value } : undefined });
  }
  // a share: "N of the world's M World Heritage sites"
  if (p.kind === "country") {
    const all = await values("world_heritage_sites", "country", {});
    const me = all.find((r) => r.place_id === p.id);
    const total = all.reduce((a, r) => a + r.value, 0);
    if (me && total > 0 && me.value > 0) out.push({ text: `Home to ${me.value} of the world's ${total} World Heritage sites (${((me.value / total) * 100).toFixed(1)}%)`,
      property: "world_heritage_sites", rank: all.indexOf(me) + 1, of: all.length, scope: "in the world", tied: false, value: me.value, as_of: me.as_of, source: me.source_id });
  }
  return out.sort((a, b) => a.rank - b.rank).slice(0, 12);
}

async function nameOf(id: string | null) { if (!id) return "its country"; const [r] = await queryRows<{ name: string }>(db(), sql`select name from places where id = ${id}`); return r?.name ?? "its country"; }
async function countryName(cc: string | null) { if (!cc) return "its country"; const [r] = await queryRows<{ name: string }>(db(), sql`select name from places where kind = 'country' and cc = ${cc} limit 1`); return r?.name ?? "its country"; }

/** The top places for one property among a kind of place, for the world and continent views: only with at least
 * MIN_PEERS values, and only properties where bigger is unambiguous (the PROPS list). */
export async function leaders(prop: string, kind: string, scope: { continent?: string; cc?: string } = {}, n = 3) {
  const words = PROPS[prop];
  if (!words) return null;
  const list = await values(prop, kind, scope);
  if (list.length < MIN_PEERS) return null;
  return { property: prop, what: words.replace("{k}", kind), of: list.length,
    top: list.slice(0, n).map((r, i) => ({ rank: i + 1, id: r.place_id, name: r.name, slug: r.slug, value: r.value, as_of: r.as_of, source: r.source_id })) };
}
