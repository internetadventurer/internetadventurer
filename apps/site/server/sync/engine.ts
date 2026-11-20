/**
 * Runs a member's sync in budgeted passes (one per queue delivery), plus status and ETA.
 *
 * Stateless between passes: the task list, rate-limit windows and run progress all live in Postgres. Each task
 * runs in its own transaction (row-locked with SKIP LOCKED, so two deliveries never run the same task) and a
 * failing task is rolled back to a savepoint and recorded. Rate limits never sleep: the task is re-queued for
 * when its window reopens and other groups carry on.
 */
import { sql } from "drizzle-orm";
import { fsqToken } from "../auth.js";
import { queryOne, queryRows, withMember, type Tx } from "../db/client.js";
import { kvDel, kvGet, kvSet, now } from "../db/kv.js";
import { CREDIT_BACKOFF_MAX, CREDIT_BACKOFF_MIN, CREDIT_RETRY_KINDS } from "../env.js";
import { ApiError, AuthError, FsqClient, RateLimited, rateSnapshot } from "../fsq/client.js";
import { normalizeAll } from "../geo/admin1.js";
import { currentRun, finishRun, GROUP, HANDLERS, listsSynced, plan, startRun, WRITE_KINDS, WRITES_OFF, writesPolicy } from "./tasks.js";

const GROUPS = ["users", "lists", "venues", "geo"] as const;
const GROUP_LABELS: Record<string, string> = { users: "Profile & checkins", lists: "Lists & saves",
  venues: "Places", geo: "Boundaries" };
const CREDIT_LABELS: Record<string, string> = { save_venue: "Saving places to your Foursquare Saved list" };
export const STAGE_LABELS: [string, string][] = [
  ["profile", "Profile"], ["categories", "Category taxonomy"], ["checkins_page", "Checkin history"],
  ["collection_ref", "Parks, UNESCO sites and wonders (reference data)"], ["lists_index", "List index"], ["list_page", "List pages (saved, liked, followed, created)"],
  ["save_venue", "Add to Saved"], ["venue_details", "Place details"], ["collection", "Friends, tips, mayorships, photos, trips"], ["atlas_country", "Boundaries (regions, provinces, counties)"],
  ["ml_delete", "Best-of lists: delete (recreate)"], ["ml_ensure", "Best-of lists: create / rename"],
  ["ml_remove", "Best-of lists: removals"], ["ml_add", "Best-of lists: additions"],
];
const MAX_ATTEMPTS = 6;
const ORPHAN_AFTER = 600;    // a task "running" this long belonged to a pass that died
export const REFRESH_HOURS = 20;    // a finished sync starts its next incremental run after this long
const PLAN_EVERY = 600;             // planner (relatively heavy queries) at most every 10 minutes

const fmtUtc = (t: number) => new Date(t * 1000).toISOString().slice(11, 16);

type Outcome = "next" | "auth";

