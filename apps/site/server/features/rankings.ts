/**
 * Best places to live, computed: rank countries, US states, US metro areas or cities under a profile's weights (or the
 * visitor's own), on every criterion with data, researched or gathered from open sources.
 *
 * Like judging a decathlon, each criterion is scored on its own scale first: across the places compared, the best value
 * gets 1 and the worst 0 (flipped where lower is better). A group's weight is shared among its criteria, so a group with
 * many criteria doesn't count for more. A missing value is skipped, never counted as good or bad, and a place with less
 * than half the weight covered is listed apart rather than ranked. Ported from Alyrova's places scoring.
 */
import { sql } from "drizzle-orm";
import { db, queryRows } from "../db/client.js";
import * as od from "./opendata.js";
import type { Criterion, Level, Profile } from "./opendata.js";

export const ENOUGH = 0.5;
const noneWords = /^\s*(none|no|not|n\/a)\b/i;

/** A value as a number for scoring, or null. Never a guess: a text that doesn't clearly say "none" or name something is null. */
export function readNumber(read: Criterion["read"], value: unknown): number | null {
  if (!read || value == null) return null;
  if (read === "number") return typeof value === "number" && Number.isFinite(value) ? value : null;
  if (read === "count") return Array.isArray(value) ? value.length : null;
  if (typeof value === "boolean") return Number(value);
  if (typeof value !== "string" || !value.trim()) return null;
  return noneWords.test(value) ? 0 : 1;
}

export type Scored = Pick<Criterion, "id" | "group" | "better">;
export type PlaceScore = { id: string; score: number | null; coverage: number; rank: number | null;
  parts: { criterion: string; normalised: number | null; weight: number }[]; missing: string[]; strongest: string[]; weakest: string[] };

/** Score places on numbers already read (see readNumber). Pure, so the explorer, the place page and the tests agree. */
export function score(places: { id: string; values: Record<string, number | null> }[], scored: Scored[], weights: Record<string, number>): PlaceScore[] {
  const range = new Map<string, [number, number]>();
  for (const c of scored) {
    const xs = places.map((p) => p.values[c.id]).filter((v): v is number => typeof v === "number");
    if (xs.length) range.set(c.id, [Math.min(...xs), Math.max(...xs)]);
  }
  const used = scored.filter((c) => c.better && (weights[c.group] ?? 0) > 0 && range.has(c.id));
  const per = new Map<string, number>();
  for (const c of used) per.set(c.group, (per.get(c.group) ?? 0) + 1);
  const w = (c: Scored) => (weights[c.group] ?? 0) / (per.get(c.group) ?? 1);
  const out = places.map((p) => {
    const parts = used.map((c) => {
      const v = p.values[c.id], [lo, hi] = range.get(c.id)!;
      if (typeof v !== "number") return { criterion: c.id, normalised: null, weight: w(c) };
      if (hi === lo) return { criterion: c.id, normalised: 1, weight: w(c) };
      const t = (v - lo) / (hi - lo);
      return { criterion: c.id, normalised: c.better === "lower" ? 1 - t : t, weight: w(c) };
    });
    const total = parts.reduce((s, x) => s + x.weight, 0), known = parts.filter((x) => x.normalised !== null);
    const kw = known.reduce((s, x) => s + x.weight, 0), sum = known.reduce((s, x) => s + x.weight * (x.normalised ?? 0), 0);
    const sorted = known.filter((x) => x.weight > 0).sort((a, b) => (b.normalised ?? 0) - (a.normalised ?? 0));
    const strongest = sorted.slice(0, 3).map((x) => x.criterion);
    return { id: p.id, score: kw > 0 ? Math.round((sum / kw) * 1000) / 10 : null, coverage: total > 0 ? kw / total : 0, rank: null as number | null, parts,
      missing: parts.filter((x) => x.normalised === null).map((x) => x.criterion), strongest,
      weakest: sorted.slice(-3).reverse().map((x) => x.criterion).filter((c) => !strongest.includes(c)) };
  });
  const ok = (s: PlaceScore) => s.score !== null && s.coverage >= ENOUGH;
  const ranked = out.filter(ok).sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  ranked.forEach((s, i) => { s.rank = i + 1; });
  return [...ranked, ...out.filter((s) => !ok(s))];
}

export const inLens = (c: Pick<Criterion, "lens">, lens: Profile["lens"]) => lens === "both" || c.lens === lens || c.lens === "both";

/** Which places a level compares: countries worldwide, US states, US metros, or the biggest cities and any a ranking names. */
async function candidates(level: Level, cc?: string) {
  const kind = od.kindOf(level);
  if (level === "city") {
    return queryRows<any>(db(), sql`select p.id, p.name, p.slug, p.cc, p.kind, p.population, p.lat, p.lng, p.parent_id from places p
      where p.kind = 'city' and (${cc ?? null}::text is null or p.cc = ${cc ?? null})
        and (p.population >= 500000 or exists (select 1 from claims k where k.place_id = p.id and k.property like 'rank.%' and k.superseded_at is null and k.status = 'live')
          or exists (select 1 from claims k where k.place_id = p.id and k.source_id = 'research' and k.superseded_at is null))
      order by p.population desc nulls last limit 400`);
  }
  return queryRows<any>(db(), sql`select id, name, slug, cc, kind, population, lat, lng, parent_id from places
    where kind = ${kind} and (${cc ?? null}::text is null or cc = ${cc ?? null}) order by name limit 1000`);
}

