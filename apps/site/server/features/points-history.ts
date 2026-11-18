/**
 * The location layer's history: one zstd Parquet file per member per month on R2 (points/<member>/<yyyy-mm>.parquet),
 * written and read with DuckDB. Only the points function (api/v1/points.ts) imports this file, so the 92 MB DuckDB
 * binary never slows the main API's cold starts.
 *
 * DuckDB never touches the network: a query pulls just the months it needs from R2 into the function's temp folder and
 * reads them there, so no extension is downloaded at runtime. Like a notebook copied into bound volumes each month:
 * today's pages stay loose (the `points` table); old months are shelved and opened only when asked.
 */
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { db, queryRows, withMember } from "../db/client.js";
import * as storage from "./storage.js";
import { hide, listZones, type Point } from "./points.js";

/** Points stay in the table this long before they're compacted (late offline batches usually land within a day). */
const KEEP_DAYS = 3;
const COLS = "t BIGINT, lat DOUBLE, lng DOUBLE, acc FLOAT, alt FLOAT, speed FLOAT, src VARCHAR, flag VARCHAR";
const keyOf = (uid: string, month: string) => `points/${uid}/${month}.parquet`;
const monthOf = (t: number) => new Date(t * 1000).toISOString().slice(0, 7);
const monthsBetween = (from: number, to: number) => {
  const out: string[] = []; const d = new Date(from * 1000); d.setUTCDate(1); d.setUTCHours(0, 0, 0, 0);
  while (d.getTime() / 1000 <= to && out.length < 600) { out.push(d.toISOString().slice(0, 7)); d.setUTCMonth(d.getUTCMonth() + 1); }
  return out;
};

async function duck() {
  const { DuckDBInstance } = await import("@duckdb/node-api");
  const inst = await DuckDBInstance.create(":memory:", { threads: "2", memory_limit: "512MB" });
  return inst.connect();
}
const q = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** Compact one member's points older than KEEP_DAYS into their monthly Parquet files, merging with what's already there. */
async function compactMember(uid: string, before = Math.floor(Date.now() / 1000) - KEEP_DAYS * 86400) {
  const rows = await withMember(uid, (tx) => queryRows<Point & { src: string; flag: string | null }>(tx,
    sql`select t, lat, lng, acc, alt, speed, src, flag from points where user_id = ${uid} and t < ${before} order by t`));
  if (!rows.length) return { months: 0, points: 0 };
  const byMonth = new Map<string, typeof rows>();
  for (const r of rows) { const m = monthOf(Number(r.t)); (byMonth.get(m) ?? byMonth.set(m, []).get(m)!).push(r); }
  const dir = await mkdtemp(join(tmpdir(), "ia-pts-"));
  const c = await duck();
  try {
    for (const [month, ps] of byMonth) {
      const key = keyOf(uid, month), old = join(dir, `${month}-old.parquet`), fresh = join(dir, `${month}-new.json`), out = join(dir, `${month}.parquet`);
      const prev = await storage.get(key);
      const hasOld = Boolean(prev);
      if (prev) await writeFile(old, new Uint8Array(await prev.arrayBuffer()));
      await writeFile(fresh, ps.map((p) => JSON.stringify({ t: Number(p.t), lat: p.lat, lng: p.lng, acc: p.acc, alt: p.alt, speed: p.speed, src: p.src, flag: p.flag })).join("\n"));
      const incoming = `select * from read_json(${q(fresh)}, format='newline_delimited', columns={t:'BIGINT', lat:'DOUBLE', lng:'DOUBLE', acc:'FLOAT', alt:'FLOAT', speed:'FLOAT', src:'VARCHAR', flag:'VARCHAR'})`;
      const all = hasOld ? `select * from read_parquet(${q(old)}) union all ${incoming}` : incoming;
      // one row per (source, time): the newest copy wins
      await c.run(`copy (select ${COLS.split(", ").map((x) => x.split(" ")[0]).join(", ")} from (${all}) qualify row_number() over (partition by src, t) = 1 order by t)
        to ${q(out)} (format parquet, compression zstd)`);
      const stats = (await c.runAndReadAll(`select count(*)::int n, min(t)::bigint lo, max(t)::bigint hi from read_parquet(${q(out)})`)).getRowObjects()[0] as any;
      const bytes = await readFile(out);
      await storage.put(key, bytes, "application/vnd.apache.parquet");
      await withMember(uid, async (tx) => {
        await tx.execute(sql`insert into point_months(user_id, month, key, n, bytes, min_t, max_t, updated_at)
          values (${uid}, ${month}, ${key}, ${Number(stats.n)}, ${bytes.length}, ${Number(stats.lo)}, ${Number(stats.hi)}, ${Math.floor(Date.now() / 1000)})
          on conflict (user_id, month) do update set n = excluded.n, bytes = excluded.bytes, min_t = excluded.min_t, max_t = excluded.max_t, updated_at = excluded.updated_at`);
        const lo = Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1, 1) / 1000;
        await tx.execute(sql`delete from points where user_id = ${uid} and t < ${before} and t >= ${lo} and t < ${lo + 32 * 86400}
          and to_char(to_timestamp(t) at time zone 'UTC', 'YYYY-MM') = ${month}`);
      });
    }
  } finally {
    c.closeSync();
    await rm(dir, { recursive: true, force: true });
  }
  return { months: byMonth.size, points: rows.length };
}

