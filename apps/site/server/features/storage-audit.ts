/**
 * Budget › optimize: what we store, what it costs, and what can go.
 *
 * Like clearing out a garage: first an inventory (R2 objects by shelf, Postgres tables by size), then a list of
 * things nobody needs (expired sessions, old security logs, finished game rooms, unreferenced open-data facts,
 * backups past retention, half-written backups, old daily master copies), each with an estimated saving. Nothing is
 * deleted until the administrator ticks it and presses the button; the guaranteed copies (newest data backup,
 * yearly backups, manual backups, the latest master copy) are never on the list.
 */
import { sql } from "drizzle-orm";
import { db, queryRows } from "../db/client.js";
import * as storage from "./storage.js";
import * as archive from "./archive.js";
import * as places from "./places.js";

const GB = 1024 ** 3;
const RATES = { r2: 0.015, r2_free_gb: 10, neon: 0.35 };   // $/GB-month (list prices; see ops/docs/operations.md)
const usd = (bytes: number, rate: number) => Math.round((bytes / GB) * rate * 10000) / 10000;
const DAY = 86400;
const now = () => Math.floor(Date.now() / 1000);

type Shelf = { prefix: string; label: string; objects: number; bytes: number; monthly: number };
export type Item = { id: string; label: string; what: string; where: "postgres" | "r2"; count: number; bytes: number; monthly_saving: number };

const SHELVES: [string, string][] = [["backups/database/", "backups/database: database backups"], ["backups/community/", "backups/community: community roll-ups"],
  ["backups/", "backups: other"], ["media/photos/", "media/photos: photo archive"], ["media/stickers/", "media/stickers: sticker archive"],
  ["cache/", "cache: offline-mode copies"], ["tiles/", "tiles: map tiles (Protomaps)"]];

/** R2 inventory by shelf (one listing of the bucket). */
async function r2(): Promise<{ configured: boolean; shelves: Shelf[]; bytes: number; objects: number; monthly: number; keys?: { key: string; size: number }[] }> {
  if (!storage.configured()) return { configured: false, shelves: [], bytes: 0, objects: 0, monthly: 0 };
  const keys = await storage.list("");
  const shelves = new Map<string, Shelf>();
  for (const k of keys) {
    const [prefix, label] = SHELVES.find(([p]) => k.key.startsWith(p)) ?? ["", "Other"];
    const s = shelves.get(label) ?? { prefix, label, objects: 0, bytes: 0, monthly: 0 };
    s.objects++; s.bytes += k.size; shelves.set(label, s);
  }
  const bytes = keys.reduce((a, k) => a + k.size, 0);
  for (const s of shelves.values()) s.monthly = usd(s.bytes, RATES.r2);
  return { configured: true, shelves: [...shelves.values()].sort((a, b) => b.bytes - a.bytes), bytes, objects: keys.length,
    monthly: usd(Math.max(0, bytes - RATES.r2_free_gb * GB), RATES.r2), keys };
}

/** Postgres inventory: total size and the biggest tables. */
async function postgres() {
  const [d] = await queryRows<{ bytes: number }>(db(), sql`select pg_database_size(current_database())::bigint bytes`);
  const tables = await queryRows<{ table: string; bytes: number; rows: number }>(db(), sql`select relname "table",
    pg_total_relation_size(relid)::bigint bytes, greatest(n_live_tup, 0)::bigint rows from pg_stat_user_tables order by 2 desc limit 25`);
  const geo = ["boundaries", "areas", "atlas_countries", "sites", "site_sources", "site_venues", "site_images", "place_facts", "gmaps_places"];
  const t = tables.map((r) => ({ ...r, bytes: Number(r.bytes), rows: Number(r.rows), geo: geo.includes(r.table) }));
  return { bytes: Number(d.bytes), monthly: usd(Number(d.bytes), RATES.neon), tables: t,
    geo_bytes: t.filter((x) => x.geo).reduce((a, x) => a + x.bytes, 0) };
}

