/**
 * Durability: the canonical archive that keeps Internet Adventurer working if Foursquare (or anything else) goes away.
 *
 * - Backups: every table as gzipped JSON lines in object storage (R2), with a manifest. Member tables are read and
 *   restored per member under row-level security. Daily or weekly on a schedule, or on demand, with retention of
 *   7 daily, 8 weekly and 12 monthly (on-demand ones stay until deleted). Scope: data + app, or app only (the deployed
 *   commit, its migrations and settings, plus the source tarball when GITHUB_TOKEN is set).
 * - Master copy: the community roll-up (every public aggregate and the reference data) kept every day under backups/community/,
 *   never pruned, separate from the backups.
 * - Media archive: the administrators' photos and every sticker image, copied once, served from storage when the
 *   original host fails.
 * - Restore: takes a safety backup first, then replaces every table from the chosen backup (sessions are kept).
 *
 * Jobs run in steps of ~40 s (each admin poll or cron tick does one), so nothing outgrows a function's time limit.
 */
import { sql } from "drizzle-orm";
import { gunzipSync, gzipSync } from "node:zlib";
import { readFileSync, readdirSync } from "node:fs";
import { db, queryOne, queryRows, withMember } from "../db/client.js";
import { MEMBER_TABLES } from "../db/schema.js";
import { env, fsq, USER_AGENT } from "../env.js";
import { stateGet, stateSet } from "./settings.js";
import * as storage from "./storage.js";
import * as trips from "./trips.js";

const PART_ROWS = 4000;
const SKIP = new Set(["rate_hits", "__drizzle_migrations"]);
const MEMBER = new Set<string>(MEMBER_TABLES);
const nowS = () => Math.floor(Date.now() / 1000);
const ident = (t: string) => `"${t.replace(/"/g, "")}"`;

type Keep = { daily: number; weekly: number; monthly: number; yearly: number };
export type Settings = { schedule: "off" | "daily" | "weekly"; hour: number; weekday: number; scope: "data+app" | "app"; media: boolean; master: boolean; keep: Keep;
  /** scheduled backups and the daily roll-up wait until this time (unix seconds); null: not paused */ paused_until: number | null };
// relaxed by default (cheaper), with guarantees: the newest good data backup is never pruned, one backup a year is kept
// for good, and the daily master copy is separate and never pruned
const KEEP_DEFAULT: Keep = { daily: 3, weekly: 4, monthly: 6, yearly: 99 };
const DEFAULTS: Settings = { schedule: "daily", hour: 3, weekday: 0, scope: "data+app", media: true, master: true, keep: KEEP_DEFAULT, paused_until: null };
export const settings = async (): Promise<Settings> => { const s = await stateGet<Partial<Settings>>("backup_settings", {});
  return { ...DEFAULTS, ...s, keep: { ...KEEP_DEFAULT, ...(s.keep ?? {}) } }; };
export async function saveSettings(b: any) {
  const cur = await settings();
  const next: Settings = {
    schedule: ["off", "daily", "weekly"].includes(b.schedule) ? b.schedule : cur.schedule,
    hour: Number.isInteger(b.hour) && b.hour >= 0 && b.hour < 24 ? b.hour : cur.hour,
    weekday: Number.isInteger(b.weekday) && b.weekday >= 0 && b.weekday < 7 ? b.weekday : cur.weekday,
    scope: b.scope === "app" || b.scope === "data+app" ? b.scope : cur.scope,
    media: typeof b.media === "boolean" ? b.media : cur.media, master: typeof b.master === "boolean" ? b.master : cur.master,
    keep: Object.fromEntries((Object.keys(KEEP_DEFAULT) as (keyof Keep)[]).map((k) => {
      const v = Number(b.keep?.[k]);
      return [k, Number.isInteger(v) && v >= 1 && v <= 400 ? v : (cur.keep?.[k] ?? KEEP_DEFAULT[k])];
    })) as Keep,
    paused_until: pauseUntil(b.paused_until, cur.paused_until),
  };
  await stateSet("backup_settings", next);
  return next;
}

