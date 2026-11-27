/**
 * Our own research (opendata): the open data repository's release (internetadventurer-data, `dist/ia-research.json`), bundled as
 * server/data/opendata.json.gz by `mise run opendata:pull`.
 *
 * Like a field guide printed each season, the release is read-only here: criteria (what places are compared on, which
 * way is better, how long a value keeps), profiles (weights for rankings), the visa relation, the authorities archive
 * and every researched value with its source. `sync` turns the values into claims (source "research"), so they show on
 * place pages beside Wikidata and the World Bank, keep their history, and feed the rankings. Criteria marked `from`
 * read the app's own claims instead, so a ranking draws on every source we have.
 *
 * The other half is the way back: members' suggestions an editor accepts, and Discover's findings, export as a run file
 * for the data repository (Admin › Research › Export), so the repository stays the record.
 */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { sql } from "drizzle-orm";
import { db, queryOne, queryRows } from "../db/client.js";
import { stateGet, stateSet } from "./settings.js";
import { assertMany, slugify } from "./reference.js";

export type Level = "country" | "region" | "metro" | "city" | "neighbourhood" | "place";
export type Criterion = { id: string; label: string; description: string; group: string; lens: "person" | "company" | "both"; countries: string[]; levels: Level[];
  unit: string; better?: "lower" | "higher"; read?: "number" | "count" | "presence"; set_by?: string; freshness: string; inherit?: boolean;
  suggested_sources?: string[]; from?: { claims: string; field?: string; levels?: Level[] } };
export type Group = { id: string; label: string; description: string };
export type Profile = { id: string; label: string; description: string; lens: "person" | "company" | "both"; levels: Level[]; weights: Record<string, number> };
export type RPlace = { id: string; level: Level; country: string; parent: string | null; name: string; wikidata?: string; codes?: Record<string, string>; regions?: string[] };
export type RValue = { value: any; unit: string | null; as_of: string | null; note: string | null; run: string; by: string; next_check: string | null; superseded: number;
  source: { url: string; publisher: string | null; status: "read" | "found"; checked: string } | null };
export type Release = { format: string; version: string; licence: string; about: string; totals: Record<string, number>;
  coverage: { criterion: string; level: string; places: number; read: number; found: number; missing: number }[];
  criteria: Criterion[]; groups: Group[]; places: RPlace[]; sources: any[]; profiles: Profile[]; runs: any[];
  values: Record<string, Record<string, RValue>>; relations: any[]; authorities: any[] };

const nowS = () => Math.floor(Date.now() / 1000);
export const SOURCE = "research";
export const DATA_REPO = "https://github.com/internetadventurer/internetadventurer-data";

let cached: Release | null = null;
/** The bundled release, read once. An empty one when the file isn't there (a fresh checkout before `opendata:pull`). */
export function release(): Release {
  if (cached) return cached;
  try { cached = JSON.parse(gunzipSync(readFileSync(new URL("../data/opendata.json.gz", import.meta.url))).toString("utf8")) as Release; }
  catch { cached = { format: "ia-research/1", version: "none", licence: "CC0-1.0", about: "", totals: {}, coverage: [], criteria: [], groups: [], places: [], sources: [], profiles: [], runs: [], values: {}, relations: [], authorities: [] }; }
  return cached;
}
/** Tests swap the release in. */
export function useRelease(r: Release | null) { cached = r; byCrit = null; }

let byCrit: Map<string, Criterion> | null = null;
export const criterion = (id: string) => (byCrit ??= new Map(release().criteria.map((c) => [c.id, c]))).get(id);
export const appliesAt = (c: Criterion, level: string, cc: string | null) => c.levels.includes(level as Level) && (c.countries.includes("*") || (!!cc && c.countries.includes(cc.toLowerCase())));
export const fromClaims = (c: Criterion, level: string) => !!c.from && (!c.from.levels?.length || c.from.levels.includes(level as Level));
/** The app's place kind for a research level (they're the same words, except a research "place" is a venue). */
export const kindOf = (level: string) => (level === "place" ? "venue" : level);

/**
 * Where each research place lives in the app's place reference: countries by ISO code, regions by ISO 3166-2, cities by
 * Wikidata item; US metro areas (which the reference doesn't load) are created here, under their country.
 */
