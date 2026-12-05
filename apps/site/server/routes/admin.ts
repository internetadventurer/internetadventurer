/** Administrator: beta access decisions, operations, per-member tools, search-engine settings, weekly research. */
import * as paid from "../features/paidplaces.js";
import * as gmaps from "../features/gmaps.js";
import * as datasources from "../features/datasources.js";
import * as fsqos from "../features/fsqos.js";
import * as cleanup from "../cleanup/index.js";
import * as switches from "../features/switches.js";
import * as freshness from "../features/freshness.js";
import * as opstokens from "../features/opstokens.js";
import * as offline from "../features/offline.js";
import * as layout from "../features/layout.js";
import * as csp from "../security/csp.js";
import { asc, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { auth, contactEmail, isAdmin, isApproved } from "../auth.js";
import { db } from "../db/client.js";
import { nowInt } from "../db/kv.js";
import { user } from "../db/schema.js";
import { key } from "../env.js";
import * as mailer from "../features/mailer.js";
import * as ops from "../features/ops.js";
import * as research from "../features/research.js";
import * as security from "../features/security.js";
import * as costs from "../features/costs.js";
import * as basemap from "../features/basemap.js";
import * as analytics from "../features/analytics.js";
import * as vercel from "../features/vercel.js";
import * as audit from "../features/storage-audit.js";
import * as archiveFx from "../features/archive.js";
import * as settings from "../features/settings.js";
import { wake } from "../sync/queue.js";
import { progress, startSync } from "./account.js";
import { getUser, publicUser, withEmail } from "./helpers.js";
import { dispatchLists, listCandidates, recreateLists } from "./lists.js";
import type { Env } from "./types.js";
import * as config from "../config.js";
import * as setup from "../features/setup.js";

export function adminRoutes() {
  const app = new Hono<Env>();
  app.get("/api/v1/admin/users", async (c) => {
    const us = await db().select().from(user).orderBy(asc(sql`coalesce(${user.lastTick}, 0)`));
    return c.json({ mail: { configured: mailer.configured(), from: mailer.sender() }, users: us.map(withEmail) });
  });
  // Approve / decline / reset with the Better Auth admin API (it checks the caller is an admin), then notify.
  app.post("/api/v1/admin/users/:uid/status", async (c) => {
    const target = await getUser(c.req.param("uid"));
    const body = await c.req.json(), status = String(body.status ?? ""), reason = String(body.reason ?? "").trim().slice(0, 1000);
    if (!target) throw new HTTPException(404, { message: "No such account." });
    if (isAdmin(target)) throw new HTTPException(400, { message: "The administrator account is always approved." });
    if (!["approved", "pending", "rejected"].includes(status)) throw new HTTPException(400, { message: "bad status" });
    if (status === "rejected" && !reason) throw new HTTPException(400, { message: "Give a reason when denying access; it's included in the email." });
    const headers = c.req.raw.headers, userId = target.id;
    if (status === "rejected") await auth.api.banUser({ body: { userId, banReason: reason }, headers });   // also ends their sessions
    else {
      if (target.banned) await auth.api.unbanUser({ body: { userId }, headers });
      await auth.api.setRole({ body: { userId, role: (status === "approved" ? "member" : "pending") as any }, headers });
    }
    await db().update(user).set({ decidedAt: nowInt() }).where(eq(user.id, userId));
    const updated = (await getUser(userId))!;
    const email = ["approved", "rejected"].includes(status) && (body.notify ?? true)
      ? await mailer.decision(updated.name, contactEmail(updated), status, reason || null) : { sent: false, skipped: "not requested" };
    if (status === "approved") await wake(userId);   // first sync starts right away
    return c.json({ user: publicUser(updated), email });
  });
  app.get("/api/v1/admin/ops", async (c) => c.json({ members: await ops.fleet(), at: nowInt() }));

  app.put("/api/v1/admin/settings/indexing", async (c) => {
    const b = await c.req.json<{ site?: boolean; people?: boolean }>();
    const cur = await settings.indexing();
    const next = { site: typeof b.site === "boolean" ? b.site : cur.site, people: typeof b.people === "boolean" ? b.people : cur.people };
    await settings.stateSet("indexing", next);
    return c.json({ indexing: next });
  });
  app.get("/api/v1/admin/research", async (c) => c.json(await research.status()));

  // costs: the mode in force, why, the budget, this month's meter and estimate
  const costView = async () => ({ settings: await costs.settings(), ...(await costs.mode()), effects: costs.EFFECTS, spend: await costs.spend(),
    providers: costs.PROVIDER_NAMES, burst_per_minute: costs.burstPerMinute() });
  app.get("/api/v1/admin/costs", async (c) => { await costs.flush(); return c.json(await costView()); });
  // the hosting designs (Vercel primary, Hetzner standby, GKE) priced a month; the same model as the ops repo's ops/docs/models/hosting.py
  app.get("/api/v1/admin/costs/hosting", async (c) => c.json((await import("../features/hosting.js")).overview()));
  // storage & budget: inventory, clear-out list with savings, and the clear-out itself
  app.get("/api/v1/admin/storage", async (c) => c.json(await audit.overview()));
  app.post("/api/v1/admin/storage/optimize", async (c) => {
    const ids = (await c.req.json().catch(() => ({}))).ids;
    if (!Array.isArray(ids) || !ids.length) return c.json({ detail: "Pick what to clear." }, 400);
    const removed = await audit.optimize(ids.map(String));
    return c.json({ removed, ...(await audit.overview()) });
  });
  app.post("/api/v1/admin/archive/job/:action", async (c) => {
    const a = c.req.param("action");
    if (!["pause", "resume", "stop"].includes(a)) return c.json({ detail: "pause, resume or stop" }, 400);
    try { return c.json({ job: await archiveFx.control(a as any, c.get("user")?.name ?? null) }); }
    catch (e: any) { return c.json({ detail: e.message }, e.status ?? 400); }
  });
  // analytics (anonymous page views and flows, members, sign-ups, errors) and the deployment side from Vercel
  app.get("/api/v1/admin/analytics", async (c) => c.json(await analytics.report(Number(c.req.query("days")) || 30)));
  app.get("/api/v1/admin/vercel", async (c) => c.json(await vercel.overview(c.req.query("force") === "1")));
  const mapView = async () => ({ provider: await basemap.chosen(), available: basemap.available(), providers: basemap.PROVIDERS,
    mapbox_style: await basemap.mapboxStyle(), mapbox_styles: basemap.MAPBOX_STYLES.map(([id, label]) => ({ id, label })),
    geocoding: Boolean(key("MAPBOX_SECRET_TOKEN")) });
  app.get("/api/v1/admin/map", async (c) => c.json(await mapView()));
  app.post("/api/v1/admin/map", async (c) => {
    try { const b = await c.req.json().catch(() => ({})); await basemap.save(b.provider, b.mapbox_style); } catch (e: any) { return c.json({ detail: e.message }, 400); }
    return c.json(await mapView());
  });
  // paid Foursquare Places API: master switch (off by default), features, monthly cap, and re-sync after an estimate
  // Admin › Places: open data (free) freshness and refresh; paid and commercial data (Foursquare Places API, Mapbox)
  const placesView = async () => ({ ...(await paid.overview()), google: await gmaps.overview(), open: await datasources.overview(), fsq_os: await fsqos.status(),
    mapbox: { tiles: (await basemap.publicConfig()).provider === "mapbox", search: Boolean(key("MAPBOX_SECRET_TOKEN")) } });
  app.get("/api/v1/admin/places", async (c) => c.json(await placesView()));
  // Admin › Operations › Clean-up: stale resources across the app, the object store and whatever platforms are in use
  app.get("/api/v1/admin/cleanup", async (c) => c.json(await cleanup.status()));
  app.post("/api/v1/admin/cleanup/plan", async (c) => {
    const b = await c.req.json().catch(() => ({}));
    return c.json(await cleanup.plan(Array.isArray(b.only) ? b.only : undefined));
  });
  app.post("/api/v1/admin/cleanup/run", async (c) => {
    const b = await c.req.json().catch(() => ({}));
    if (b.confirm !== "CLEAN UP") return c.json({ detail: "Type CLEAN UP to confirm; this deletes what the dry run lists." }, 400);
    const r = await cleanup.run(`admin:${c.get("user").id}`, 40_000, Array.isArray(b.only) ? b.only : undefined);
    return c.json({ run: r, ...(await cleanup.status()) });
  });
  app.post("/api/v1/admin/cleanup/cancel", async (c) => c.json(await cleanup.cancel()));

  // feature switches: risky data uses, each off in seconds; purge only while off, with a typed confirmation
  app.get("/api/v1/admin/switches", async (c) => c.json({ switches: await switches.overview() }));
  app.post("/api/v1/admin/switches/:key", async (c) => {
    const b = await c.req.json().catch(() => ({}));
    if (typeof b.on !== "boolean") return c.json({ detail: "Send on: true or false." }, 400);
    const u = c.get("user");
    return c.json({ switches: await switches.set(c.req.param("key"), b.on, u?.name ?? u?.id ?? null, String(b.reason ?? "")) });
  });
  app.post("/api/v1/admin/switches/:key/purge", async (c) => {
    const b = await c.req.json().catch(() => ({}));
    if (b.confirm !== "PURGE") return c.json({ detail: "Type PURGE to confirm; this deletes what the switch stored, for every member." }, 400);
    const u = c.get("user");
    return c.json(await switches.purge(c.req.param("key"), u?.name ?? u?.id ?? null, String(b.reason ?? "")));
  });
  app.post("/api/v1/admin/places/settings", async (c) => {
    try { await paid.saveSettings(await c.req.json().catch(() => ({}))); } catch (e: any) { return c.json({ detail: e.message }, e.status ?? 400); }
    return c.json(await placesView());
  });
  // paid Google Places calls: their own switch (off by default) and monthly cap, beside Foursquare's in Paid APIs
  app.post("/api/v1/admin/places/google", async (c) => {
    try { await gmaps.savePaidSettings(await c.req.json().catch(() => ({}))); } catch (e: any) { return c.json({ detail: e.message }, e.status ?? 400); }
    return c.json(await placesView());
  });
  app.post("/api/v1/admin/places/open-refresh", async (c) => {
    const b = await c.req.json().catch(() => ({}));
    if (!["wikidata", "nominatim", "open"].includes(b.provider)) return c.json({ detail: "Unknown provider." }, 400);
    const done = await datasources.forceRefresh(b.provider, typeof b.source === "string" ? b.source : undefined);
    return c.json({ done, ...(await placesView()) });
  });
  app.post("/api/v1/admin/places/resync", async (c) => {
    const b = await c.req.json().catch(() => ({}));
    if (!["discovery", "sites", "details", "all"].includes(b.scope)) return c.json({ detail: "Unknown scope." }, 400);
    try { const done = await paid.resync(b.scope, b.confirm); return c.json({ done, ...(await placesView()) }); }
    catch (e: any) { return c.json({ detail: e.message }, e.status ?? 400); }
  });
  app.post("/api/v1/admin/costs", async (c) => { await costs.saveSettings(await c.req.json().catch(() => ({}))); costs.forgetMode(); return c.json(await costView()); });

  // Admin › Data: the freshness of everything the app depends on, and a refresh for each
  app.get("/api/v1/admin/data", async (c) => c.json(await freshness.overview()));
  app.post("/api/v1/admin/data/refresh", async (c) => {
    const b = await c.req.json().catch(() => ({}));
    if (typeof b.id !== "string") return c.json({ detail: "Say which item." }, 400);
    const r = await freshness.refresh(b.id, typeof b.source === "string" ? b.source : undefined, c.req.header("x-vercel-oidc-token"));
    return c.json({ ...r, ...(await freshness.overview()) }, r.ok ? 200 : 409);
  });
  app.get("/api/v1/admin/offline", async (c) => c.json(await offline.summary()));
  // the data jobs in Vercel Sandbox: switch, cap, this month's spend and each job's last run
  app.get("/api/v1/admin/jobs", async (c) => c.json(await (await import("../features/jobs.js")).status()));

  // settings (everything but keys) and the getting-started checklist
  app.get("/api/v1/admin/settings", async (c) => c.json({ ...(await config.overview()), indexing: await settings.indexing() }));
  app.post("/api/v1/admin/settings", async (c) => c.json({ ...(await config.save((await c.req.json().catch(() => ({}))).values ?? {})), indexing: await settings.indexing() }));
  app.get("/api/v1/admin/setup", async (c) => c.json(await setup.overview()));
  app.post("/api/v1/admin/setup/complete", async (c) => c.json(await setup.complete()));

  // storage: the two buckets (settings here, keys in the environment), each folder's storage class, the backup check and the move
  const fail = (c: any, e: any) => c.json({ detail: e.message }, e.status ?? 400);
  app.get("/api/v1/admin/storage/layout", async (c) => c.json(await layout.overview()));
  app.post("/api/v1/admin/storage/layout", async (c) => {
    try { return c.json(await layout.save(await c.req.json().catch(() => ({})))); } catch (e: any) { return fail(c, e); }
  });
  app.post("/api/v1/admin/storage/check", async (c) => {
    const which = (await c.req.json().catch(() => ({}))).bucket;
    if (which === "backup") await layout.checkBackup();
    else if (which === "primary") return c.json({ ...(await import("../features/storage.js").then((s) => s.probe("primary"))), ...(await layout.overview()) });
    else return c.json({ detail: "bucket: primary or backup" }, 400);
    return c.json(await layout.overview());
  });
  app.post("/api/v1/admin/storage/move", async (c) => {
    const a = (await c.req.json().catch(() => ({}))).action;
    try {
      if (a === "start") await layout.start();
      else if (a === "step") await layout.step(20_000);
      else return c.json({ detail: "action: start or step" }, 400);
    } catch (e: any) { return fail(c, e); }
    return c.json(await layout.overview());
  });

  // ops tokens for the `ia` command line (shown once at creation; only a hash is kept)
  app.get("/api/v1/admin/tokens", async (c) => c.json({ tokens: await opstokens.all() }));
  app.post("/api/v1/admin/tokens", async (c) => {
    const b = await c.req.json().catch(() => ({}));
    return c.json(await opstokens.create(c.get("user"), typeof b.name === "string" ? b.name : "ia CLI"), 201);
  });
  app.post("/api/v1/admin/tokens/:id/revoke", async (c) => c.json({ revoked: await opstokens.revoke(c.req.param("id")), tokens: await opstokens.all() }));

  // security: events, blocks, block / unblock an address or an account
  app.get("/api/v1/admin/security", async (c) => c.json({ ...(await security.overview()), rules: security.RULES.map(({ name, limit, window, by }) => ({ name, limit, window, by })),
    csp: csp.summary(process.env) }));
  app.post("/api/v1/admin/security/block", async (c) => {
    const b = await c.req.json().catch(() => ({}));
    const kind = b.kind === "user" ? "user" : b.kind === "ip" ? "ip" : null;
    const value = String(b.value ?? "").trim().slice(0, 64);
    if (!kind || !value) throw new HTTPException(400, { message: "kind (ip or user) and value are required" });
    if (kind === "ip" && !/^[0-9a-fA-F:.]{2,64}$/.test(value)) throw new HTTPException(400, { message: "That doesn't look like an IP address" });
    if (kind === "user" && value === c.get("user").id) throw new HTTPException(400, { message: "You can't block yourself" });
    const minutes = b.minutes == null || b.minutes === "" ? null : Math.max(1, Math.min(525600, Number(b.minutes) || 60));
    await security.block(kind, value, minutes, String(b.reason ?? "Blocked by the administrator").slice(0, 200), c.get("user").id);
    return c.json(await security.overview());
  });
  app.post("/api/v1/admin/security/unblock", async (c) => {
    const b = await c.req.json().catch(() => ({}));
    if (b.kind !== "ip" && b.kind !== "user") throw new HTTPException(400, { message: "kind is ip or user" });
    await security.unblock(b.kind, String(b.value ?? ""), c.get("user").id);
    return c.json(await security.overview());
  });
  // start a fresh run now (this week's budget still applies) and work on it for a while
  app.post("/api/v1/admin/research/run", async (c) => c.json({ ...(await research.tick(40_000, true)), ...(await research.status()) }));

  // Per-member tools only ever touch approved members: a pending or declined account has no data to work on, and
  // nothing may be created for it (so deleting or declining it leaves nothing behind).
  app.use("/api/v1/admin/users/:uid/*", async (c, next) => {
    if (c.req.path.endsWith("/status")) return next();   // approving is how an account becomes approved
    const u = await getUser(c.req.param("uid")!);
    if (!u) throw new HTTPException(404, { message: "No such account." });
    if (!isApproved(u)) throw new HTTPException(409, { message: "Not approved yet: nothing is synced or stored for this account." });
    await next();
  });
  app.get("/api/v1/admin/users/:uid/ops", async (c) => {
    const d = await ops.drill(c.req.param("uid"));
    if (!d) throw new HTTPException(404, { message: "No such account." });
    return c.json(d);
  });
  app.get("/api/v1/admin/users/:uid/progress", async (c) => c.json(await progress(c.req.param("uid"))));
  app.post("/api/v1/admin/users/:uid/sync", async (c) =>
    c.json(await startSync(c.req.param("uid"), Boolean((await c.req.json().catch(() => ({}))).full))));
  app.get("/api/v1/admin/users/:uid/lists", async (c) => c.json(await listCandidates(c.req.param("uid"))));
  app.post("/api/v1/admin/users/:uid/lists", async (c) => c.json(await dispatchLists(c.req.param("uid"), await c.req.json())));
  app.post("/api/v1/admin/users/:uid/lists/recreate", async (c) => c.json(await recreateLists(c.req.param("uid"))));
  return app;
}