/** Every member with points to compact, oldest first; stops when the time budget runs out. */
export async function compactAll(budgetMs = 240_000) {
  // first, visits in finished imports, while their points are still in the table (a quarter of the time at most)
  const imported = await import("./visits.js").then((v) => v.fromImports(null, Date.now() + budgetMs / 4)).catch(() => null);
  if (!storage.configured()) return { skipped: "object storage isn't configured", imported };
  const end = Date.now() + budgetMs, before = Math.floor(Date.now() / 1000) - KEEP_DAYS * 86400;
  const purged = await purgeImports(end - 60_000);
  const members = await queryRows<{ user_id: string }>(db(), sql`select user_id from points where t < ${before} group by user_id order by min(t) limit 200`);
  const done: { uid: string; months: number; points: number }[] = [];
  for (const m of members) {
    if (Date.now() > end - 20_000) break;
    done.push({ uid: m.user_id, ...(await compactMember(m.user_id, before)) });
  }
  const visited = await recentVisits(end - 15_000);
  return { members: done.length, points: done.reduce((a, d) => a + d.points, 0), purged, visits: visited, imported };
}

/** Nightly: find visits in the last two days for members whose trackers sent points. */
async function recentVisits(until: number) {
  const since = Math.floor(Date.now() / 1000) - 2 * 86400;
  const members = await queryRows<{ user_id: string }>(db(), sql`select user_id from points where t >= ${since} group by user_id limit 500`);
  const v = await import("./visits.js");
  let n = 0;
  for (const m of members) {
    if (Date.now() > until) break;
    const to = Math.floor(Date.now() / 1000);
    await v.rebuild(m.user_id, since, to, (await history(m.user_id, since, to, { zones: false, limit: 200_000 })) as any[]).catch(() => null);
    n++;
  }
  return n;
}

/** Removed imports: rewrite each compacted month they touched without their points, then mark them deleted. */
async function purgeImports(until: number) {
  const gone = await queryRows<{ user_id: string; id: string; first_t: number | null; last_t: number | null }>(db(),
    sql`select user_id, id, first_t, last_t from imports where state = 'deleting' order by created_at limit 20`);
  let n = 0;
  for (const g of gone) {
    if (Date.now() > until) break;
    const src = `import:${g.id}`;
    const months = await withMember(g.user_id, (tx) => queryRows<{ month: string; key: string }>(tx, g.first_t == null ? sql`select month, key from point_months where false`
      : sql`select month, key from point_months where user_id = ${g.user_id} and max_t >= ${g.first_t} and min_t <= ${g.last_t} order by month`));
    const dir = await mkdtemp(join(tmpdir(), "ia-purge-"));
    const c = await duck();
    try {
      for (const m of months) {
        const r = await storage.get(m.key); if (!r) continue;
        const old = join(dir, `${m.month}-old.parquet`), out = join(dir, `${m.month}.parquet`);
        await writeFile(old, new Uint8Array(await r.arrayBuffer()));
        await c.run(`copy (select * from read_parquet(${q(old)}) where src <> ${q(src)} order by t) to ${q(out)} (format parquet, compression zstd)`);
        const stats = (await c.runAndReadAll(`select count(*)::int n, min(t)::bigint lo, max(t)::bigint hi from read_parquet(${q(out)})`)).getRowObjects()[0] as any;
        const bytes = await readFile(out);
        await storage.put(m.key, bytes, "application/vnd.apache.parquet");
        await withMember(g.user_id, (tx) => tx.execute(sql`update point_months set n = ${Number(stats.n)}, bytes = ${bytes.length},
          min_t = ${stats.lo == null ? null : Number(stats.lo)}, max_t = ${stats.hi == null ? null : Number(stats.hi)}, updated_at = ${Math.floor(Date.now() / 1000)}
          where user_id = ${g.user_id} and month = ${m.month}`));
      }
    } finally {
      c.closeSync();
      await rm(dir, { recursive: true, force: true });
    }
    await withMember(g.user_id, (tx) => tx.execute(sql`delete from points where user_id = ${g.user_id} and src = ${src}`));
    await withMember(g.user_id, (tx) => tx.execute(sql`update imports set state = 'deleted' where user_id = ${g.user_id} and id = ${g.id}`));
    n++;
  }
  return n;
}