export type Ranking = { profile: Profile; level: Level; cc: string | null; weights: Record<string, number>; criteria: (Criterion & { places: number })[];
  places: (PlaceScore & { name: string; slug: string; cc: string | null; lat: number | null; lng: number | null; population: number | null;
    values: Record<string, od.Got> })[]; generated: number };

const memo = new Map<string, { at: number; v: Ranking }>();
const inputsMemo = new Map<string, { at: number; v: Promise<{ places: any[]; crits: Criterion[]; vals: Map<string, Record<string, od.Got>> }> }>();
/** The places and their values for a level, shared by every profile with the same lens (10 minutes). */
function inputs(level: Level, cc: string | null, lens: Profile["lens"]) {
  const key = JSON.stringify([level, cc, lens]);
  const hit = inputsMemo.get(key);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.v;
  const v = (async () => {
    const r = od.release();
    const places = await candidates(level, cc ?? undefined);
    // every criterion that applies here (inheriting ones too, at the levels below theirs)
    const crits = r.criteria.filter((c) => inLens(c, lens) && (c.countries.includes("*") || (!!cc && c.countries.includes(cc.toLowerCase())))
      && (c.levels.includes(level) || (!!c.inherit && level !== "country")));
    return { places, crits, vals: await od.valuesFor(places.map((p) => p.id), crits, level) };
  })();
  v.catch(() => inputsMemo.delete(key));
  inputsMemo.set(key, { at: Date.now(), v });
  return v;
}
/**
 * Rank a level under a profile. `weights` overrides the profile's (the explorer's sliders). `cc` narrows a level to one
 * country (US states and metros are US only; cities can be one country or the world).
 */
export async function rank(opts: { profile?: string; level?: Level; cc?: string | null; weights?: Record<string, number> }): Promise<Ranking> {
  const r = od.release();
  const profile = r.profiles.find((p) => p.id === (opts.profile ?? "start-fresh")) ?? r.profiles[0];
  if (!profile) throw new Error("No profiles in the open data release.");
  const level = (opts.level ?? profile.levels[0]) as Level;
  const cc = level === "region" || level === "metro" ? (opts.cc ?? "US").toUpperCase() : opts.cc ? opts.cc.toUpperCase() : null;
  const weights = { ...profile.weights, ...(opts.weights ?? {}) };
  const key = JSON.stringify([profile.id, level, cc, weights]);
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.v;
  const { places, crits, vals } = await inputs(level, cc, profile.lens);
  // a value every place inherits from the same parent (the US's life expectancy for every state) tells them apart in nothing
  const sameParent = (c: Criterion) => { const got = places.map((p) => vals.get(p.id)?.[c.id]).filter(Boolean) as od.Got[];
    return got.length > 0 && got.every((g) => g.inherited && g.inherited === got[0].inherited); };
  const scored = crits.filter((c) => c.better && c.read && !sameParent(c));
  const s = score(places.map((p) => ({ id: p.id, values: Object.fromEntries(scored.map((c) => [c.id, readNumber(c.read, vals.get(p.id)?.[c.id]?.value)])) })), scored, weights);
  const byId = new Map(places.map((p) => [p.id, p]));
  const v: Ranking = { profile, level, cc, weights, generated: Date.now(),
    criteria: crits.map((c) => ({ ...c, places: places.filter((p) => vals.get(p.id)?.[c.id]).length })),
    places: s.map((x) => { const p = byId.get(x.id); return { ...x, name: p.name, slug: p.slug, cc: p.cc, lat: p.lat, lng: p.lng, population: p.population, values: vals.get(x.id) ?? {} }; }) };
  memo.set(key, { at: Date.now(), v });
  if (memo.size > 200) memo.delete(memo.keys().next().value!);
  return v;
}
export const clearCache = () => { memo.clear(); inputsMemo.clear(); };

/** A place's rank under every profile that ranks its level, for its page. */
export async function forPlace(place: { id: string; kind: string; cc: string | null }) {
  const level = (place.kind === "venue" ? "place" : place.kind) as Level;
  const r = od.release();
  const out: { profile: string; label: string; rank: number | null; of: number; score: number | null; coverage: number; strongest: string[]; weakest: string[] }[] = [];
  for (const p of r.profiles.filter((p) => p.levels.includes(level))) {
    if ((level === "region" || level === "metro") && place.cc !== "US") continue;
    if (p.id.startsWith("us-") && place.cc !== "US") continue;
    const rk = await rank({ profile: p.id, level, cc: level === "city" ? null : place.cc });
    const me = rk.places.find((x) => x.id === place.id);
    if (me) out.push({ profile: p.id, label: p.label, rank: me.rank, of: rk.places.filter((x) => x.rank).length, score: me.score, coverage: me.coverage, strongest: me.strongest, weakest: me.weakest });
  }
  return out;
}
