/** Your account (export, even while pending) and your sync (restart, progress, health). */
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { isApproved, PROVIDER, setProfileChangeHandler, type Member } from "../auth.js";
import { account } from "../db/schema.js";
import { db, withMember } from "../db/client.js";
import { kvGet } from "../db/kv.js";
import * as exp from "../features/account-export.js";
import * as ops from "../features/ops.js";
import * as own from "../features/own-backup.js";
import * as hooks from "../features/webhooks.js";
import { cachedStatus, publishStats } from "../features/snapshots.js";
import { STAGE_LABELS } from "../sync/engine.js";
import { recordSyncError, restartSync, syncWrites } from "../sync/worker.js";
import { getUser } from "./helpers.js";
import type { Env } from "./types.js";

const STUCK_AFTER = 3600;

function failedTasks(snap: any) {
  const labels = Object.fromEntries(STAGE_LABELS);
  return (snap?.sync?.failed ?? []).slice(0, 8).map((f: any) => ({ kind: f.kind, label: labels[f.kind] ?? f.kind, key: f.key,
    attempts: f.attempts, error: String(f.last_error ?? "").slice(0, 300) }));
}

function stuck(u: Member, snap: any) {
  const sync = snap?.sync ?? {};
  const queued = (sync.stages ?? []).reduce((n: number, st: any) => n + (st.pending ?? 0) + (st.running ?? 0), 0);
  if (!queued || (sync.pause && sync.pause.until > Date.now() / 1000)) return null;
  const last = u.lastTick ?? 0;
  if (Date.now() / 1000 - last < STUCK_AFTER) return null;
  return { since: last || null, queued };
}

/** Per-member progress from the snapshot the sync keeps (no queue scans per poll). */
export async function progress(uid: string) {
  const u = (await getUser(uid))!;
  return withMember(uid, async (tx) => {
    const snap = await cachedStatus(tx), sync = snap.sync ?? {};
    const runId = await kvGet(tx, "run_id"), complete = await kvGet(tx, "run_complete");
    return { state: u.syncState, message: u.syncMessage, last_tick: u.lastTick, pause: sync.pause ?? null, rate: sync.groups ?? null,
      error: await kvGet(tx, "sync_error"), failed: failedTasks(snap), stuck: stuck(u, snap), calls_last_hour: sync.calls_last_hour ?? null,
      run: runId ?? 0, full: Boolean(await kvGet(tx, "run_full")), started_at: await kvGet(tx, "run_started_at"),
      finished_at: await kvGet(tx, "run_finished_at"), complete: complete === runId,
      totals: snap.totals ?? {}, sync: snap.sync, at: snap.at ?? null, writes: u.allowWrites, selection: await kvGet(tx, "publish_selection") };
  });
}

/** Start a sync for a member, explaining a failure to start. */
export async function startSync(uid: string, full: boolean) {
  try { return await restartSync(uid, full); }
  catch (e) { throw new HTTPException(500, { message: `Couldn't start the sync: ${await recordSyncError(uid, "start", e)}` }); }
}

