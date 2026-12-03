/** Your account (export, even while pending) and your sync (restart, progress, health). */
import { eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { contactEmail, isApproved, PROVIDER, setProfileChangeHandler, type Member } from "../auth.js";
import { account } from "../db/schema.js";
import { db, withMember } from "../db/client.js";
import { kvGet, nowInt } from "../db/kv.js";
import { MEMBER_TABLES } from "../db/schema.js";
import * as ops from "../features/ops.js";
import { cachedStatus, publishStats } from "../features/snapshots.js";
import { STAGE_LABELS } from "../sync/engine.js";
import { recordSyncError, restartSync, syncWrites } from "../sync/worker.js";
import { getUser, publicUser } from "./helpers.js";
import type { Env } from "./types.js";

// everything synced from Foursquare is the member's own: all of it goes in their export and backup
const EXPORT_TABLES = ["checkins", "venues", "categories", "lists", "list_items", "venue_areas", "managed_lists", "managed_items", "writes",
  "fsq_items", "checkin_people", "checkin_stickers", "venue_edits", "photo_labels"];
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

  app.get("/api/v1/account/export", async (c) => {
    const u = c.get("user");
    const out = await withMember(u.id, async (tx) => {
      const tables = [];
      for (const t of EXPORT_TABLES) tables.push({ name: t, rows: ((await tx.execute(sql.raw(`select count(*) n from ${t}`))).rows[0] as any).n });
      return { tables, summary: ((await kvGet<any>(tx, "snap_overview")) ?? {}).data ?? null,
        foursquare_profile: (await kvGet<any>(tx, "profile_raw")) ?? null };
    });
    const pu = publicUser(u);
    return c.json({ format: "internetadventurer/export-v2", generated_at: nowInt(),
      account: { handle: pu.handle, name: pu.name, home_city: pu.home_city, public: pu.public, allow_writes: pu.allow_writes,
        status: pu.status, created_at: pu.created_at }, email: contactEmail(u), ...out });
  });
  // everything else of yours (contributions, circles, trips, devices, journals…), without secrets
  app.get("/api/v1/account/export-more", async (c) => c.json(await (await import("../features/export-more.js")).more(c.get("user").id)));
  app.get("/api/v1/account/export/:table", async (c) => {
    const table = c.req.param("table");
    if (!EXPORT_TABLES.includes(table) || !(MEMBER_TABLES as readonly string[]).includes(table)) throw new HTTPException(404, { message: "Unknown table." });
    const after = Number(c.req.query("after") ?? 0), limit = Math.max(1, Math.min(Number(c.req.query("limit") ?? 500), 1000));
    const rows = await withMember(c.get("user").id, async (tx) => (await tx.execute(
      sql`select * from ${sql.identifier(table)} where rid > ${after} order by rid limit ${limit}`)).rows as any[]);
    const out = rows.map(({ user_id, rid, ...r }) => ({ _rowid: rid, ...r }));
    return c.json({ table, rows: out, next: out.length === limit ? out.at(-1)!._rowid : null });
  });

  app.post("/api/v1/sync/restart", async (c) => c.json(await startSync(c.get("user").id, Boolean((await c.req.json().catch(() => ({}))).full))));
  app.get("/api/v1/sync/progress", async (c) => c.json(await progress(c.get("user").id)));
  app.get("/api/v1/sync/health", async (c) => c.json(await ops.health(c.get("user"))));
  return app;
}