/** Run one task and record the outcome, inside the caller's transaction. */
async function process(tx: Tx, uid: string, client: FsqClient, row: any): Promise<Outcome> {
  const t = now();
  if (!HANDLERS[row.kind]) {
    // unknown here: either retired by an upgrade, or new and this is an older deployment still draining the queue.
    // Wait for a newer worker; park it for good only after a week.
    const old = (row.updated_at ?? t) < t - 7 * 86400;
    await tx.execute(old ? sql`update tasks set status = 'skipped', last_error = 'retired task kind', updated_at = ${t} where id = ${row.id}`
      : sql`update tasks set status = 'pending', next_at = ${t + 600}, last_error = 'waiting for the latest deployment' where id = ${row.id}`);
    return "next";
  }
  if (WRITE_KINDS.includes(row.kind) && !(await writesPolicy(tx))[0]) { // never write without consent
    await tx.execute(sql`update tasks set status = 'skipped', last_error = ${WRITES_OFF}, updated_at = ${t} where id = ${row.id}`);
    return "next";
  }
  try {
    await tx.transaction((sp) => HANDLERS[row.kind]({ client, uid }, sp, JSON.parse(row.payload || "{}")));
    await tx.execute(sql`update tasks set status = 'done', last_error = null, updated_at = ${now()} where id = ${row.id}`);
    if (CREDIT_RETRY_KINDS.has(row.kind) && (await kvGet(tx, `credit_backoff:${row.kind}`))) { // credits are back
      await kvDel(tx, `credit_backoff:${row.kind}`);
      await tx.execute(sql`update tasks set next_at = 0, last_error = null where kind = ${row.kind}
        and status = 'pending' and last_error like '402%'`);
    }
  } catch (e: any) {
    if (e instanceof RateLimited) {
      await tx.execute(sql`update tasks set status = 'pending', next_at = ${e.until}, last_error = ${String(e.message)} where id = ${row.id}`);
    } else if (e instanceof AuthError) {
      await tx.execute(sql`update tasks set status = 'pending', last_error = ${String(e.message)} where id = ${row.id}`);
      return "auth";
    } else if (e instanceof ApiError && e.status === 402 && CREDIT_RETRY_KINDS.has(row.kind)) {
      // free endpoint short on credits: park the whole kind until the next probe window
      const k = `credit_backoff:${row.kind}`;
      const prev = (await kvGet<any>(tx, k)) ?? {};
      const wait = Math.min(CREDIT_BACKOFF_MAX, Math.max(CREDIT_BACKOFF_MIN, 2 * (prev.wait ?? 0)));
      const until = now() + wait;
      await tx.execute(sql`update tasks set status = 'pending', next_at = ${until},
        last_error = ${`402 ${e.errorType}: retrying at ${fmtUtc(until)} UTC`}, updated_at = ${now()}
        where kind = ${row.kind} and status in ('pending', 'running')`);
      await kvSet(tx, k, { wait, until, probes: (prev.probes ?? 0) + 1 });
    } else if (e instanceof ApiError && e.status === 402) {
      // this one resource needs credits (e.g. a premium list): skip just this task, never its whole kind
      await tx.execute(sql`update tasks set status = 'skipped', last_error = ${`402 ${e.errorType}: ${e.detail}`.slice(0, 300)},
        updated_at = ${now()} where id = ${row.id}`);
    } else { // retry with backoff, then park as failed
      const attempts = row.attempts + 1;
      const retryable = e instanceof ApiError ? e.retryable : true;
      const status = attempts >= MAX_ATTEMPTS || !retryable ? "failed" : "pending";
      await tx.execute(sql`update tasks set status = ${status}, attempts = ${attempts},
        next_at = ${now() + Math.min(3600, 30 * 2 ** attempts)}, last_error = ${`${e?.name ?? "Error"}: ${e?.message ?? e}`.slice(0, 500)},
        updated_at = ${now()} where id = ${row.id}`);
      console.warn(`task ${row.kind} ${row.key} failed (${attempts}):`, e?.message ?? e);
    }
  }
  return "next";
}

export type PassResult = { state: string; message: string; processed: number; pending: number; nextAt: number | null;
  seconds: number };