/** A pause end from input: an ISO time or unix seconds in the future (at most 90 days), null to resume now, else unchanged. */
function pauseUntil(x: unknown, cur: number | null): number | null {
  if (x === undefined) return cur;
  if (x === null || x === "") return null;
  const t = typeof x === "number" ? x : Math.floor(Date.parse(String(x)) / 1000);
  if (!Number.isFinite(t)) throw Object.assign(new Error(`"${String(x)}" isn't a time; use an ISO time like 2026-11-23T03:00:00Z.`), { status: 400 });
  const now = Math.floor(Date.now() / 1000);
  if (t <= now) throw Object.assign(new Error("The pause has to end in the future."), { status: 400 });
  if (t > now + 90 * 86400) throw Object.assign(new Error("Backups can be paused for 90 days at most."), { status: 400 });
  return t;
}
const pausedNow = (s: Settings) => Boolean(s.paused_until && Date.now() / 1000 < s.paused_until);

// ------------------------------------------------------------------------------------------------ tables ---
/** Every table, parents before children (by foreign keys), so a restore can insert in this order. */
async function tables(): Promise<string[]> {
  const ts = (await queryRows(db(), sql`select tablename from pg_tables where schemaname = 'public'`)).map((r) => r.tablename as string).filter((t) => !SKIP.has(t));
  const deps = await queryRows(db(), sql`select c.conrelid::regclass::text child, c.confrelid::regclass::text parent from pg_constraint c
    join pg_namespace n on n.oid = c.connamespace where c.contype = 'f' and n.nspname = 'public'`);
  const clean = (t: string) => t.replace(/^"|"$/g, "");
  const parents = new Map(ts.map((t) => [t, new Set<string>()]));
  for (const d of deps) if (clean(d.child) !== clean(d.parent)) parents.get(clean(d.child))?.add(clean(d.parent));
  const out: string[] = [], seen = new Set<string>();
  const visit = (t: string, path = new Set<string>()) => {
    if (seen.has(t) || path.has(t)) return;
    path.add(t);
    for (const p of parents.get(t) ?? []) if (parents.has(p)) visit(p, path);
    seen.add(t); out.push(t);
  };
  for (const t of ts.sort()) visit(t);
  return out;
}
const approvedIds = async () => (await queryRows(db(), sql`select id from "user" order by created_at`)).map((r) => r.id as string);

// ------------------------------------------------------------------------------------------------- jobs ---
type Step = { table: string; uid?: string };
type Job = {
  id: string; kind: "backup" | "restore"; scope: "data+app" | "app"; tags: string[]; started: number; by: string | null;
  steps: Step[]; i: number; cursor: string | null; part: number; files: { key: string; table: string; uid?: string; rows: number; bytes: number }[];
  rows: number; bytes: number; error?: string; done?: number; from?: string; phase?: string; sessions?: any[]; then?: string;
  paused?: number;   // a paused backup holds its place (nothing else starts) and picks up from the same step on resume
};
const JOB = "backup_job";
export const current = () => stateGet<Job | null>(JOB, null);
const save = (j: Job | null) => stateSet(JOB, j);

// ids sort by time and never collide (two backups in the same second must not share files)
const stamp = (d = new Date()) => `${d.toISOString().replace(/[-:]/g, "").replace(/\.(\d{3})Z$/, "$1Z")}${Math.random().toString(36).slice(2, 6)}`;

/** Start a backup (or a restore, which first takes a safety backup). One job at a time. */
export async function start(kind: "backup" | "restore", opts: { scope?: "data+app" | "app"; tags?: string[]; by?: string | null; from?: string }) {
  if (!storage.configured()) throw new Error("Object storage isn't configured: set S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY, and the bucket in Admin › Backups › Storage.");
  const cur = await current();
  if (cur && !cur.done && !cur.error && nowS() - cur.started < 6 * 3600) throw new Error(`A ${cur.kind} is already running (${cur.id}).`);
  if (kind === "restore") {
    const m = await manifest(opts.from!);
    if (!m) throw new Error("No such backup.");
    if (m.scope === "app") throw new Error("That backup has no data to restore (it's app only).");
    // a safety backup first; the restore follows when it's done
    const safety = await newBackup("data+app", ["manual", "pre-restore"], opts.by ?? null);
    safety.then = opts.from;
    await save(safety);
    return safety;
  }
  const j = await newBackup(opts.scope ?? "data+app", opts.tags ?? ["manual"], opts.by ?? null);
  if (longTerm(j.tags)) await storage.setLongTerm([...(await index()).filter((b) => longTerm(b.tags)).map((b) => b.id), j.id]);
  await save(j);
  return j;
}
async function newBackup(scope: "data+app" | "app", tags: string[], by: string | null): Promise<Job> {
  const steps: Step[] = [];
  if (scope === "data+app") {
    const uids = await approvedIds();
    for (const t of await tables()) {
      if (MEMBER.has(t)) for (const uid of uids) steps.push({ table: t, uid });
      else steps.push({ table: t });
    }
  }
  return { id: `${stamp()}-${scope === "app" ? "app" : "full"}`, kind: "backup", scope, tags, started: nowS(), by, steps, i: 0, cursor: null, part: 0, files: [], rows: 0, bytes: 0 };
}