export function accountRoutes() {
  const app = new Hono<Env>();

  // connections: where your history is imported from (Foursquare today; more sources with the location platform)
  app.get("/api/v1/account/connections", async (c) => {
    const uid = c.get("user").id;
    const rows = (await db().select({ provider: account.providerId, since: account.createdAt }).from(account).where(eq(account.userId, uid)));
    const fsq = rows.find((r) => r.provider === PROVIDER);
    return c.json({ password: rows.some((r) => r.provider === "credential"),
      sources: [{ id: PROVIDER, name: "Foursquare & Swarm", connected: Boolean(fsq), since: fsq ? Math.floor(new Date(fsq.since).getTime() / 1000) : null,
        what: "Your checkins, lists, likes, tips and photos, imported with your permission and refreshed on demand." }],
      contribute: await (async () => {
        const ctb = await import("../features/contributors.js");
        const me = await ctb.forMember(uid);
        return { tier: me.tier, badges: me.badges, accounts: (["openstreetmap", "wikimedia"] as const).map((p) => {
          const s = p === "openstreetmap" ? me.osm : me.wikidata;
          return { id: p, name: ctb.PROVIDERS[p].project, ready: ctb.configured(p), connected: rows.some((r) => r.provider === p), username: s?.username ?? null,
            total: s?.total ?? null, since: s?.since ?? null, unit: ctb.PROVIDERS[p].unit, profile: s?.profile ?? null };
        }) };
      })() });
  });
  // Profile edits, email change, sessions and account deletion are Better Auth endpoints (/api/authentication/*);
  // a profile change re-publishes community stats and parks or resumes queued writes.
  setProfileChangeHandler(async (uid, changed) => {
    const u = await getUser(uid);
    if (!u || !isApproved(u)) return;   // nothing is processed for an account until it's approved
    if (changed.allowWrites) await withMember(uid, (tx) => syncWrites(tx, u.allowWrites));
    if (changed.isPublic) await publishStats(uid).catch(() => {});
    // the older account switches keep the profile page in step: public totals and the countries globe, or level and badges
    if (changed.switches) await (await import("../features/profile.js")).follow(uid, { isPublic: u.isPublic, showLevel: u.showLevel });
  });

  app.get("/api/v1/account/export", async (c) => c.json(await exp.manifest(c.get("user"))));
  // everything else of yours (contributions, circles, trips, devices, journals…), without secrets
  app.get("/api/v1/account/export-more", async (c) => c.json(await (await import("../features/export-more.js")).more(c.get("user").id)));
  app.get("/api/v1/account/export/:table", async (c) => {
    const table = c.req.param("table");
    if (!exp.exportable(table)) throw new HTTPException(404, { message: "Unknown table." });
    const after = Number(c.req.query("after") ?? 0), limit = Math.max(1, Math.min(Number(c.req.query("limit") ?? 500), 1000));
    return c.json(await exp.page(c.get("user").id, table, after, limit));
  });

  // backups to the member's own S3-compatible bucket: settings (never the secret), a test write on save, run now, remove
  app.get("/api/v1/account/backup", async (c) => c.json(await own.view(c.get("user").id)));
  app.put("/api/v1/account/backup", async (c) => c.json(await own.save(c.get("user").id, await c.req.json().catch(() => ({})))));
  app.delete("/api/v1/account/backup", async (c) => c.json(await own.remove(c.get("user").id)));
  app.post("/api/v1/account/backup/run", async (c) => c.json(await own.runNow(c.get("user").id)));
  // live updates to your site: the member's own signed webhook endpoints (features/webhooks.ts, MEMBER_EVENTS)
  const me = (c: any) => c.get("user").id as string;
  const json = (c: any) => c.req.json().catch(() => ({}));
  app.get("/api/v1/account/callbacks", async (c) => { c.header("Cache-Control", "private, no-store"); return c.json(await hooks.mine(me(c))); });
  app.post("/api/v1/account/callbacks", async (c) => c.json(await hooks.addMine(me(c), await json(c)), 201));
  app.put("/api/v1/account/callbacks/:id", async (c) => c.json(await hooks.update(me(c), c.req.param("id"), await json(c), "member")));
  app.delete("/api/v1/account/callbacks/:id", async (c) => c.json(await hooks.remove(me(c), c.req.param("id"), "member")));
  app.post("/api/v1/account/callbacks/:id/secret", async (c) => c.json(await hooks.rotate(me(c), c.req.param("id"), "member")));
  app.get("/api/v1/account/callbacks/:id/secret", async (c) => { c.header("Cache-Control", "private, no-store"); return c.json(await hooks.reveal(me(c), c.req.param("id"), "member")); });
  app.post("/api/v1/account/callbacks/:id/test", async (c) => c.json(await hooks.test(me(c), c.req.param("id"), "member")));
  app.get("/api/v1/account/callbacks/:id/deliveries", async (c) => c.json(await hooks.deliveries(me(c), c.req.param("id"), "member")));

  app.post("/api/v1/sync/restart", async (c) => c.json(await startSync(c.get("user").id, Boolean((await c.req.json().catch(() => ({}))).full))));
  app.get("/api/v1/sync/progress", async (c) => c.json(await progress(c.get("user").id)));
  app.get("/api/v1/sync/health", async (c) => c.json(await ops.health(c.get("user"))));
  return app;
}