/** Do as much of a member's sync as fits in `budget` seconds. */
export async function pass(uid: string, budget = 240): Promise<PassResult> {
  const t0 = now();
  const token = await fsqToken(uid);
  if (!token) return { state: "auth_error", message: "Sign in with Foursquare again.", processed: 0, pending: 0, nextAt: null, seconds: 0 };
  const client = new FsqClient(token, uid);
  // what the member had before this pass, so connected apps can be told about check-ins it brought in (features/webhooks.ts)
  const before = await withMember(uid, (tx) => queryOne<{ n: number; last: number | null }>(tx, sql`select count(*)::int n, max(created_at) last from checkins`));
  await withMember(uid, async (tx) => {
    // a pass killed mid-task (timeout, deploy) leaves its task "running": hand it back
    await tx.execute(sql`update tasks set status = 'pending' where status = 'running' and updated_at < ${now() - ORPHAN_AFTER}`);
    const run = await currentRun(tx);
    const finishedAt = (await kvGet<number>(tx, "run_finished_at", 0)) ?? 0;
    if (!run || ((await kvGet(tx, "run_complete")) === run && now() - finishedAt > REFRESH_HOURS * 3600)) await startRun(tx);
    if (now() - ((await kvGet<number>(tx, "last_plan_at", 0)) ?? 0) > PLAN_EVERY) {
      await plan(tx);
      await normalizeAll(tx);
      await kvSet(tx, "last_plan_at", now());
    }
  });
  let processed = 0, replans = 0, auth = false;
  while (now() - t0 < budget) {
    const outcome = await withMember(uid, async (tx) => {
      const row = await queryOne(tx, sql`select * from tasks where status = 'pending' and next_at <= ${now()}
        order by priority desc, id limit 1 for update skip locked`);
      if (!row) return null;
      await tx.execute(sql`update tasks set status = 'running', updated_at = ${now()} where id = ${row.id}`);
      return process(tx, uid, client, row);
    });
    if (outcome === null) {
      // the queue drained: new data may imply new work (lists → discovery → scores → saves, boundaries ...).
      // Planning is staged, so re-plan while it keeps producing work (bounded).
      if (replans >= 4) break;
      replans++;
      const more = await withMember(uid, async (tx) => { await plan(tx); await kvSet(tx, "last_plan_at", now());
        return (await queryOne(tx, sql`select count(*) n from tasks where status = 'pending' and next_at <= ${now()}`)).n as number; });
      if (!more && replans > 1) break;
      continue;
    }
    if (outcome === "auth") { auth = true; break; }
    processed++;
  }
  await client.limiter.prune();
  const after = await withMember(uid, (tx) => queryOne<{ n: number; last: number | null }>(tx, sql`select count(*)::int n, max(created_at) last from checkins`));
  if (Number(after?.n ?? 0) > Number(before?.n ?? 0))
    await import("../features/webhooks.js").then((w) => w.emit(uid, "checkins.synced",
      { added: Number(after!.n) - Number(before!.n), newest: after!.last == null ? null : Number(after!.last), previous_newest: before?.last == null ? null : Number(before.last) })).catch(() => 0);
  return withMember(uid, async (tx) => {
    const pending = (await queryOne(tx, sql`select count(*) n from tasks where status in ('pending', 'running')`)).n as number;
    const due = (await queryOne(tx, sql`select min(next_at) m from tasks where status = 'pending'`)).m as number | null;
    const run = await currentRun(tx);
    let state = "running", message = "";
    if (auth) {
      state = "auth_error"; message = "Foursquare rejected the token. Sign in with Foursquare again.";
    } else if (pending === 0 && (await listsSynced(tx)) && (await kvGet(tx, "run_complete")) !== run) {
      await finishRun(tx);
      state = "finished"; message = "Up to date.";
    } else if (!pending) {
      state = "finished"; message = "Up to date.";
    } else {
      message = `${pending.toLocaleString("en-US")} tasks queued` + (due && due > now() ? `; next at ${fmtUtc(due)} UTC` : "");
      const pause = due == null || due > now() ? await pauseInfo(tx, uid) : null;
      if (pause?.blocked) {
        state = "paused";
        message = `Paused by ${pause.groups.length ? "Foursquare rate limits" : "Foursquare credits"}; resumes ${fmtUtc(pause.until)} UTC.`;
      }
    }
    return { state, message, processed, pending, nextAt: due, seconds: Math.round((now() - t0) * 10) / 10 };
  });
}

// --------------------------------------------------------------------------------------- status / ETA ---
/** Why the sync is waiting, if it is: rate-limited groups with queued work, and credit back-offs. `blocked`
 * means nothing at all can run right now. Times are absolute (UTC epoch seconds). */
