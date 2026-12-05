/**
 * The HTTP app (Hono). Access model:
 *  - anonymous: public home + community, shared journals, legal pages, sign-in
 *  - signed in but pending: their own account (status, export, delete); the administrator approves
 *  - approved: their own dashboard; every query runs as that member (withMember + row-level security)
 *  - administrator (first account): also /api/v1/admin/*
 * Routes live in routes/*: account & sync, lists, me (story, stickers), journeys, admin, system (cron, journals),
 * community (public) and data (the member's dashboards).
 */
import { sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { bodyLimit } from "hono/body-limit";
import { auth, isAdmin, isApproved, PROVIDER, statusOf, type Member } from "./auth.js";
import { db } from "./db/client.js";
import { user, verification } from "./db/schema.js";
import { and, eq } from "drizzle-orm";
import { fsq, LOGIN_PATH, SWARM_PATH } from "./env.js";
import { accountRoutes } from "./routes/account.js";
import { adminRoutes } from "./routes/admin.js";
import { communityRoutes } from "./routes/community.js";
import { dataRoutes } from "./routes/data.js";
import { withEmail } from "./routes/helpers.js";
import { journeyRoutes } from "./routes/journeys.js";
import { listRoutes } from "./routes/lists.js";
import { meRoutes } from "./routes/me.js";
import { swarmRoutes } from "./routes/swarm.js";
import { systemRoutes } from "./routes/system.js";
import { tripRoutes } from "./routes/trips.js";
import { gmapsRoutes } from "./routes/gmaps.js";
import { exportRoutes } from "./routes/exports.js";
import { gameRoutes } from "./routes/games.js";
import * as security from "./features/security.js";
import * as analytics from "./features/analytics.js";
import * as costs from "./features/costs.js";
import * as offline from "./features/offline.js";
import * as opstokens from "./features/opstokens.js";
import { waitUntil } from "@vercel/functions";
import { funRoutes } from "./routes/fun.js";
import { archiveRoutes } from "./routes/archive.js";
import { pointRoutes } from "./routes/points.js";
import { referenceRoutes } from "./routes/reference.js";
import { opendataRoutes } from "./routes/opendata.js";
import { discoverRoutes } from "./routes/discover.js";
import { circleRoutes } from "./routes/circles.js";
import { publishingRoutes } from "./routes/publishing.js";
import { newsletterRoutes } from "./routes/newsletter.js";
import { libraryRoutes } from "./routes/library.js";
import { kpiRoutes } from "./routes/kpis.js";
import { externalRoutes } from "./routes/external.js";
import { isEditor } from "./features/publishing.js";
import { planRoutes } from "./routes/plan.js";
import { plan2Routes } from "./routes/plan2.js";
import { safetyRoutes } from "./routes/safety.js";
import { fedRoutes } from "./routes/federation.js";
import { federation as fedMiddleware } from "@fedify/hono";
import { federation, fedOn, isFedPath as fedPaths } from "./features/federation.js";
import { assetRoutes } from "./routes/assets.js";
import { contentRoutes } from "./routes/content.js";
import { locationRoutes } from "./routes/location.js";
import { worldRoutes } from "./routes/world.js";
import { mapRoutes } from "./routes/map.js";
import type { Env } from "./routes/types.js";
import { describe, problem } from "./errors.js";
import * as config from "./config.js";
import * as switches from "./features/switches.js";

const PUBLIC_API = ["/api/v1/session", "/api/v1/security/csp", "/api/v1/public/", "/api/v1/community", "/api/v1/vercel/cron/", "/api/v1/vercel/reference", "/api/v1/vercel/jobs/", "/api/v1/system/places/", "/api/v1/system/jobs/", "/api/v1/search", "/api/v1/health", "/api/authentication/", "/api/v1/ingest/", "/api/v1/points/compact", "/api/external/", "/api/oauth/", "/.well-known/oauth-", SWARM_PATH + "/"];
const PROTECTED = ["/api/", "/checkins/export", "/top/export", "/best/export", "/atlas/export", "/trips/export", "/lists/export", "/collections/export", "/journeys/export", "/story/export", "/tripplaces/export", "/tastes/export", "/plans/export"];
const SELF_SERVICE = ["/api/v1/account", "/api/v1/devices", "/api/v1/privacy-zones", "/api/v1/imports", "/api/v1/photo-libraries", "/api/v1/saved-lists", "/api/v1/strava"];   // your own account (export, devices, zones, file imports), even while pending
const starts = (p: string, xs: string[]) => xs.some((x) => p.startsWith(x));

/** Blocks and rate limits for one request (administrators are never blocked, so a mistake can always be undone). */
async function guard(c: Context<Env>, path: string, u: Member | null) {
  const ip = security.ipOf((n) => c.req.header(n));
  c.set("ip", ip);
  if (u && isAdmin(u)) return null;
  if (offline.isDown()) return null;   // the rate counters live in Postgres; the edge firewall still limits volume
  const b = await security.blocked(ip, u?.id ?? null);
  const hit = b ? { retry: b.retry, why: "blocked" } : await security.check(c.req.method, path, ip, u?.id ?? null).then((h) => h && { retry: h.retry, why: h.rule });
  if (!hit) return null;
  const retry = String(hit.retry ?? 3600);
  if (c.req.method === "GET" && path.startsWith("/api/authentication/") && (c.req.header("accept") ?? "").includes("text/html"))
    return c.redirect(`${LOGIN_PATH}?error=rate_limited`, 303);
  c.header("Retry-After", retry);
  return c.json({ detail: hit.why === "blocked" ? "This address is blocked for a while after unusual activity. Try again later."
    : "Too many requests. Slow down and try again in a moment.", retry_after: Number(retry) }, 429);
}

/** Opening a valid sign-in link proves the address, so it's marked verified first: otherwise Better Auth treats the
 * account as unproven and unlinks its Foursquare connection (and its sync token) on this first email sign-in. */
async function provenByLink(token?: string) {
  if (!token || !/^[A-Za-z0-9]{16,64}$/.test(token)) return;
  const v = (await db().select().from(verification).where(eq(verification.identifier, `magic-link:${token}`)).limit(1))[0];
  if (!v || v.expiresAt < new Date()) return;
  try {
    const email = JSON.parse(v.value)?.email;
    if (email) await db().update(user).set({ emailVerified: true }).where(and(eq(user.email, email), eq(user.emailVerified, false)));
  } catch { /* not a magic-link record */ }
}

/** The HTTP API. `extra` adds routes before the not-found handler: the points function adds its DuckDB routes there. */
export function createApp(extra?: (app: Hono<Env>) => void) {
  const app = new Hono<Env>();

  // every response carries a reference that matches its log line (Vercel's own id when there is one)
  app.use("*", async (c, next) => {
    const id = (c.req.header("x-vercel-id")?.split("::").pop() ?? crypto.randomUUID()).slice(0, 36);
    c.set("requestId", id);
    await next();
    c.header("X-Request-Id", id);
  });
  // settings are cached per server and refreshed at most every 30 seconds (a database outage keeps the last copy)
  app.use("*", async (c, next) => { await config.load().catch(() => {}); await next(); });
  app.onError((err, c) => {
    const id = c.get("requestId");
    // the database (or the network to it) is down: trip the breaker; reads are answered from the offline cache
    if (!(err instanceof HTTPException) && offline.isDbError(err)) {
      offline.markDown();
      return problem(c, { title: "Database unavailable", status: 503, code: "database_down",
        detail: `The database isn't answering (${String((err as any)?.code ?? (err as any)?.cause?.code ?? "no connection")}).`,
        hint: "Showing saved data where we have it; changes are paused until it's back, usually within minutes." },
        { "Retry-After": "30", "X-IA-Database": "down", "X-Request-Id": id });
    }
    const u = c.get("maybeUser") as Member | undefined;
    const p = describe(err, Boolean(u && isAdmin(u)));
    if (p.status >= 500) console.error(`[${id}] ${c.req.method} ${c.req.path}: ${p.code}`, err);
    return problem(c, p, { "X-Request-Id": id, ...(p.status === 503 || p.status === 429 ? { "Retry-After": "30" } : {}) });
  });

  // ------------------------------------------------------------------------------------------- auth + access
  // the usage meter behind the budget guard (requests and an estimate of active CPU), and the current cost mode
  app.use("*", async (c, next) => {
    const t0 = performance.now();
    void costs.mode().catch(() => {});
    try { await next(); } finally {
      const ms = performance.now() - t0;
      if (!c.req.path.startsWith("/tiles/")) costs.count("requests");   // tiles are metered on their own (no burst guard: one map view is dozens)
      costs.count("cpu_ms", ms * 0.4);
      analytics.request(c.req.path, c.res?.status ?? 500, ms);   // 5xx and slow API routes, by route pattern
    }
  });
  // request bodies stay small (the largest legitimate one, a Foursquare push, is a few kB)
  // (images uploaded in Admin › Content are the exception, up to 2 MB)
  const small = bodyLimit({ maxSize: 512 * 1024, onError: (c) => c.json({ detail: "Request too large" }, 413) });
  const upload = bodyLimit({ maxSize: 2 * 1024 * 1024, onError: (c) => c.json({ detail: "That file is too large (2 MB at most)." }, 413) });
  app.use("/api/*", (c, next) => (/^\/api\/v1\/admin\/content\/[a-z0-9-]+\/upload$/.test(c.req.path) ? upload : small)(c, next));
  // cross-site writes are refused outright (the session cookie is SameSite=Lax too; this is defence in depth).
  // Foursquare's push webhook is the one cross-site POST we accept, and it's signed.
  app.use("/api/*", async (c, next) => {
    const origin = c.req.header("origin");
    if (origin && !["GET", "HEAD", "OPTIONS"].includes(c.req.method) && !c.req.path.startsWith(SWARM_PATH)) {
      let ok = false;
      try { ok = new URL(origin).host === new URL(c.req.url).host || new URL(origin).host === (c.req.header("x-forwarded-host") ?? c.req.header("host")); } catch { ok = false; }
      if (!ok) {
        await security.event("cross_site_write", security.ipOf((n) => c.req.header(n)), null, c.req.path, origin);
        return c.json({ detail: "Cross-site request refused" }, 403);
      }
    }
    await next();
  });
  // sign-in paths are limited by address before anything else runs (the session isn't needed for that)
  app.use("/api/authentication/*", async (c, next) => { const stop = await guard(c, c.req.path, null); if (stop) return stop; await next(); });

  // ActivityPub (WebFinger, actors, inboxes, notes): Fedify answers these itself, before sessions and the site guard
  app.use("*", async (c, next) => {
    if (!fedPaths(c.req.path)) return next();
    if (!fedOn()) return c.json({ detail: "Not found." }, 404);
    return fedMiddleware(federation(), () => undefined)(c, next);
  });

  // Foursquare OAuth callback + push webhook (both registered with the Foursquare app).
  app.route("/", swarmRoutes());

  // Start sign-in with a plain link (the SPA's "Sign in with Foursquare" button).
  app.get("/api/authentication/foursquare", async (c) => {
    if (!fsq.clientId() || !fsq.clientSecret()) return c.redirect(`${LOGIN_PATH}?error=not_configured`, 303);
    const res = await auth.api.signInSocial({ body: { provider: PROVIDER, callbackURL: "/api/authentication/done",
      errorCallbackURL: LOGIN_PATH }, headers: c.req.raw.headers, asResponse: true });
    const { url } = (await res.clone().json()) as { url: string };
    const out = new Response(null, { status: 303, headers: { Location: url } });
    for (const cookie of res.headers.getSetCookie()) out.headers.append("Set-Cookie", cookie);
    return out;
  });
  app.get("/api/authentication/done", async (c) => {
    const s = await auth.api.getSession({ headers: c.req.raw.headers });
    return c.redirect(s && isApproved(s.user as Member) ? "/" : "/?beta=pending", 303);
  });
  // Everything else under /api/authentication is Better Auth (registered after the two routes above).
  app.on(["GET", "POST"], "/api/authentication/*", async (c) => {
    if (c.req.path === "/api/authentication/magic-link/verify") await provenByLink(c.req.query("token"));
    const res = await auth.handler(c.req.raw);
    const loc = res.headers.get("location") ?? "";
    if ((res.status >= 300 && res.status < 400 && loc.includes(`${LOGIN_PATH}?error=`)) || res.status === 401)
      await security.failedSignIn(security.ipOf((n) => c.req.header(n)), c.req.path, loc.split("error=")[1]?.slice(0, 80) ?? String(res.status));
    return res;
  });

  app.use("*", async (c, next) => {
    const path = c.req.path;
    // anonymous requests (no Better Auth session cookie) skip the session lookup entirely
    const hasSession = (c.req.header("cookie") ?? "").includes("session_token=");
    let s: Awaited<ReturnType<typeof auth.api.getSession>> = null, saved: Member | null = null;
    if (hasSession && offline.isDown()) saved = offline.identity(c);
    else if (hasSession) {
      try { s = await auth.api.getSession({ headers: c.req.raw.headers }); }
      catch (e) { if (offline.isDbError(e)) { offline.markDown(); saved = offline.identity(c); } }
    }
    // the signed identity cookie follows the real session: refreshed while it's good, dropped once it's gone
    if (s?.user) offline.keep(c, s.user as Member);
    else if (!offline.isDown()) offline.forget(c);
    // the `ia` command line: an ops token (or `ia --direct`'s in-process secret) acts as its administrator, admin API only
    const ops = !hasSession && path.startsWith("/api/v1/admin/") ? await opstokens.member(c.req.header("authorization")) : null;
    const u = (s?.user as Member | undefined) ?? saved ?? ops;
    c.set("maybeUser", u);
    c.set("offline", Boolean(saved));
    if (!path.startsWith("/api/authentication/")) {
      const stop = await guard(c, path, u).catch((e) => { if (offline.isDbError(e)) { offline.markDown(); return null; } throw e; });
      if (stop) return stop;
    }
    if (starts(path, PROTECTED) && !starts(path, PUBLIC_API)) {
      if (!u) return c.json({ detail: "Sign in first." }, 401);
      if (!isApproved(u) && !starts(path, SELF_SERVICE))
        return c.json({ detail: "Your beta access is pending approval.", status: statusOf(u) }, 403);
      if (path.startsWith("/api/v1/admin/") && !isAdmin(u)) return c.json({ detail: "Administrator only." }, 403);
      c.set("user", u);
    }
    await next();
  });

  // offline mode: reads are saved to the durable cache as they're served, and answered from it while the database is down
  const NOT_CACHED = /^\/api\/v1\/(admin\/|vercel\/|health$|session$|public\/config$|ops\/)|\/secret$/;   // and never a signing secret
  app.use("/api/v1/*", async (c, next) => {
    const read = c.req.method === "GET" && !NOT_CACHED.test(c.req.path);
    const scope = c.get("maybeUser")?.id ?? "public";
    if (offline.isDown()) {
      if (!["GET", "HEAD", "OPTIONS"].includes(c.req.method) && !c.req.path.startsWith("/api/v1/vercel/"))
        return c.json({ detail: "Internet Adventurer is in offline mode (read-only) while the database recovers. Your change wasn't saved; try again in a few minutes." }, 503);
      if (read) { const hit = await offline.recall(scope, new URL(c.req.url)); if (hit) return offline.serve(hit); }
    }
    await next();
    if (!read) return;
    if (c.res.status === 503 && c.res.headers.get("X-IA-Database") === "down") {
      const hit = await offline.recall(scope, new URL(c.req.url));
      if (hit) c.res = offline.serve(hit);
      return;
    }
    const type = c.res.headers.get("content-type") ?? "";
    if (c.res.status === 200 && type.includes("json") && !c.res.headers.has("set-cookie") && !c.get("offline")) {
      const body = await c.res.clone().text();
      const job = offline.remember(scope, new URL(c.req.url), body, type).catch(() => {});
      try { waitUntil(job); } catch { /* not on Vercel: the promise just runs */ }
    }
  });

  // feature switches: with stored ratings off, no response carries them, whatever produced it (cached snapshots included)
  app.use("/api/v1/*", async (c, next) => {
    await next();
    if (switches.ratingsOn() || c.req.path.startsWith("/api/v1/admin/")) return;
    if (c.res.status !== 200 || !(c.res.headers.get("content-type") ?? "").includes("json")) return;
    const body = switches.scrub(await c.res.clone().json().catch(() => undefined));
    if (body === undefined) return;
    const headers = new Headers(c.res.headers); headers.delete("content-length"); headers.delete("etag");
    c.res = new Response(JSON.stringify(body), { status: 200, headers });
  });

  app.get("/api/v1/health", async (c) => {
    try { await db().execute(sql`select 1 ok`); return c.json({ ok: true, db: "postgres", offline: false }); }
    catch (e) { if (offline.isDbError(e)) offline.markDown(); return c.json({ ok: false, db: "down", ...offline.status(), offline: true }, 503); }
  });

  app.get("/api/v1/session", async (c) => {
    const u = c.get("maybeUser");
    // editors review journeys before they're published (the administrator always is one)
    const editor = u && !c.get("offline") && isApproved(u) ? await isEditor(u.id).catch(() => isAdmin(u)) : false;
    return c.json({ user: u ? (c.get("offline") ? u : { ...withEmail(u), is_editor: editor }) : null, offline: c.get("offline") ? offline.status() : null,
      configured: Boolean(fsq.clientId() && fsq.clientSecret()) });
  });

  app.route("/", accountRoutes());
  app.route("/", listRoutes());
  app.route("/", meRoutes());
  app.route("/", journeyRoutes());
  app.route("/", adminRoutes());
  app.route("/", systemRoutes());
  app.route("/", communityRoutes());
  app.route("/", gmapsRoutes());
  app.route("/", exportRoutes());
  app.route("/", gameRoutes());
  app.route("/", funRoutes());
  app.route("/", archiveRoutes());
  app.route("/", tripRoutes());
  app.route("/", dataRoutes());
  app.route("/", assetRoutes());
  app.route("/", pointRoutes());
  app.route("/", referenceRoutes());
  app.route("/", opendataRoutes());
  app.route("/", discoverRoutes());
  app.route("/", circleRoutes());
  app.route("/", publishingRoutes());
  app.route("/", newsletterRoutes());
  app.route("/", libraryRoutes());
  app.route("/", kpiRoutes());
  app.route("/", externalRoutes());
  app.route("/", planRoutes());
  app.route("/", plan2Routes());
  app.route("/", safetyRoutes());
  app.route("/", fedRoutes());
  app.route("/", contentRoutes());
  app.route("/", locationRoutes());
  app.route("/", worldRoutes());
  app.route("/", mapRoutes());
  extra?.(app);
  app.notFound((c) => problem(c, { title: "Not found", status: 404, code: "no_route", detail: `There is no ${c.req.method} ${c.req.path}.` }));
  return app;
}