export async function resolve(): Promise<{ map: Map<string, string>; created: number; unresolved: string[] }> {
  const r = release(), map = new Map<string, string>(), unresolved: string[] = [];
  const countries = new Map((await queryRows<{ id: string; cc: string }>(db(), sql`select id, cc from places where kind = 'country' and cc is not null`)).map((x) => [x.cc.toUpperCase(), x.id]));
  const regions = new Map((await queryRows<{ id: string; code: string }>(db(), sql`select id, code from places where kind = 'region' and code is not null`)).map((x) => [x.code.toUpperCase(), x.id]));
  const ids = new Set((await queryRows<{ id: string }>(db(), sql`select id from places where id = any(${sql.param(r.places.filter((p) => p.wikidata || /^Q\d+$/.test(p.id) || p.level === "metro").map((p) => p.wikidata ?? p.id))})`)).map((x) => x.id));
  let created = 0;
  for (const p of r.places) {
    const hit = p.level === "country" ? countries.get(p.id) ?? (p.wikidata && ids.has(p.wikidata) ? p.wikidata : undefined)
      : p.level === "region" ? regions.get(p.id) ?? (p.wikidata && ids.has(p.wikidata) ? p.wikidata : undefined)
      : ids.has(p.wikidata ?? p.id) ? (p.wikidata ?? p.id) : undefined;
    if (hit) { map.set(p.id, hit); continue; }
    if (p.level === "metro") {
      const parent = countries.get(p.country.toUpperCase()) ?? null;
      await db().execute(sql`insert into places(id, kind, name, slug, parent_id, cc, code, updated_at)
        values (${p.id}, 'metro', ${p.name}, ${slugify(p.name, p.id)}, ${parent}, ${p.country.toUpperCase()}, ${p.codes?.cbsa ?? null}, ${nowS()})
        on conflict (id) do update set name = excluded.name, parent_id = coalesce(excluded.parent_id, places.parent_id), updated_at = excluded.updated_at`);
      if (p.codes?.cbsa) await db().execute(sql`insert into place_ids(place_id, scheme, value, source_id, first_seen, last_seen) values (${p.id}, 'cbsa', ${p.codes.cbsa}, ${SOURCE}, ${nowS()}, ${nowS()})
        on conflict (place_id, scheme, value) do update set last_seen = excluded.last_seen`);
      map.set(p.id, p.id); created++;
      continue;
    }
    unresolved.push(p.id);
  }
  return { map, created, unresolved };
}

/** Every value in the release as a claim, and every research claim no longer in it superseded. Runs when the release
 * changes (each deploy that pulled a new one), and again whenever more places have arrived in the reference. */
export async function sync(force = false) {
  const r = release();
  if (r.version === "none") return { skipped: "no release bundled" };
  const st = await stateGet<{ version?: string; unresolved?: number; at?: number; places?: number }>("opendata_sync", {});
  const places = (await queryOne<{ n: number }>(db(), sql`select count(*)::int n from places where kind in ('country', 'region', 'city')`))?.n ?? 0;
  if (!force && st.version === r.version && (!st.unresolved || st.places === places)) return { skipped: "up to date", version: r.version };
  const { map, created, unresolved } = await resolve();
  const rows: any[] = [];
  for (const [pid, values] of Object.entries(r.values)) {
    const placeId = map.get(pid);
    if (!placeId) continue;
    for (const [cid, v] of Object.entries(values)) {
      if (v.value == null) continue;
      rows.push({ placeId, property: cid, value: v.value, unit: v.unit, asOf: v.as_of, sourceId: SOURCE, license: "CC0-1.0",
        qualifiers: { url: v.source?.url ?? null, publisher: v.source?.publisher ?? null, status: v.source?.status ?? null, checked: v.source?.checked ?? null,
          run: v.run, by: v.by, next_check: v.next_check, note: v.note, superseded: v.superseded, release: r.version, research_id: pid } });
    }
  }
  const res = await assertMany(rows);
  // values the release no longer has (a place or criterion removed upstream) stop showing, and stay as history
  const keep = JSON.stringify(rows.map((x) => ({ p: x.placeId, k: x.property })));
  const gone = await db().execute(sql`update claims c set superseded_at = ${nowS()} where c.source_id = ${SOURCE} and c.superseded_at is null and c.status = 'live'
    and not exists (select 1 from json_to_recordset(${keep}::json) as k(p text, k text) where k.p = c.place_id and k.k = c.property)`);
  await stateSet("opendata_sync", { version: r.version, unresolved: unresolved.length, at: nowS(), places });
  return { version: r.version, ...res, removed: gone.rowCount ?? 0, created, unresolved: unresolved.length, unresolved_sample: unresolved.slice(0, 20) };
}