// ------------------------------------------------------------------------------------------- the clear-out list ---
type Rule = { id: string; label: string; what: string; table: string; where: ReturnType<typeof sql> };
const RULES = (): Rule[] => [
  { id: "sessions", label: "Expired sign-in sessions", what: "Sessions past their expiry date.", table: "session", where: sql`expires_at < now()` },
  { id: "verifications", label: "Used or expired magic links", what: "Sign-in tokens past their expiry.", table: "verification", where: sql`expires_at < now()` },
  { id: "rate_hits", label: "Old rate-limit counters", what: "Counters older than a day (only the last hour is ever read).", table: "rate_hits", where: sql`win < ${now() - DAY}` },
  { id: "security_events", label: "Security log over 30 days", what: "Rate-limit hits, failed sign-ins and block events older than 30 days, as the privacy policy promises (active blocks stay).", table: "security_events", where: sql`at < ${now() - 30 * DAY}` },
  { id: "game_rooms", label: "Finished race rooms over 30 days", what: "Live race rooms (and their players) older than 30 days; scores and boards stay.", table: "game_rooms", where: sql`created_at < ${now() - 30 * DAY}` },
  { id: "game_runs", label: "Abandoned game runs over 7 days", what: "Half-played higher-or-lower runs nobody came back to.", table: "game_runs", where: sql`at < ${now() - 7 * DAY}` },
  { id: "game_presence", label: "Stale lobby presence", what: "Who was in the lobby more than a day ago.", table: "game_presence", where: sql`at < ${now() - DAY}` },
  { id: "usage_hourly", label: "Hourly meter over 14 days", what: "Hourly usage counters (the spike guard) older than two weeks.", table: "usage_hourly", where: sql`hour < ${new Date(Date.now() - 14 * DAY * 1000).toISOString().slice(0, 13)}` },
  { id: "usage_daily", label: "Cost meter over 13 months", what: "Daily usage counters older than 13 months.", table: "usage_daily", where: sql`day < ${new Date(Date.now() - 400 * DAY * 1000).toISOString().slice(0, 10)}` },
  { id: "gmaps_places", label: "Google place links over a year old", what: "Cached Google Maps place ids; looked up again on demand (paid extra).", table: "gmaps_places", where: sql`at < ${now() - 365 * DAY}` },
  { id: "site_images", label: "Landmark image links over 180 days", what: "Wikimedia image URLs for landmarks; looked up again on demand.", table: "site_images", where: sql`at < ${now() - 180 * DAY}` },
  // members' tours go with their account (a cascade), but their stops have no owner column: clear the ones left behind
  { id: "tour_stops", label: "Stops of deleted tours", what: "Stops of members' tours whose tour (or whose account) was deleted.", table: "tour_stops",
    where: sql`tour_id like 't-%' and not exists (select 1 from tours t where t.id = tour_stops.tour_id)` },
];

/** Rows the clear-out rules would remove, per rule. */
export async function rowItems(): Promise<Item[]> {
  const out: Item[] = [];
  for (const r of RULES()) {
    try {
      const [c] = await queryRows<any>(db(), sql`select count(*)::bigint n, coalesce((select pg_total_relation_size(${r.table}::regclass)::float
        / greatest((select reltuples from pg_class where relname = ${r.table}), 1)), 0) per from ${sql.identifier(r.table)} where ${r.where}`);
      const n = Number(c.n), bytes = Math.round(n * Number(c.per));
      if (n) out.push({ id: r.id, label: r.label, what: r.what, where: "postgres", count: n, bytes, monthly_saving: usd(bytes, RATES.neon) });
    } catch { /* a table that doesn't exist (yet) has nothing to clear */ }
  }
  // open-data facts about venues nobody has any more
  const live = new Set((await places.allVenues()).map((v) => v.id));
  const facts = await queryRows<{ venue_id: string }>(db(), sql`select venue_id from place_facts`);
  const orphans = facts.filter((f) => !live.has(f.venue_id)).length;
  if (orphans) out.push({ id: "place_facts", label: "Open-data facts for venues nobody has", what: "Neighborhood and landmark facts for venues no member has any more.",
    where: "postgres", count: orphans, bytes: orphans * 600, monthly_saving: usd(orphans * 600, RATES.neon) });
  return out;
}