/** Pause, resume or stop the running backup. Restores can't be paused or stopped: half a restore is worse than either. */
export async function control(action: "pause" | "resume" | "stop", by: string | null) {
  const j = await current();
  if (!j || j.done || j.error) throw Object.assign(new Error("Nothing is running."), { status: 409 });
  if (j.kind === "restore" || j.then) throw Object.assign(new Error("A restore (and its safety backup) can't be paused or stopped."), { status: 409 });
  if (action === "pause") await save({ ...j, paused: nowS() });
  else if (action === "resume") await save({ ...j, paused: undefined });
  else {
    await save({ ...j, paused: undefined, error: `Stopped by ${by ?? "the administrator"}` });
    await storage.delPrefix(`backups/database/${j.id}/`).catch(() => {});   // no half-backups left behind
  }
  return summary(await current());
}

/** Do up to `budgetMs` of the running job. Returns the job's state. */
export async function step(budgetMs = 40_000) {
  let j = await current();
  if (!j || j.done || j.error || j.paused) return j;
  const until = Date.now() + budgetMs;
  try {
    while (Date.now() < until && j && !j.done) {
      j = j.kind === "backup" ? await backupStep(j) : await restoreStep(j);
      await save(j);
    }
  } catch (e: any) {
    j = { ...j!, error: String(e?.message ?? e).slice(0, 500) };
    await save(j);
  }
  return j;
}

async function backupStep(j: Job): Promise<Job> {
  if (j.i >= j.steps.length) return finishBackup(j);
  const s = j.steps[j.i];
  // the alias must not match any column name (held_out has a column `t`: to_jsonb(t) dumped that column, not the row)
  const read = async (tx: any) => (await tx.execute(sql`select ctid::text c, to_jsonb(ia_row__) r from ${sql.raw(ident(s.table))} ia_row__
    ${j.cursor ? sql`where ctid > ${j.cursor}::tid` : sql``} order by ctid limit ${PART_ROWS}`)).rows as any[];
  const rows = s.uid ? await withMember(s.uid, read) : await read(db());
  if (rows.length) {
    const body = gzipSync(Buffer.from(rows.map((r) => JSON.stringify(r.r)).join("\n") + "\n"));
    const key = `backups/database/${j.id}/tables/${s.table}${s.uid ? `.${s.uid}` : ""}.${String(j.part).padStart(4, "0")}.jsonl.gz`;
    await storage.put(key, body, "application/gzip");
    j.files.push({ key, table: s.table, uid: s.uid, rows: rows.length, bytes: body.length });
    j.rows += rows.length; j.bytes += body.length;
  }
  if (rows.length < PART_ROWS) return { ...j, i: j.i + 1, cursor: null, part: 0 };
  return { ...j, cursor: rows.at(-1).c, part: j.part + 1 };
}

