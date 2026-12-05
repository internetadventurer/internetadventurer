/**
 * The mapping table (value_map): every raw value a source gives us passes through here on its way to a claim, so the
 * same thing is always stored the same way. Like a translator's glossary kept next to the dictionary: reviewed defaults
 * ship in server/data/mappings.json (Admin › Content can replace that file), administrators add or override entries, and any word the translator hasn't seen is
 * written down for review instead of being guessed.
 */
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { db, queryRows } from "../db/client.js";
import * as content from "./content.js";
import { stateGet, stateSet } from "./settings.js";

type Seed = { domains: Record<string, { what: string; source: string; map: Record<string, unknown> }> };
/** The reviewed defaults: Admin › Content's version of mappings.json when there is one, else the file. */
const seedData = async (): Promise<Seed> => JSON.parse(await content.text("mappings"));
/** Each domain and what it's for. */
export const domains = async () => Object.fromEntries(Object.entries((await seedData()).domains).map(([d, v]) => [d, { what: v.what, source: v.source }]));
const nowS = () => Math.floor(Date.now() / 1000);

let seeded = false;
let cache: { at: number; rows: Map<string, unknown | null> } | null = null;
const key = (domain: string, source: string, raw: string) => `${domain}|${source}|${raw}`;

/** Write the reviewed defaults (never over an administrator's row); defaults no longer listed are removed. */
export async function seed() {
  const rows = Object.entries((await seedData()).domains).flatMap(([domain, d]) => Object.entries(d.map).map(([raw, canonical]) => ({ domain, source_id: d.source, raw, canonical })));
  await db().execute(sql`insert into value_map(domain, source_id, raw, canonical, origin, updated_at)
    select domain, source_id, raw, canonical, 'seed', ${nowS()} from json_to_recordset(${JSON.stringify(rows)}::json) as x(domain text, source_id text, raw text, canonical jsonb)
    on conflict (domain, source_id, raw) do update set canonical = excluded.canonical, updated_at = excluded.updated_at
      where value_map.origin in ('seed', 'seen')`);
  await db().execute(sql`delete from value_map v where v.origin = 'seed' and not exists (select 1 from json_to_recordset(${JSON.stringify(rows)}::json)
    as x(domain text, source_id text, raw text) where x.domain = v.domain and x.source_id = v.source_id and x.raw = v.raw)`);
  seeded = true; cache = null;
}

const hash = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 16);

/** Start a refresh from the table as it is now. The defaults are written again whenever mappings.json changes (a new
 * release or Admin › Content), so a default added later reaches a table that already has rows. */
export async function reload() {
  cache = null;
  const now = hash(await content.text("mappings"));
  const [r] = await queryRows<{ n: number }>(db(), sql`select count(*)::int n from value_map where origin = 'seed'`);
  if (!r?.n || (await stateGet<string>("mapping_seed", "")) !== now) { await seed(); await stateSet("mapping_seed", now); }
  else seeded = true;
}

/** A short fingerprint of what some domains map to now, so a cached lookup built from them knows when to rebuild. */
export async function signature(domainNames: string[]) {
  const rows = await queryRows<{ domain: string; raw: string; canonical: unknown }>(db(),
    sql`select domain, raw, canonical from value_map where domain in (${sql.join(domainNames.map((d) => sql`${d}`), sql`, `)})
      and canonical is not null and canonical <> 'null'::jsonb order by domain, raw`);   // "needs mapping" rows change nothing
  return hash(JSON.stringify(rows));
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
 * raw value, or skip). Unmapped values are noted and written in one go by flushUnseen(), unless `note` is false: an
 * optional override (a better display name, another id for the same place) is fine without a mapping, so a miss there
 * is not something for an administrator to fill in.
 */
export async function lookup<T = unknown>(domain: string, source: string, raw: string | null | undefined, opts: { note?: boolean } = {}): Promise<T | undefined> {
  if (raw == null || raw === "") return undefined;
  const t = await table(), k = key(domain, source, raw);
  if (t.has(k)) { const v = t.get(k); return v == null ? undefined : (v as T); }
  if (opts.note === false) return undefined;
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
  const known = await domains();
  if (!known[domain]) throw new Error(`Unknown mapping domain "${domain}". Use one of: ${Object.keys(known).join(", ")}.`);
  await db().execute(sql`insert into value_map(domain, source_id, raw, canonical, note, origin, updated_by, updated_at)
    values (${domain}, ${source}, ${raw}, ${canonical == null ? null : JSON.stringify(canonical)}::jsonb, ${note}, 'admin', ${by}, ${nowS()})
    on conflict (domain, source_id, raw) do update set canonical = excluded.canonical, note = excluded.note, origin = 'admin', updated_by = excluded.updated_by, updated_at = excluded.updated_at`);
  cache = null;
}

export const list = async () => {
  if (!seeded) await seed();
  return queryRows(db(), sql`select domain, source_id, raw, canonical, note, origin, updated_by, updated_at, seen from value_map order by (canonical is null) desc, domain, raw`);
};