/**
 * The current value of criteria for many places: research claims for researched criteria, the app's own claims for
 * `from` ones (the best source first, by the reference's order), and, where a criterion inherits, the parent's value.
 */
export type Got = { value: any; unit: string | null; as_of: string | null; source: string; inherited?: string; qualifiers?: any };
export async function valuesFor(placeIds: string[], crits: Criterion[], level: string): Promise<Map<string, Record<string, Got>>> {
  const out = new Map<string, Record<string, Got>>(placeIds.map((id) => [id, {}]));
  if (!placeIds.length || !crits.length) return out;
  const prop = (c: Criterion) => (fromClaims(c, level) ? c.from!.claims : c.id);
  const props = [...new Set(crits.map(prop))];
  const rows = await queryRows<{ place_id: string; property: string; value: any; unit: string | null; as_of: string | null; source_id: string; qualifiers: any }>(db(),
    sql`select place_id, property, value, unit, as_of, source_id, qualifiers from claims
      where place_id = any(${sql.param(placeIds)}) and property = any(${sql.param(props)}) and superseded_at is null and status = 'live'
      order by case source_id when 'research' then 0 when 'worldbank' then 1 when 'wikidata' then 2 else 3 end, as_of desc nulls last, retrieved_at desc`);
  const first = new Map<string, (typeof rows)[number]>();
  for (const r of rows) { const k = `${r.place_id}|${r.property}`; if (!first.has(k)) first.set(k, r); }
  for (const c of crits) for (const id of placeIds) {
    const r = first.get(`${id}|${prop(c)}`);
    if (!r) continue;
    const field = fromClaims(c, level) ? c.from!.field : undefined;
    const value = field ? r.value?.[field] : r.value;
    if (value == null) continue;
    out.get(id)![c.id] = { value, unit: r.unit ?? c.unit, as_of: r.as_of, source: r.source_id, qualifiers: r.qualifiers };
  }
  const inheriting = crits.filter((c) => c.inherit);
  if (inheriting.length) {
    const parents = new Map((await queryRows<{ id: string; parent_id: string | null; kind: string }>(db(), sql`select id, parent_id, kind from places where id = any(${sql.param(placeIds)})`)).map((p) => [p.id, p.parent_id]));
    // climb to the country: a city's parent may be a region
    const chain = async (id: string) => { const seen: string[] = []; let cur = parents.get(id) ?? null;
      for (let i = 0; cur && i < 4; i++) { seen.push(cur); const up = await queryOne<{ parent_id: string | null }>(db(), sql`select parent_id from places where id = ${cur}`); cur = up?.parent_id ?? null; }
      return seen; };
    const need = placeIds.filter((id) => inheriting.some((c) => !out.get(id)![c.id]));
    const ancestors = new Map<string, string[]>();
    for (const id of need) ancestors.set(id, await chain(id));
    const all = [...new Set([...ancestors.values()].flat())];
    if (all.length) {
      const up = await valuesFor(all, inheriting.map((c) => ({ ...c, inherit: false })), "country");
      for (const [id, anc] of ancestors) for (const c of inheriting) {
        if (out.get(id)![c.id]) continue;
        const a = anc.find((x) => up.get(x)?.[c.id]);
        if (a) out.get(id)![c.id] = { ...up.get(a)![c.id], inherited: a };
      }
    }
  }
  return out;
}

/** What's still to research for places in the app: missing, only "found", or past its next check. Agents and people
 * work through this list (Admin › Research › Queue, or the data repository's `ia-data queue`). */