async function appInfo(id: string) {
  const migrations = (() => { try { return readdirSync(new URL("../../drizzle/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort(); } catch { return []; } })();
  const files: Record<string, string> = {};
  for (const m of migrations) { try { files[`drizzle/${m}`] = readFileSync(new URL(`../../drizzle/${m}`, import.meta.url), "utf8"); } catch { /* not bundled */ } }
  const info = { commit: env("VERCEL_GIT_COMMIT_SHA") ?? null, repo: env("VERCEL_GIT_REPO_OWNER") && env("VERCEL_GIT_REPO_SLUG") ? `${env("VERCEL_GIT_REPO_OWNER")}/${env("VERCEL_GIT_REPO_SLUG")}` : null,
    deployment: env("VERCEL_URL") ?? null, migrations, settings: await queryRows(db(), sql`select k, v, at from app_state where k not like 'backup_%'`),
    env_names: Object.keys(process.env).filter((k) => /^(R2_|S3_|BACKUP_S3_|RESEND|MAIL_|GOOGLE_|FIRECRAWL|FOURSQUARE|BETTER_AUTH|CRON|DATABASE)/.test(k)).sort() };
  await storage.put(`backups/database/${id}/app/app.json`, JSON.stringify(info, null, 1), "application/json");
  for (const [k, v] of Object.entries(files)) await storage.put(`backups/database/${id}/app/${k}`, v, "text/plain");
  let source: string | null = null;
  if (env("GITHUB_TOKEN") && info.repo && info.commit) {
    try {
      const r = await fetch(`https://api.github.com/repos/${info.repo}/tarball/${info.commit}`,
        { headers: { Authorization: `Bearer ${env("GITHUB_TOKEN")}`, "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(30_000) });
      if (r.ok) { const b = new Uint8Array(await r.arrayBuffer()); await storage.put(`backups/database/${id}/app/source.tar.gz`, b, "application/gzip"); source = `backups/database/${id}/app/source.tar.gz`; }
    } catch { /* the commit id still identifies the source */ }
  }
  return { commit: info.commit, repo: info.repo, migrations: migrations.length, source };
}

async function finishBackup(j: Job): Promise<Job> {
  const app = await appInfo(j.id);
  const byTable: Record<string, { rows: number; files: string[] }> = {};
  for (const f of j.files) { const t = (byTable[f.table] ??= { rows: 0, files: [] }); t.rows += f.rows; t.files.push(f.key); }
  const man = { id: j.id, at: j.started, finished: nowS(), scope: j.scope, tags: j.tags, by: j.by, rows: j.rows, bytes: j.bytes, app,
    order: [...new Set(j.files.map((f) => f.table))], tables: byTable, format: "jsonl.gz (one JSON object per row, as to_jsonb)" };
  await storage.put(`backups/database/${j.id}/manifest.json`, JSON.stringify(man, null, 1), "application/json");
  await storage.put("backups/latest.json", JSON.stringify({ id: j.id, at: j.started, scope: j.scope }), "application/json");
  await index(true);
  if (j.tags.some((t) => ["daily", "weekly", "monthly", "yearly"].includes(t))) await prune();
  const done = { ...j, done: nowS(), files: [], phase: "done" };
  if (j.then) {   // a restore was waiting for this safety backup
    const m = await manifest(j.then);
    const r: Job = { id: `restore-${stamp()}`, kind: "restore", scope: "data+app", tags: [], started: nowS(), by: j.by, from: j.then, phase: "truncate",
      steps: (m.files ?? flatFiles(m)).map((key: string) => ({ table: key })), i: 0, cursor: null, part: 0, files: [], rows: 0, bytes: 0 };
    await stateSet("backup_last", done);
    return r;
  }
  await stateSet("backup_last", done);
  return done;
}
const flatFiles = (m: any): string[] => (m.order as string[]).flatMap((t) => m.tables[t].files);

async function restoreStep(j: Job): Promise<Job> {
  if (j.phase === "truncate") {
    const sessions = await queryRows(db(), sql`select to_jsonb(s) r from session s where expires_at > now()`);
    const ts = (await tables()).filter((t) => t !== "app_state");
    await db().execute(sql.raw(`truncate ${ts.map(ident).join(", ")} cascade`));
    return { ...j, phase: "load", sessions: sessions.map((s) => s.r) };
  }
  if (j.i >= j.steps.length) {
    // accounts deleted after the backup was taken stay deleted (their shared rows go with them)
    const gone = await stateGet<string[]>("deleted_users", []);
    if (gone.length) await db().execute(sql`delete from "user" where id = any(${sql.param(gone)})`);
    await reopenSessions(j);
    await db().execute(sql`select setval(pg_get_serial_sequence('security_events', 'id'), coalesce((select max(id) from security_events), 1))`).catch(() => {});
    await stateSet("backup_last_restore", { from: j.from, at: nowS(), rows: j.rows });
    return { ...j, done: nowS(), phase: "done", steps: [], sessions: [] };
  }
  const key = j.steps[j.i].table;
  const m = key.match(/tables\/([a-z_]+)(?:\.([0-9a-f-]{36}))?\.\d{4}\.jsonl\.gz$/);
  if (!m) return { ...j, i: j.i + 1 };
  const [, table, uid] = m;
  if (table === "app_state" || table === "session") return { ...j, i: j.i + 1 };
  if (uid && (await stateGet<string[]>("deleted_users", [])).includes(uid)) return { ...j, i: j.i + 1 };   // deleted since: stays deleted   // keep the live settings, job state and sessions
  const res = await storage.get(key);
  if (!res) throw new Error(`Backup file missing: ${key}`);
  const lines = gunzipSync(Buffer.from(await res.arrayBuffer())).toString("utf8").split("\n").filter(Boolean);
  const load = async (tx: any) => {
    for (let k = 0; k < lines.length; k += 500) {
      const batch = `[${lines.slice(k, k + 500).join(",")}]`;
      await tx.execute(sql`insert into ${sql.raw(ident(table))} overriding system value
        select * from jsonb_populate_recordset(null::${sql.raw(ident(table))}, ${batch}::jsonb) on conflict do nothing`);
    }
  };
  if (uid) await withMember(uid, load); else await load(db());
  // the admin running the restore keeps their session: it comes back as soon as the accounts do, not only at the end,
  // so a restore that takes several step requests isn't cut off half way
  if (table === "user") await reopenSessions(j);
  return { ...j, i: j.i + 1, rows: j.rows + lines.length };
}

/** Bring back the sessions that were open when the restore started (their accounts permitting). Safe to repeat. */
async function reopenSessions(j: Job) {
  for (const s of j.sessions ?? []) await db().execute(sql`insert into session select * from jsonb_populate_record(null::session, ${JSON.stringify(s)}::jsonb)
    where exists (select 1 from "user" u where u.id = ${s.user_id}) on conflict do nothing`).catch(() => {});
}

// ------------------------------------------------------------------------------------------ the catalogue ---
async function manifest(id: string): Promise<any | null> {
  if (!/^\d{8}T\d{9}Z[a-z0-9]{0,4}-(full|app)$/.test(id)) return null;
  const r = await storage.get(`backups/database/${id}/manifest.json`);
  return r ? r.json() : null;
}
/** Monthly and yearly backups are kept for months: they live in the backup bucket (see storage.place). */
const longTerm = (tags: string[] = []) => tags.includes("monthly") || tags.includes("yearly");
/** The list of backups (kept in app_state for a quick Admin view; rebuilt from storage after each backup). */
export async function index(refresh = false): Promise<any[]> {
  if (!refresh) return stateGet<any[]>("backups", []);
  const keys = (await storage.list("backups/database/")).filter((o) => o.key.endsWith("/manifest.json"));
  const out: any[] = [];
  for (const k of keys) { const m = await (await storage.get(k.key))?.json().catch(() => null); if (m) out.push({ id: m.id, at: m.at, scope: m.scope, tags: m.tags, rows: m.rows, bytes: m.bytes, commit: m.app?.commit ?? null }); }
  out.sort((a, b) => b.at - a.at);
  await stateSet("backups", out);
  const run = await current();   // a long-term backup still being written has no manifest yet
  await storage.setLongTerm([...out.filter((b) => longTerm(b.tags)).map((b) => b.id), ...(run && !run.done && !run.error && longTerm(run.tags) ? [run.id] : [])]);
  return out;
}
/** Retention (relaxed, configurable; defaults 3 daily, 4 weekly, 6 monthly, every yearly): on-demand and pre-restore
 * backups stay until deleted, and the newest data backup is always kept whatever the counts say. */
/** Remove backups beyond the keep counts (dry: only say which). */
export async function prune(dry = false, opts: { keep?: Record<string, number>; manualMaxAgeS?: number } = {}) {
  const all = await index(true);
  const K = opts.keep ?? (await settings()).keep;
  const keep = new Set<string>(), cut = Math.floor(Date.now() / 1000) - (opts.manualMaxAgeS ?? Infinity);
  // on-demand backups stay, unless the caller (the aggressive low-cost clean-up) gives them an age limit
  for (const b of all) if ((b.tags.includes("manual") || !b.tags.length) && b.at >= cut) keep.add(b.id);
  const newestData = all.find((b) => b.scope !== "app");
  if (newestData) keep.add(newestData.id);
  for (const [tag, n] of Object.entries(K)) all.filter((b) => b.tags.includes(tag)).slice(0, n).forEach((b) => keep.add(b.id));
  const gone = all.filter((b) => !keep.has(b.id));
  if (dry) return gone.map((b) => b.id);
  for (const b of gone) await storage.delPrefix(`backups/database/${b.id}/`);
  if (gone.length) await index(true);
  return gone.map((b) => b.id);
}
/**
 * Delete backups for good, in both buckets. Refused while a backup or restore runs.
 *   olderThanS omitted: everything under backups/ (every database backup, the community roll-ups and latest.json)
 *   olderThanS given:   only database backups and dated roll-ups older than that, so a fresh backup can start clean
 * Returns how many objects were deleted and their size.
 */
export async function removeAll(olderThanS?: number): Promise<{ deleted: number; bytes: number; purged: string[] }> {
  const j = await current();
  if (j && !j.done && !j.error) throw Object.assign(new Error(`A ${j.kind} is running (${j.id}); stop it or let it finish first.`), { status: 409 });
  if (olderThanS === undefined) {
    const all = await storage.inventory("backups/"), ids = (await index(true)).map((b) => b.id);
    await storage.delPrefix("backups/");
    await index(true);
    return { deleted: all.length, bytes: all.reduce((a, o) => a + o.size, 0), purged: ids };
  }
  const cut = Math.floor(Date.now() / 1000) - olderThanS, day = new Date(cut * 1000).toISOString().slice(0, 10);
  const old = (await index(true)).filter((b) => b.at < cut).map((b) => b.id);
  let deleted = 0, bytes = 0;
  for (const id of old) {
    const files = await storage.inventory(`backups/database/${id}/`);
    await storage.delPrefix(`backups/database/${id}/`);
    deleted += files.length; bytes += files.reduce((a, o) => a + o.size, 0);
  }
  for (const o of await storage.inventory("backups/community/")) {
    const d = o.key.match(/backups\/community\/(\d{4}-\d{2}-\d{2})\.json\.gz$/)?.[1];
    if (d && d < day) { await storage.delPrefix(o.key); deleted++; bytes += o.size; }
  }
  await index(true);
  return { deleted, bytes, purged: old };
}
export async function remove(id: string) {
  if (!(await manifest(id))) return false;
  await storage.delPrefix(`backups/database/${id}/`);
  await index(true);
  return true;
}
/** A short-lived signed link to download one backup file (the manifest lists them). */
export async function fileStream(id: string, path: string) {
  if (!(await manifest(id)) || path.includes("..")) return null;
  return storage.get(`backups/database/${id}/${path}`);
}

// --------------------------------------------------------------------------------------------- schedule ---
/** Is a scheduled backup due? Daily at `hour` UTC, or weekly on `weekday` at `hour`. */
async function due(s: Settings) {
  if (s.schedule === "off" || pausedNow(s)) return null;
  const d = new Date();
  if (d.getUTCHours() < s.hour) return null;
  if (s.schedule === "weekly" && d.getUTCDay() !== s.weekday) return null;
  const last = await stateGet<{ day?: string }>("backup_scheduled", {});
  const day = d.toISOString().slice(0, 10);
  if (last.day === day) return null;
  const all = await index();
  const tags = [s.schedule === "weekly" ? "weekly" : "daily"];
  if (s.schedule === "daily" && d.getUTCDay() === s.weekday) tags.push("weekly");
  const month = day.slice(0, 7);
  if (!all.some((b) => b.tags.includes("monthly") && new Date(b.at * 1000).toISOString().startsWith(month))) tags.push("monthly");
  if (!all.some((b) => b.tags.includes("yearly") && new Date(b.at * 1000).toISOString().startsWith(day.slice(0, 4)))) tags.push("yearly");
  return { day, tags };
}

/** When the next scheduled backup runs (unix seconds; the scheduler ticks every 30 minutes), or null when the schedule is off. */
export function nextRun(s: Settings, now = new Date()): number | null {
  if (s.schedule === "off") return null;
  const from = s.paused_until && s.paused_until * 1000 > now.getTime() ? new Date(s.paused_until * 1000) : now;
  for (let d = 0; d < 9; d++) {
    const c = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate() + d, s.hour));
    if (c < from) continue;
    if (s.schedule === "weekly" && c.getUTCDay() !== s.weekday) continue;
    return Math.floor(c.getTime() / 1000);
  }
  return null;
}

/** One cron tick: carry on the running job, or start the scheduled backup; refresh the master copy and media daily. */
export async function tick(budgetMs = 35_000) {
  const out: any = { health: await probeFoursquare().catch(() => null) };
  if (!storage.configured()) return { ...out, storage: "not configured" };
  const s = await settings();
  const running = await current();
  if (running && !running.done && !running.error && !running.paused) return { ...out, job: summary(await step(budgetMs)) };
  const d = running?.paused && !running.done && !running.error ? null : await due(s);   // a paused backup holds the slot
  if (d) {
    await stateSet("backup_scheduled", { day: d.day });
    await start("backup", { scope: s.scope, tags: d.tags, by: "schedule" });
    return { ...out, started: d, job: summary(await step(budgetMs)) };
  }
  const day = new Date().toISOString().slice(0, 10);
  const daily = await stateGet<{ master?: string; media?: string }>("archive_daily", {});
  if (s.master && daily.master !== day && !pausedNow(s)) {
    const { community } = await import("./community-archive.js");
    const body = gzipSync(Buffer.from(JSON.stringify(await community())));
    await storage.put(`backups/community/${day}.json.gz`, body, "application/gzip");
    await storage.put("backups/community/latest.json.gz", body, "application/gzip");
    await stateSet("archive_daily", { ...daily, master: day });
    out.master = day;
  } else if (s.media) {
    out.media = await archiveMedia(Math.min(budgetMs, 30_000));
    if (out.media.remaining === 0) await stateSet("archive_daily", { ...daily, media: day });
  }
  return out;
}
export const summary = (j: Job | null) => j && { id: j.id, kind: j.kind, scope: j.scope, tags: j.tags, started: j.started, done: j.done ?? null,
  error: j.error ?? null, phase: j.phase ?? null, progress: j.steps.length ? Math.round((100 * j.i) / j.steps.length) : j.done ? 100 : 0,
  steps: j.steps.length, step: j.i, rows: j.rows, bytes: j.bytes, from: j.from ?? null, then: j.then ?? null, paused: j.paused ?? null,
  state: j.done ? "done" : j.error ? (j.error.startsWith("Stopped") ? "stopped" : "failed") : j.paused ? "paused" : "running" };

// ------------------------------------------------------------------------------------------- media archive ---
const MEDIA_KINDS = { photo: "media/photos", sticker: "media/stickers" } as const;
/** Copy what isn't archived yet: every sticker image, and the photos of the administrators (and anyone listed). */
export async function archiveMedia(budgetMs = 30_000) {
  const until = Date.now() + budgetMs;
  let copied = 0, failed = 0, outOfTime = false;
  const stickers = await queryRows(db(), sql`select s.id, s.image from stickers s where s.image is not null
    and not exists (select 1 from media_archive m where m.kind = 'sticker' and m.ref = s.id) limit 500`);
  for (const s of stickers) {
    if (Date.now() > until) { outOfTime = true; break; }
    (await copyMedia("sticker", s.id, null, s.image)) ? copied++ : failed++;
  }
  const extra = (await stateGet<string[]>("media_handles", [])).map((h) => h.toLowerCase());
  const owners = outOfTime ? [] : await queryRows(db(), sql`select id from "user" where role = 'admin' or lower(handle) = any(${sql.param(extra.length ? extra : ["-"])})`);
  for (const o of owners) {
    const have = new Set((await queryRows(db(), sql`select ref from media_archive where kind = 'photo' and user_id = ${o.id}`)).map((r) => r.ref));
    const todo = (await withMember(o.id, (tx) => trips.allPhotos(tx))).filter((p: any) => !have.has(p.id));
    for (const p of todo) {
      if (Date.now() > until) { outOfTime = true; break; }
      const src = await withMember(o.id, (tx) => trips.photoById(tx, p.id, p.c ?? undefined));
      if (src) (await copyMedia("photo", p.id, o.id, src.src)) ? copied++ : failed++;
    }
    if (outOfTime) break;
  }
  return { copied, failed, remaining: outOfTime ? 1 : 0 };
}
async function copyMedia(kind: keyof typeof MEDIA_KINDS, ref: string, uid: string | null, url: string) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(20_000), redirect: "follow" });
    if (!r.ok) return false;
    const type = r.headers.get("content-type") ?? (kind === "sticker" ? "image/png" : "image/jpeg");
    const b = new Uint8Array(await r.arrayBuffer());
    const key = `${MEDIA_KINDS[kind]}/${uid ? `${uid}/` : ""}${ref.replace(/[^A-Za-z0-9_.-]/g, "_")}`;
    await storage.put(key, b, type);
    await db().execute(sql`insert into media_archive(key, user_id, kind, ref, bytes, type, at) values (${key}, ${uid}, ${kind}, ${ref}, ${b.length}, ${type}, ${nowS()})
      on conflict (key) do nothing`);
    return true;
  } catch { return false; }
}
/** An archived copy, if there is one (photos only for their owner). */
export async function archived(kind: "photo" | "sticker", ref: string, uid?: string | null): Promise<Response | null> {
  if (!storage.configured()) return null;
  const m = await queryOne(db(), kind === "photo"
    ? sql`select key, type from media_archive where kind = 'photo' and ref = ${ref} and user_id = ${uid ?? ""}`
    : sql`select key, type from media_archive where kind = 'sticker' and ref = ${ref}`);
  if (!m) return null;
  const r = await storage.get(m.key).catch(() => null);
  return r ? new Response(r.body, { headers: { "Content-Type": m.type ?? "image/jpeg", "Cache-Control": kind === "sticker" ? "public, max-age=604800" : "private, max-age=86400" } }) : null;
}
export async function mediaStats() {
  return queryRows(db(), sql`select kind, count(*)::int n, coalesce(sum(bytes), 0)::bigint bytes, max(at) last from media_archive group by kind`);
}

// ---------------------------------------------------------------------------------------- Foursquare health ---
/** Is Foursquare answering? Two failed probes in a row (one per 30-minute cron tick, so about an hour) count as down hard. @public (tests) */
export async function probeFoursquare() {
  let up = false;
  try {
    const r = await fetch(`${fsq.apiBase()}/venues/categories?v=20240101`, { signal: AbortSignal.timeout(8000) });
    up = r.status < 500;   // 400/401 without a token still means the API is there
  } catch { up = false; }
  const h = await stateGet<{ fails: number; since: number | null; last: number }>("fsq_health", { fails: 0, since: null, last: 0 });
  const next = up ? { fails: 0, since: null, last: nowS() } : { fails: h.fails + 1, since: h.since ?? nowS(), last: nowS() };
  await stateSet("fsq_health", next);
  return { up, fails: next.fails };
}
export const foursquareDown = async () => (await stateGet<{ fails: number }>("fsq_health", { fails: 0 })).fails >= 2;

// ---------------------------------------------------------------------------------------- deleted accounts ---
const DELETED_GRACE_DAYS = 30;
const OWNER_COLS = ["user_id", "host_id", "userId"] as const;
/**
 * Backups forget deleted members 30 days after deletion (the privacy policy's promise): their per-member files are
 * deleted from every backup, and their rows are filtered out of the shared tables' files (user, sessions, games…).
 * Until then a backup can still hold them, but a restore never brings a deleted account back.
 */
export async function scrubDeleted(budgetMs = 25_000) {
  if (!storage.configured()) return { scrubbed: [] as string[] };
  const at = await stateGet<Record<string, number>>("deleted_users_at", {});
  const done = new Set(await stateGet<string[]>("deleted_users_scrubbed", []));
  const due = Object.entries(at).filter(([id, t]) => !done.has(id) && t <= nowS() - DELETED_GRACE_DAYS * 86400).map(([id]) => id);
  if (!due.length) return { scrubbed: [] as string[] };
  const until = Date.now() + budgetMs, gone = new Set(due), scrubbed: string[] = [];
  for (const b of await index(true)) {
    if (Date.now() > until) return { scrubbed, more: true };
    const m = await manifest(b.id);
    if (!m?.tables) continue;
    let changed = false;
    for (const [table, t] of Object.entries<any>(m.tables)) {
      const keep: string[] = [];
      for (const key of t.files as string[]) {
        const uid = key.match(/\.([A-Za-z0-9_-]+)\.\d{4}\.jsonl\.gz$/)?.[1];
        if (uid && gone.has(uid)) { await storage.delPrefix(key); changed = true; continue; }   // a member's own file
        if (!uid) {
          const r = await storage.get(key);
          if (r) {
            const lines = gunzipSync(Buffer.from(await r.arrayBuffer())).toString().split("\n").filter(Boolean);
            const left = lines.filter((l) => { const row = JSON.parse(l); return !(table === "user" ? gone.has(row.id) : OWNER_COLS.some((c) => gone.has(row[c]))); });
            if (left.length !== lines.length) {
              await storage.put(key, gzipSync(Buffer.from(left.join("\n") + (left.length ? "\n" : ""))), "application/gzip");
              t.rows -= lines.length - left.length; changed = true;
            }
          }
        }
        keep.push(key);
      }
      t.files = keep;
    }
    if (changed) { m.scrubbed = [...new Set([...(m.scrubbed ?? []), ...due])]; await storage.put(`backups/database/${b.id}/manifest.json`, JSON.stringify(m, null, 1), "application/json"); }
  }
  for (const id of due) { await storage.delPrefix(`media/photos/${id}/`).catch(() => {}); scrubbed.push(id); }
  await stateSet("deleted_users_scrubbed", [...done, ...scrubbed].slice(-5000));
  return { scrubbed };
}