/** Clutter in the bucket, from one listing. */
export async function r2Items(keys: { key: string; size: number }[]): Promise<Item[]> {
  const out: Item[] = [];
  const index = await archive.index(true).catch(() => [] as any[]);
  const known = new Set(index.map((b: any) => b.id));
  // backups past retention (what prune() would remove)
  const gone = await archive.prune(true).catch(() => [] as string[]);
  const sizeOf = (prefix: string) => keys.filter((k) => k.key.startsWith(prefix)).reduce((a, k) => a + k.size, 0);
  const retention = gone.reduce((a: number, id: string) => a + sizeOf(`backups/database/${id}/`), 0);
  if (gone.length) out.push({ id: "backups_retention", label: "Backups past the retention policy", what: `${gone.length} backup(s) beyond the keep counts; the newest data backup, yearly and manual backups always stay.`, where: "r2", count: gone.length, bytes: retention, monthly_saving: usd(retention, RATES.r2) });
  // half-written backups: files without a manifest (a stopped or crashed run)
  const running = (await archive.current())?.id;
  const partial = [...new Set(keys.filter((k) => k.key.startsWith("backups/database/")).map((k) => k.key.split("/")[2]))].filter((id) => id && !known.has(id) && id !== running);
  const pb = partial.reduce((a, id) => a + sizeOf(`backups/database/${id}/`), 0);
  if (partial.length) out.push({ id: "backups_partial", label: "Unfinished backups", what: "Files from backups that were stopped or failed (no manifest).", where: "r2", count: partial.length, bytes: pb, monthly_saving: usd(pb, RATES.r2) });
  // daily master copies: keep the latest, the last 30 days and the 1st of each month
  const cutoff = new Date(Date.now() - 30 * DAY * 1000).toISOString().slice(0, 10);
  const masters = keys.filter((k) => /^backups\/community\/\d{4}-\d{2}-\d{2}\.json\.gz$/.test(k.key))
    .filter((k) => { const d = k.key.slice(18, 28); return d < cutoff && !d.endsWith("-01"); });
  const mb = masters.reduce((a, k) => a + k.size, 0);
  if (masters.length) out.push({ id: "master_daily", label: "Old daily master roll-ups", what: "Daily community JSON copies older than 30 days (monthly ones and the latest stay).", where: "r2", count: masters.length, bytes: mb, monthly_saving: usd(mb, RATES.r2) });
  // media of members who have left
  const members = new Set((await queryRows<{ id: string }>(db(), sql`select id from "user"`)).map((r) => r.id));
  const orphanMedia = keys.filter((k) => k.key.startsWith("media/photos/") && !members.has(k.key.split("/")[2]));
  const ob = orphanMedia.reduce((a, k) => a + k.size, 0);
  if (orphanMedia.length) out.push({ id: "media_orphans", label: "Photos of deleted accounts", what: "Archived photos whose owner deleted their account.", where: "r2", count: orphanMedia.length, bytes: ob, monthly_saving: usd(ob, RATES.r2) });
  return out;
}

/** The whole picture for Admin › Storage & budget. */
export async function overview() {
  const [bucket, pg] = await Promise.all([r2().catch((e) => ({ configured: true, error: String(e?.message ?? e), shelves: [], bytes: 0, objects: 0, monthly: 0 })), postgres()]);
  const items = [...(await rowItems()), ...("keys" in bucket && bucket.keys ? await r2Items(bucket.keys).catch(() => []) : [])];
  const { keys: _k, ...r2out } = bucket as any;
  return { rates: RATES, r2: r2out, postgres: pg, places: await places.stats().catch(() => null), items, monthly_saving: Math.round(items.reduce((a, i) => a + i.monthly_saving, 0) * 10000) / 10000,
    bytes_saving: items.reduce((a, i) => a + i.bytes, 0), backup: archive.summary(await archive.current()) };
}

