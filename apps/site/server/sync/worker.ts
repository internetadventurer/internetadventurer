/** The sync worker: what a sync-member delivery does, the 30-minute scheduler, and member-facing controls. */
import { effects } from "../features/costs.js";
import { APPROVED, isApproved } from "../auth.js";
import { asc, eq, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db, withMember, type Tx } from "../db/client.js";
import { kvDel, kvGet, kvSet, now, nowInt } from "../db/kv.js";
import { user } from "../db/schema.js";
import { afterPass, statusSnapshot } from "../features/snapshots.js";
import { pass, REFRESH_HOURS } from "./engine.js";
import { notLive, registerLocal, wake } from "./queue.js";
import { currentRun, enqueue, startRun, WRITE_KINDS, WRITES_OFF } from "./tasks.js";

// seconds of new work per delivery. The function stops at 300 s; the budget is only checked between tasks, and the
// end of a run (planning, publishing stats) comes after it, so leave two minutes of headroom.
const PASS_BUDGET = 180;

/** Mirror the member's consent into their own rows: the planner and engine read it from there. */
export async function syncWrites(tx: Tx, allowed: boolean): Promise<boolean> {
  if (Boolean(await kvGet(tx, "writes_allowed")) !== allowed) {
    await kvSet(tx, "writes_allowed", allowed);
    if (allowed) // writes back on: queued writes parked while off can go again
      await tx.execute(sql`update tasks set status = 'pending', next_at = 0 where status = 'skipped' and last_error = ${WRITES_OFF}`);
    else         // off: nothing already queued may reach Foursquare
      await tx.execute(sql`update tasks set status = 'skipped', last_error = ${WRITES_OFF} where kind = any(${sql.param(WRITE_KINDS)})
        and status in ('pending', 'running', 'failed')`);
  }
  return allowed;
}

/** At most one pass per member at a time (duplicate or overlapping deliveries just reschedule). The lease
 * outlives a crashed pass by a minute at most. */
const LEASE_SECONDS = PASS_BUDGET + 60;
async function acquireLease(uid: string): Promise<string | null> {
  const token = randomUUID(), t = now();
  const r = await withMember(uid, (tx) => tx.execute(sql`insert into kv(k, v) values ('pass_lease', ${JSON.stringify({ token, until: t + LEASE_SECONDS })})
    on conflict (user_id, k) do update set v = excluded.v where (kv.v::json->>'until')::float8 < ${t}::float8 returning k`));
  return r.rows.length ? token : null;
}
const releaseLease = (uid: string, token: string) =>
  withMember(uid, (tx) => tx.execute(sql`delete from kv where k = 'pass_lease' and v::json->>'token' = ${token}`));

const touch = (uid: string, cols: Partial<typeof user.$inferInsert>) => db().update(user).set(cols).where(eq(user.id, uid));

/** Keep the last sync error where the member (and the administrator) can see it. */
export async function recordSyncError(uid: string, where: string, e: unknown): Promise<string> {
  const msg = `${(e as any)?.name ?? "Error"}: ${(e as any)?.message ?? e}`.slice(0, 400);
  console.error(`sync ${where} failed for ${uid}`, e);
  try {
    await withMember(uid, (tx) => kvSet(tx, "sync_error", { at: nowInt(), where, message: msg }));
    await touch(uid, { syncState: "error", syncMessage: `Sync ${where} failed: ${msg}`.slice(0, 300) });
  } catch { /* the database itself may be what's failing */ }
  return msg;
}

/** One delivery: a pass, snapshots, account state, and the next wake-up. Throws only when it wants a retry. */
export async function handleSync(uid: string): Promise<void> {
  if (await notLive()) { await wake(uid); return; }   // an old or preview deployment: hand the member to the live one
  const [u] = await db().select().from(user).where(eq(user.id, uid)).limit(1);
  if (!u || !isApproved(u)) return;               // deleted or not (any more) approved: drop the message
  const lease = await acquireLease(uid);
  if (!lease) { await wake(uid, 60); return; }               // another delivery is mid-pass: look again shortly
  let r;
  try {
    await withMember(uid, (tx) => syncWrites(tx, u.allowWrites));
    r = await pass(uid, PASS_BUDGET);
  } catch (e) {
    await recordSyncError(uid, "step", e);
    throw e;                                                 // Vercel Queues redelivers with backoff
  } finally {
    await releaseLease(uid, lease).catch(() => {});
  }
  await afterPass(uid, r);
  await touch(uid, { lastTick: nowInt(), syncState: r.state, syncMessage: r.message.slice(0, 300) });
  if (r.state === "auth_error" || r.state === "finished") return;
  const delay = r.nextAt == null ? 60 : Math.max(0, r.nextAt - now());
  await wake(uid, delay);
}

registerLocal(({ uid }) => handleSync(uid));

/** Resume (queue everything due now) or start a full re-sync, then wake the worker. */
export async function restartSync(uid: string, full: boolean) {
  const out = await withMember(uid, async (tx) => {
    const r = await startRun(tx, full);
    await kvSet(tx, "last_plan_at", 0);
    await kvDel(tx, "sync_error");
    await statusSnapshot(tx, uid, true);
    return r;
  });
  await touch(uid, { syncState: "running", syncMessage: full ? "Full re-sync queued" : "Sync resumed" });
  await wake(uid);
  return { run: out.run, new_run: out.isNew, full };
}

/** Every 30 minutes (each tick wakes the database, which Neon then bills for ~5 min): wake approved members whose sync has work, is stale, or was never started. */
export async function schedule(): Promise<{ woken: string[] }> {
  const members = await db().select({ id: user.id, handle: user.handle, state: user.syncState, last: user.lastTick })
    .from(user).where(APPROVED).orderBy(asc(user.lastTick));
  const woken: string[] = [];
  const fx = await effects();   // low-cost / minimal modes refresh less often (pushes still arrive in real time)
  for (const m of members) {
    const idle = nowInt() - (m.last ?? 0);
    const due = m.state === "auth_error" ? false
      : m.state === "finished" ? idle > Math.max(REFRESH_HOURS, fx.refreshHours) * 3600
      : idle > 10 * 60;                                      // running/paused/error but quiet for 10 min: nudge it
    if (due || m.last == null) { await wake(m.id); woken.push(m.handle ?? m.id); }
  }
  return { woken };
}

/** Re-read every list (followed, created, saved, liked) and re-score favorites once they land. With maxAge, only when
 * the last re-index is older than that many seconds (used at sign-in so curators' changes flow in). */
export async function reindexLists(uid: string, maxAge = 0, full = maxAge === 0): Promise<{ ok: boolean; run?: number; skipped?: boolean }> {
  const out = await withMember(uid, async (tx) => {
    const last = (await kvGet<number>(tx, "lists_reindex_at")) ?? 0;
    if (maxAge && nowInt() - last < maxAge) return null;
    const run = await currentRun(tx);
    // start the list pages over: the index re-plans them (saves and likes first, unchanged lists skipped)
    await tx.execute(sql`delete from tasks where kind = 'list_page' and status in ('pending', 'skipped', 'failed')`);
    await enqueue(tx, "lists_index", `run${run}:reindex:${nowInt()}`, {}, { force: true });
    await kvSet(tx, "scored_run", 0);
    await kvSet(tx, "lists_full", full);
    await kvSet(tx, "lists_reindex_at", nowInt());
    return { run };
  });
  if (!out) return { ok: true, skipped: true };
  await wake(uid);
  return { ok: true, ...out };
}