export async function queue(opts: { level?: string; cc?: string; criterion?: string; limit?: number } = {}) {
  const r = release(), today = new Date().toISOString().slice(0, 10);
  const { map } = await resolveReadOnly();
  const items: any[] = [];
  for (const p of r.places) {
    if (opts.level && p.level !== opts.level) continue;
    if (opts.cc && p.country !== opts.cc.toLowerCase()) continue;
    for (const c of r.criteria) {
      if (opts.criterion && c.id !== opts.criterion) continue;
      if (!appliesAt(c, p.level, p.country) || fromClaims(c, p.level)) continue;
      const v = r.values[p.id]?.[c.id];
      const why = !v || v.value == null ? "missing" : v.next_check && v.next_check < today ? "overdue" : v.source?.status === "found" ? "found" : null;
      if (why) items.push({ place: p.id, name: p.name, level: p.level, criterion: c.id, label: c.label, why, app_place: map.get(p.id) ?? null, suggested_sources: c.suggested_sources ?? [] });
      if (opts.limit && items.length >= opts.limit) return items;
    }
  }
  return items;
}
async function resolveReadOnly() {
  const r = release(), map = new Map<string, string>();
  const rows = await queryRows<{ id: string; kind: string; cc: string | null; code: string | null }>(db(), sql`select id, kind, cc, code from places where kind in ('country', 'region', 'metro')`);
  const by = new Map(rows.map((x) => [x.kind === "country" ? `country|${x.cc}` : x.kind === "region" ? `region|${x.code}` : `metro|${x.id}`, x.id]));
  for (const p of r.places) { const hit = by.get(p.level === "country" ? `country|${p.id}` : p.level === "region" ? `region|${p.id}` : `metro|${p.id}`); if (hit) map.set(p.id, hit); }
  return { map };
}

/** The research place id for an app place (the reverse of resolve), for queues and exports. */
export async function researchIdOf(placeId: string): Promise<string | null> {
  const p = await queryOne<{ id: string; kind: string; cc: string | null; code: string | null }>(db(), sql`select id, kind, cc, code from places where id = ${placeId}`);
  if (!p) return null;
  if (p.kind === "country" && p.cc) return p.cc.toUpperCase();
  if (p.kind === "region" && p.code) return p.code.toUpperCase();
  return p.id;
}

/**
 * Accepted contributions (members' suggestions for a criterion, and Discover's findings an editor approved) as one run
 * file in the data repository's format: commit it to runs/ and the next release carries them for everyone.
 */
export async function exportRun(since = 0) {
  const rows = await queryRows<any>(db(), sql`select c.place_id, c.property, c.value, c.unit, c.as_of, c.qualifiers, c.retrieved_at, c.source_id, u.handle
    from claims c left join "user" u on u.id = c.contributor
    where c.status = 'live' and c.superseded_at is null and c.retrieved_at >= ${since}
      and ((c.source_id = 'community' and c.qualifiers ? 'criterion') or (c.source_id = ${SOURCE} and c.qualifiers->>'origin' = 'discover'))
    order by c.place_id, c.property`);
  const values: Record<string, Record<string, any>> = {};
  for (const r of rows) {
    const rid = await researchIdOf(r.place_id);
    if (!rid) continue;
    const q = r.qualifiers ?? {};
    const cid = q.criterion ?? r.property;
    if (!criterion(cid)) continue;
    values[rid] ??= {};
    values[rid][cid] = { value: r.value, ...(r.as_of ? { as_of: r.as_of } : {}), ...(q.note ? { note: q.note } : {}),
      source: { url: q.url ?? q.reference_url, publisher: q.publisher ?? null, status: q.status === "read" ? "read" : "found", checked: q.checked ?? new Date(r.retrieved_at * 1000).toISOString().slice(0, 10) },
      ...(r.handle ? { reviewed_by: `@${r.handle}` } : {}) };
  }
  const date = new Date().toISOString().slice(0, 10);
  return { format: "ia-research/1", id: `site-contributions-${date}`, title: `Contributions accepted on internetadventurer.com up to ${date}`, by: "script:site-export", method: "import",
    date, notes: "Members' suggestions and Discover findings an editor reviewed and accepted. `found` unless the reviewer opened the page and saw the value.", values };
}
