/**
 * Operations views. The administrator gets the whole fleet and a drill-down per member: the task queue, every
 * rate-limit window, the last day of Foursquare calls (hourly, by group and outcome), recent calls, cache and
 * snapshot versions, the pass lease and real-time pushes. Members get a plain-language summary of their own sync.
 */
import { asc, eq, sql } from "drizzle-orm";
import { APPROVED, statusOf } from "../auth.js";
import { db, queryOne, queryRows, withMember, type Tx } from "../db/client.js";
import { kvGet, now, nowInt } from "../db/kv.js";
import { user } from "../db/schema.js";
import { CALL_HISTORY, rateSnapshot } from "../fsq/client.js";
import { STAGE_LABELS } from "../sync/engine.js";

const LABEL = Object.fromEntries(STAGE_LABELS);

async function queueSummary(tx: Tx, t: number) {
  const q = await queryOne(tx, sql`select count(*) filter (where status = 'pending')::int pending,
      count(*) filter (where status = 'pending' and next_at <= ${t}::float8)::int due,
      count(*) filter (where status = 'running')::int running, count(*) filter (where status = 'failed')::int failed,
      min(next_at) filter (where status = 'pending' and next_at > ${t}::float8) next_at,
      min(updated_at) filter (where status = 'pending' and next_at <= ${t}::float8) oldest_due
    from tasks`);
  return { ...q, oldest_due_age: q.oldest_due ? Math.round(t - q.oldest_due) : null };
}

/** One line per approved member: is their sync healthy, busy, waiting or broken? */
export async function fleet() {
  const t = now();
  const members = await db().select().from(user).where(APPROVED).orderBy(asc(user.handle));
  return Promise.all(members.map((u) => withMember(u.id, async (tx) => {
    const rate = await rateSnapshot(tx, undefined, t);
    const calls = await queryOne(tx, sql`select count(*) filter (where ts > ${t - 3600}::float8)::int as last_hour,
        count(*) filter (where ts > ${t - 86400}::float8)::int as last_day,
        count(*) filter (where ts > ${t - 3600}::float8 and (status >= 400 or status = 0))::int errors_hour from api_calls`);
    const lease = await kvGet<any>(tx, "pass_lease");
    return { id: u.id, handle: u.handle, name: u.name, status: statusOf(u), state: u.syncState ?? "idle", message: u.syncMessage,
      last_tick: u.lastTick, running: Boolean(lease && lease.until > t), queue: await queueSummary(tx, t), calls,
      limited: rate.filter((g) => g.wait > 0).map((g) => ({ group: g.group, until: Math.round(t + g.wait) })),
      last_push: await kvGet(tx, "last_push"), error: await kvGet(tx, "sync_error") };
  })));
}

/** Everything about one member's sync, for the administrator. */
export async function drill(uid: string) {
  const t = now();
  const [u] = await db().select().from(user).where(eq(user.id, uid)).limit(1);
  if (!u) return null;
  return withMember(uid, async (tx) => {
    const byKind = await queryRows(tx, sql`select kind, grp, status, count(*)::int n, min(next_at) next_at, max(attempts)::int attempts
      from tasks group by kind, grp, status order by kind, status`);
    const stages = new Map<string, any>();
    for (const r of byKind) {
      const s = stages.get(r.kind) ?? { kind: r.kind, label: LABEL[r.kind] ?? r.kind, group: r.grp, pending: 0, running: 0, done: 0, failed: 0, skipped: 0, next_at: null, max_attempts: 0 };
      s[r.status] = r.n;
      if (r.status === "pending" && r.next_at != null) s.next_at = s.next_at == null ? r.next_at : Math.min(s.next_at, r.next_at);
      s.max_attempts = Math.max(s.max_attempts, r.attempts ?? 0);
      stages.set(r.kind, s);
    }
    const hourly = await queryRows(tx, sql`select (floor(ts / 3600)::bigint * 3600) as hour, grp,
        count(*)::int calls, count(*) filter (where status between 200 and 299)::int ok,
        count(*) filter (where status in (403, 429))::int limited, count(*) filter (where status >= 500 or status = 0)::int server,
        count(*) filter (where status between 400 and 499 and status not in (403, 429))::int client, min(remaining) min_remaining
      from api_calls where ts > ${t - 86400}::float8 group by 1, 2 order by 1, 2`);
    const recent = await queryRows(tx, sql`select ts, grp, method, path, status, remaining, lim from api_calls order by ts desc limit 60`);
    const failed = await queryRows(tx, sql`select kind, key, attempts, last_error, updated_at from tasks where status = 'failed'
      order by updated_at desc limit 30`);
    const skipped = await queryRows(tx, sql`select kind, key, attempts, last_error, updated_at from tasks where status = 'skipped'
      order by updated_at desc limit 30`);
    const upcoming = await queryRows(tx, sql`select kind, key, priority, next_at, attempts, last_error from tasks
      where status = 'pending' order by next_at, priority desc limit 20`);
    const lease = await kvGet<any>(tx, "pass_lease");
    const snap = await queryOne(tx, sql`select (v::json->>'at')::float8 at, (v::json->>'v')::int v from kv where k = 'snap_overview'`);
    return {
      member: { id: u.id, handle: u.handle, name: u.name, status: statusOf(u), state: u.syncState ?? "idle", message: u.syncMessage,
        last_tick: u.lastTick, writes: u.allowWrites },
      queue: { ...(await queueSummary(tx, t)), stages: [...stages.values()], upcoming, failed, skipped },
      rate: await rateSnapshot(tx, undefined, t),
      calls: { history_hours: CALL_HISTORY / 3600, hourly, recent },
      cache: { data_version: await kvGet(tx, "data_version", 0), snapshot_at: snap?.at ?? null,
        snapshot_version: snap?.v ?? null, last_plan_at: await kvGet(tx, "last_plan_at"),
        run: await kvGet(tx, "run_id", 0), run_started_at: await kvGet(tx, "run_started_at"),
        run_finished_at: await kvGet(tx, "run_finished_at") },
      lease: lease && lease.until > t ? { until: Math.round(lease.until) } : null,
      realtime: { last_push: await kvGet(tx, "last_push") },
      error: await kvGet(tx, "sync_error"),
      at: nowInt(),
    };
  });
}

/** A member's own sync in plain language. */
export async function health(u: typeof user.$inferSelect) {
  const t = now();
  return withMember(u.id, async (tx) => {
    const q = await queueSummary(tx, t);
    const rate = await rateSnapshot(tx, undefined, t);
    const waiting = rate.filter((g) => g.wait > 0);
    const push = await kvGet<any>(tx, "last_push");
    const state = u.syncState === "auth_error" ? "reconnect" : (await kvGet(tx, "sync_error")) ? "problem"
      : q.pending + q.running === 0 ? "up_to_date" : q.due === 0 && waiting.length ? "waiting" : "syncing";
    const resumes = waiting.length ? Math.round(t + Math.min(...waiting.map((g) => g.wait))) : q.next_at ? Math.round(q.next_at) : null;
    return { state, last_update: u.lastTick, resumes_at: state === "waiting" ? resumes : null,
      queued: q.pending + q.running, live: { last_checkin_at: push?.at ?? null } };
  });
}
