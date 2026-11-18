/**
 * The mapping table (value_map): every raw value a source gives us passes through here on its way to a claim, so the
 * same thing is always stored the same way. Like a translator's glossary kept next to the dictionary: reviewed defaults
 * ship in server/data/mappings.json, administrators add or override entries, and any word the translator hasn't seen is
 * written down for review instead of being guessed.
 */
import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { db, queryRows } from "../db/client.js";

type Seed = { domains: Record<string, { what: string; source: string; map: Record<string, unknown> }> };
const SEED: Seed = JSON.parse(readFileSync(new URL("../data/mappings.json", import.meta.url), "utf8"));
export const DOMAINS = Object.fromEntries(Object.entries(SEED.domains).map(([d, v]) => [d, { what: v.what, source: v.source }]));
const nowS = () => Math.floor(Date.now() / 1000);

let seeded = false;
let cache: { at: number; rows: Map<string, unknown | null> } | null = null;
const key = (domain: string, source: string, raw: string) => `${domain}|${source}|${raw}`;

/** Write the reviewed defaults (never over an administrator's row). */
export async function seed() {
  const rows = Object.entries(SEED.domains).flatMap(([domain, d]) => Object.entries(d.map).map(([raw, canonical]) => ({ domain, source_id: d.source, raw, canonical })));
  await db().execute(sql`insert into value_map(domain, source_id, raw, canonical, origin, updated_at)
    select domain, source_id, raw, canonical, 'seed', ${nowS()} from json_to_recordset(${JSON.stringify(rows)}::json) as x(domain text, source_id text, raw text, canonical jsonb)
    on conflict (domain, source_id, raw) do update set canonical = excluded.canonical, updated_at = excluded.updated_at
      where value_map.origin in ('seed', 'seen')`);
  seeded = true; cache = null;
}

/** Start a refresh from the table as it is now (and seed it if it's empty). */
export async function reload() {
  cache = null;
  const [r] = await queryRows<{ n: number }>(db(), sql`select count(*)::int n from value_map where origin = 'seed'`);
  if (!r?.n) await seed(); else seeded = true;
}

async function table() {
  if (!seeded) await seed();
  if (cache && Date.now() - cache.at < 60_000) return cache.rows;
  const rows = await queryRows<{ domain: string; source_id: string; raw: string; canonical: unknown }>(db(), sql`select domain, source_id, raw, canonical from value_map`);
  cache = { at: Date.now(), rows: new Map(rows.map((r) => [key(r.domain, r.source_id, r.raw), r.canonical])) };
  return cache.rows;
}

const unseen = new Map<string, { domain: string; source: string; raw: string; n: number }>();
/**
 * The canonical value for a raw one, or undefined when there's no mapping yet (the caller decides what to do: keep the
 * raw value, or skip). Unmapped values are noted and written in one go by flushUnseen().
 */
export async function lookup<T = unknown>(domain: string, source: string, raw: string | null | undefined): Promise<T | undefined> {
  if (raw == null || raw === "") return undefined;
  const t = await table(), k = key(domain, source, raw);
  if (t.has(k)) { const v = t.get(k); return v == null ? undefined : (v as T); }
  const u = unseen.get(k); if (u) u.n++; else unseen.set(k, { domain, source, raw, n: 1 });
  return undefined;
}

/** Record every value seen without a mapping (canonical null, "needs mapping" in Admin). */
export async function flushUnseen() {
  if (!unseen.size) return 0;
  const rows = [...unseen.values()].map((u) => ({ domain: u.domain, source_id: u.source, raw: u.raw, n: u.n }));
  unseen.clear();
  await db().execute(sql`insert into value_map(domain, source_id, raw, canonical, origin, updated_at, seen)
    select domain, source_id, raw, null, 'seen', ${nowS()}, n from json_to_recordset(${JSON.stringify(rows)}::json) as x(domain text, source_id text, raw text, n int)
    on conflict (domain, source_id, raw) do update set seen = value_map.seen + excluded.seen`);
  cache = null;
  return rows.length;
}

/** Set (or clear) a mapping by hand. */
export async function set(domain: string, source: string, raw: string, canonical: unknown, by: string, note: string | null) {
  if (!DOMAINS[domain]) throw new Error(`Unknown mapping domain "${domain}". Use one of: ${Object.keys(DOMAINS).join(", ")}.`);
  await db().execute(sql`insert into value_map(domain, source_id, raw, canonical, note, origin, updated_by, updated_at)
    values (${domain}, ${source}, ${raw}, ${canonical == null ? null : JSON.stringify(canonical)}::jsonb, ${note}, 'admin', ${by}, ${nowS()})
    on conflict (domain, source_id, raw) do update set canonical = excluded.canonical, note = excluded.note, origin = 'admin', updated_by = excluded.updated_by, updated_at = excluded.updated_at`);
  cache = null;
}

export const list = async () => {
  if (!seeded) await seed();
  return queryRows(db(), sql`select domain, source_id, raw, canonical, note, origin, updated_by, updated_at, seen from value_map order by (canonical is null) desc, domain, raw`);
};
