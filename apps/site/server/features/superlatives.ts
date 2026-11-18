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
const PROPS: Record<string, { most: string; least?: string; unit?: string }> = {
  population: { most: "most populous" }, area_km2: { most: "largest by area" },
  world_heritage_sites: { most: "home to the most World Heritage sites" }, national_parks: { most: "home to the most national parks" },
  botanical_gardens: { most: "home to the most botanical gardens" }, coastline_km: { most: "longest coastline" },
  life_expectancy: { most: "longest life expectancy" }, hdi: { most: "highest Human Development Index" },
  forest_pct: { most: "most forested (share of land)" }, internet_users_pct: { most: "most connected (share online)" },
  tourist_arrivals: { most: "most visited (international arrivals)" }, elevation_m: { most: "highest elevation" },
};
const SOURCE_PREF: Record<string, string[]> = { population: ["worldbank", "wikidata"], life_expectancy: ["worldbank", "wikidata"] };
const ordinal = (n: number) => { const s = ["th", "st", "nd", "rd"], v = n % 100; return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`; };

type Row = { place_id: string; name: string; slug: string; value: any; as_of: string | null; source_id: string };
async function values(prop: string, kind: string, scope: { parent?: string; cc?: string; continent?: string }) {
  const rows = await queryRows<Row>(db(), sql`select c.place_id, p.name, p.slug, c.value, c.as_of, c.source_id from claims c join places p on p.id = c.place_id
    where c.property = ${prop} and c.superseded_at is null and c.status = 'live' and p.kind = ${kind}
      ${scope.parent ? sql`and p.parent_id = ${scope.parent}` : sql``} ${scope.cc ? sql`and p.cc = ${scope.cc}` : sql``}
      ${scope.continent ? sql`and exists (select 1 from claims k where k.place_id = p.id and k.property = 'continent' and k.superseded_at is null and k.value = ${JSON.stringify(scope.continent)}::jsonb)` : sql``}`);
  const pref = SOURCE_PREF[prop] ?? [];
  const pos = (s: string) => { const i = pref.indexOf(s); return i < 0 ? 99 : i; };
  const by = new Map<string, Row>();
  for (const r of rows) { const cur = by.get(r.place_id); if (typeof r.value === "number" && (!cur || pos(r.source_id) < pos(cur.source_id))) by.set(r.place_id, r); }
  return [...by.values()].sort((a, b) => b.value - a.value);
}

type Superlative = { text: string; property: string; rank: number; of: number; scope: string; tied: boolean;
  value: number; as_of: string | null; source: string; runner_up?: { name: string; slug: string; value: number } };

/** Superlatives for one place among its peers: countries in the world and on their continent; regions and cities in their country. */
export async function forPlace(p: { id: string; kind: string; name: string; cc: string | null; parent_id: string | null }, continent?: string | null) {
  const scopes: { label: string; kind: string; scope: Parameters<typeof values>[2] }[] =
    p.kind === "country" ? [{ label: "in the world", kind: "country", scope: {} }, ...(continent ? [{ label: `in ${continent}`, kind: "country", scope: { continent } }] : [])]
    : p.kind === "region" ? [{ label: `in ${await nameOf(p.parent_id)}`, kind: "region", scope: { parent: p.parent_id ?? undefined } }]
    : [{ label: `in ${await countryName(p.cc)}`, kind: "city", scope: { cc: p.cc ?? undefined } }];
  const out: Superlative[] = [];
  for (const [prop, words] of Object.entries(PROPS)) for (const s of scopes) {
    const list = await values(prop, s.kind, s.scope);
    if (list.length < MIN_PEERS) continue;
    const i = list.findIndex((r) => r.place_id === p.id);
    if (i < 0 || i > 2) continue;
    const me = list[i], next = list[i + 1], prev = list[i - 1];
    const tied = (i === 0 && next && (me.value - next.value) / Math.max(Math.abs(me.value), 1e-9) < LEAD) || (prev && (prev.value - me.value) / Math.max(Math.abs(prev.value), 1e-9) < LEAD);
    const kindWord = s.kind === "country" ? "country" : s.kind === "region" ? "region" : "city";
    const phrase = i === 0 ? `${tied ? "Tied for " : ""}${words.most} ${kindWord} ${s.label}` : `${ordinal(i + 1)} ${words.most} ${kindWord} ${s.label}`;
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