async function pauseInfo(tx: Tx, _uid: string) {
  const t = now();
  const pendingBy = new Map<string, number>((await queryRows(tx, sql`select grp, count(*) n from tasks where status = 'pending' group by grp`))
    .map((r) => [r.grp, Number(r.n)]));
  const groups = (await rateSnapshot(tx, [...GROUPS], t)).filter((g) => g.wait > 0 && pendingBy.get(g.group))
    .map((g) => ({ group: g.group, label: GROUP_LABELS[g.group], until: Math.round(t + g.wait), pending: pendingBy.get(g.group),
      used: g.used, limit: g.limit }));
  const credits: any[] = [];
  for (const kind of [...CREDIT_RETRY_KINDS].sort()) {
    const bo = await kvGet<any>(tx, `credit_backoff:${kind}`);
    if (bo && (bo.until ?? 0) > t) {
      const pending = (await queryOne(tx, sql`select count(*) n from tasks where kind = ${kind} and status = 'pending'`)).n;
      if (pending) credits.push({ kind, label: CREDIT_LABELS[kind] ?? kind, until: Math.round(bo.until), backoff: bo.wait, pending });
    }
  }
  if (!groups.length && !credits.length) return null;
  const dueNow = (await queryOne(tx, sql`select count(*) n from tasks where status = 'pending' and next_at <= ${t}`)).n;
  return { blocked: dueNow === 0, until: Math.min(...[...groups, ...credits].map((x) => x.until)), groups, credits, at: Math.round(t) };
}

function fmtEta(hours: number): string {
  if (hours <= 0) return "—";
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} min`;
  if (hours < 48) return `${hours.toFixed(1)} h`;
  return `${(hours / 24).toFixed(1)} days`;
}

export async function status(tx: Tx, uid: string) {
  const t = now();
  const counts = new Map<string, number>((await queryRows(tx, sql`select kind, status, count(*) n from tasks group by kind, status`))
    .map((r) => [`${r.kind}|${r.status}`, r.n]));
  const stages = [];
  for (const [kind, label] of STAGE_LABELS) {
    const d = Object.fromEntries(["pending", "running", "done", "failed", "skipped"].map((s) => [s, counts.get(`${kind}|${s}`) ?? 0]));
    const total = d.pending + d.running + d.done + d.failed;
    const bo = CREDIT_RETRY_KINDS.has(kind) ? await kvGet<any>(tx, `credit_backoff:${kind}`) : null;
    stages.push({ kind, label, group: GROUP[kind], ...d, total, pct: total ? Math.round((1000 * d.done) / total) / 10 : 0,
      paused_until: bo && (bo.until ?? 0) > t ? bo.until : null });
  }
  // extra calls not yet queued: remaining checkin pages
  const profileCheckins = (await kvGet<number>(tx, "profile_checkins")) ?? 0;
  const stored = (await queryOne(tx, sql`select count(*) n from checkins`)).n as number;
  const future: Record<string, number> = { users: Math.max(0, Math.ceil((profileCheckins - stored) / 250)
    - (counts.get("checkins_page|pending") ?? 0)), lists: 0, venues: 0, geo: 0 };
  const pendingBy = new Map<string, number>((await queryRows(tx, sql`select grp, count(*) n from tasks
    where status in ('pending','running') group by grp`)).map((r) => [r.grp, Number(r.n)]));
  const groups = [];
  let eta = 0;
  for (const r of await rateSnapshot(tx, [...GROUPS], t)) {
    const pending = (pendingBy.get(r.group) ?? 0) + future[r.group];
    const availableNow = Math.max(0, r.budget - r.used);
    const rest = Math.max(0, pending - availableNow);
    const hours = rest / r.budget + (Math.min(pending, availableNow) * 0.5) / 3600 + (rest ? r.wait / 3600 : 0);
    eta = Math.max(eta, hours);
    groups.push({ group: r.group, label: GROUP_LABELS[r.group], limit: r.limit, budget: r.budget, used: r.used, pending,
      wait: r.wait, frees_at: r.wait ? Math.round(t + r.wait) : null, eta_h: Math.round(hours * 100) / 100 });
  }
  const failed = await queryRows(tx, sql`select kind, key, attempts, last_error from tasks where status = 'failed'
    order by updated_at desc limit 20`);
  return { run: await currentRun(tx), stages, groups, pause: await pauseInfo(tx, uid), eta_hours: Math.round(eta * 100) / 100,
    eta_text: fmtEta(eta), checkins_stored: stored, profile_checkins: profileCheckins, failed,
    calls_last_hour: groups.reduce((s, g) => s + g.used, 0) };
}