export type Agg = "points" | "days" | "heat" | "cells" | "celldays";
/**
 * A member's points between two times, from the Parquet months and the recent table together, with privacy zones applied.
 * `every` thins the line to one point per that many seconds (replays and long ranges); `heat` returns ~100 m cells.
 */
export async function history(uid: string, from: number, to: number, o: { every?: number; agg?: Agg; limit?: number; zones?: boolean; precision?: number } = {}) {
  const months = (await withMember(uid, (tx) => queryRows<{ month: string; key: string }>(tx,
    sql`select month, key from point_months where user_id = ${uid} and max_t >= ${from} and min_t <= ${to} order by month`)))
    .filter((m) => monthsBetween(from, to).includes(m.month));
  const recent = await withMember(uid, (tx) => queryRows<any>(tx, sql`select t, lat, lng, acc, alt, speed, src, flag from points
    where user_id = ${uid} and t between ${from} and ${to}`));
  const dir = await mkdtemp(join(tmpdir(), "ia-hist-"));
  const c = await duck();
  try {
    const files: string[] = [];
    for (const m of months) {
      const r = await storage.get(m.key); if (!r) continue;
      const f = join(dir, `${m.month}.parquet`); await writeFile(f, new Uint8Array(await r.arrayBuffer())); files.push(f);
    }
    const fresh = join(dir, "recent.json");
    await writeFile(fresh, recent.map((p) => JSON.stringify({ ...p, t: Number(p.t) })).join("\n") || "");
    const parts = [...files.map((f) => `select * from read_parquet(${q(f)})`)];
    if (recent.length) parts.push(`select * from read_json(${q(fresh)}, format='newline_delimited', columns={t:'BIGINT', lat:'DOUBLE', lng:'DOUBLE', acc:'FLOAT', alt:'FLOAT', speed:'FLOAT', src:'VARCHAR', flag:'VARCHAR'})`);
    if (!parts.length) return [];
    // imports being removed are left out at once; their months are rewritten at the next compaction
    const hidden = await (await import("./imports.js")).hiddenSources(uid);
    const notHidden = hidden.length ? ` and src not in (${hidden.map(q).join(", ")})` : "";
    // privacy zones apply before anything is aggregated, so no cell, heat or count can show what's inside one
    const zones = o.zones === false || o.agg === "days" ? [] : await listZones(uid);
    const inZone = zones.map((z: any) => ` and 6371000 * sqrt(power(radians(lat - ${Number(z.lat)}), 2) + power(radians(lng - ${Number(z.lng)}) * cos(radians(${Number(z.lat)})), 2)) > ${Number(z.radius_m)}`).join("");
    const base = `(select * from (${parts.join(" union all ")}) where t between ${Math.floor(from)} and ${Math.floor(to)} and flag is null${notHidden}${inZone})`;
    const limit = Math.min(o.limit ?? 50_000, 300_000);
    const p = Math.min(Math.max(Math.round(o.precision ?? 2), 1), 4);
    let query: string;
    if (o.agg === "heat") query = `select round(lat, 3) lat, round(lng, 3) lng, count(*)::int n from ${base} group by 1, 2 order by n desc limit ${limit}`;
    // fog of war: every grid cell (0.01° ≈ 1 km at precision 2) with points in it
    else if (o.agg === "cells") query = `select round(lat, ${p}) lat, round(lng, ${p}) lng, count(*)::int n, min(t)::bigint first, max(t)::bigint last from ${base} group by 1, 2 order by n desc limit ${limit}`;
    // countries and cities: each cell on each (UTC) day it was visited
    else if (o.agg === "celldays") query = `select round(lat, ${p}) lat, round(lng, ${p}) lng, strftime(to_timestamp(t), '%Y-%m-%d') "day", count(*)::int n, min(t)::bigint first
      from ${base} group by 1, 2, 3 order by 3 limit ${limit}`;
    else if (o.agg === "days") query = `select strftime(to_timestamp(t), '%Y-%m-%d') "day", count(*)::int n, min(t)::bigint first, max(t)::bigint last from ${base} group by 1 order by 1`;
    else if (o.every && o.every > 1) query = `select min(t)::bigint t, arg_min(lat, t) lat, arg_min(lng, t) lng from ${base} group by t // ${Math.floor(o.every)} order by 1 limit ${limit}`;
    else query = `select t::bigint t, lat, lng, acc, alt, speed, src from ${base} qualify row_number() over (partition by src, t) = 1 order by t limit ${limit}`;
    const rows = (await c.runAndReadAll(query)).getRowObjects().map((r: any) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === "bigint" ? Number(v) : v])));
    if (o.agg === "days" || o.zones === false) return rows;
    return hide(rows as any[], zones);
  } finally {
    c.closeSync();
    await rm(dir, { recursive: true, force: true });
  }
}