/** Clear the chosen items. Returns what was removed per item. */
export async function optimize(ids: string[]) {
  const want = new Set(ids), done: Record<string, number> = {};
  for (const r of RULES()) if (want.has(r.id)) {
    try {
      if (r.id === "game_rooms") await db().execute(sql`delete from game_players where code in (select code from game_rooms where ${r.where})`);
      done[r.id] = (await db().execute(sql`delete from ${sql.identifier(r.table)} where ${r.where}`)).rowCount ?? 0;
    } catch { done[r.id] = 0; }
  }
  if (want.has("place_facts")) {
    const live = new Set((await places.allVenues()).map((v) => v.id));
    const gone = (await queryRows<{ venue_id: string }>(db(), sql`select venue_id from place_facts`)).map((f) => f.venue_id).filter((id) => !live.has(id));
    for (let i = 0; i < gone.length; i += 500)
      await db().execute(sql`delete from place_facts where venue_id in (${sql.join(gone.slice(i, i + 500).map((x) => sql`${x}`), sql`, `)})`);
    done.place_facts = gone.length;
  }
  if (!storage.configured()) return done;
  if (want.has("backups_retention")) done.backups_retention = (await archive.prune()).length;
  const keys = want.has("backups_partial") || want.has("master_daily") || want.has("media_orphans") ? await storage.list("") : [];
  if (want.has("backups_partial")) {
    const known = new Set((await archive.index(true)).map((b: any) => b.id)), running = (await archive.current())?.id;
    const partial = [...new Set(keys.filter((k) => k.key.startsWith("backups/database/")).map((k) => k.key.split("/")[2]))].filter((id) => id && !known.has(id) && id !== running);
    for (const id of partial) await storage.delPrefix(`backups/database/${id}/`);
    done.backups_partial = partial.length;
  }
  if (want.has("master_daily")) {
    const cutoff = new Date(Date.now() - 30 * DAY * 1000).toISOString().slice(0, 10);
    const old = keys.filter((k) => /^backups\/community\/\d{4}-\d{2}-\d{2}\.json\.gz$/.test(k.key)).filter((k) => { const d = k.key.slice(18, 28); return d < cutoff && !d.endsWith("-01"); });
    for (const k of old) await storage.delPrefix(k.key);
    done.master_daily = old.length;
  }
  if (want.has("media_orphans")) {
    const members = new Set((await queryRows<{ id: string }>(db(), sql`select id from "user"`)).map((r) => r.id));
    const users = [...new Set(keys.filter((k) => k.key.startsWith("media/photos/")).map((k) => k.key.split("/")[2]))].filter((u) => u && !members.has(u));
    for (const u of users) { await storage.delPrefix(`media/photos/${u}/`); await db().execute(sql`delete from media_archive where user_id = ${u}`); }
    done.media_orphans = users.length;
  }
  return done;
}

/** The items that are always safe to clear (logs, counters, expired tokens): run weekly by the scheduler. @public (tests) */
export const SAFE = ["sessions", "verifications", "rate_hits", "security_events", "game_rooms", "game_runs", "game_presence", "usage_daily", "usage_hourly"];
export async function weekly(budgetMs = 25_000) {
  const { stateGet, stateSet } = await import("./settings.js");
  const last = await stateGet<{ at?: number }>("cleanup_weekly", {});
  const out: any = { scrub: await archive.scrubDeleted(budgetMs).catch((e) => ({ error: String(e?.message ?? e).slice(0, 200) })) };
  if ((last.at ?? 0) > now() - 7 * DAY) return out;
  out.removed = await optimize(SAFE);
  // community activity older than the keep window (docs/prd/map-home.md)
  out.activity = await import("./map.js").then((m) => m.sweep()).then((r: any) => r.rowCount ?? 0).catch(() => null);
  await stateSet("cleanup_weekly", { at: now(), removed: out.removed });
  return out;
}
