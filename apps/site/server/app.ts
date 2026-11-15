/**
 * The HTTP app (Hono). Access model:
 *  - anonymous: public home + community, shared journals, legal pages, sign-in
 *  - signed in but pending: their own account (status, export, delete); the administrator approves
 *  - approved: their own dashboard; every query runs as that member (withMember + row-level security)
 *  - administrator (first account): also /api/v1/admin/*
 */
import * as researchF from "./features/research.js";
import * as settings from "./features/settings.js";
import * as stickers from "./features/stickers.js";
import * as collections from "./features/collections.js";
import * as journeys from "./features/journeys.js";
import * as story from "./features/story.js";
import { and, asc, count, desc, eq, gt, sql, sum } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { APPROVED, auth, contactEmail, isAdmin, isApproved, PROVIDER, safeEqual, setProfileChangeHandler, statusOf, type Member } from "./auth.js";
import { db, withMember, type Tx } from "./db/client.js";
import { kvGet, kvSet, nowInt } from "./db/kv.js";
import { MEMBER_TABLES, user, userCountries, userStats } from "./db/schema.js";
import { env, fsq, LOGIN_PATH, SWARM_PATH } from "./env.js";
import { swarmRoutes } from "./routes/swarm.js";
import * as ops from "./features/ops.js";
import { communityCached } from "./features/cache.js";
import * as mailer from "./features/mailer.js";
import { cachedStatus, publishStats } from "./features/snapshots.js";
import * as trips from "./features/trips.js";
import { countries, countryName } from "./geo/taxonomy.js";
import { dataRoutes } from "./routes/data.js";
import { proxyPhoto, sharedTrip } from "./routes/shared.js";
import type { Env } from "./routes/types.js";
import { STAGE_LABELS } from "./sync/engine.js";
import * as publish from "./sync/publish.js";
import { enqueue, listsSynced } from "./sync/tasks.js";
import { wake } from "./sync/queue.js";
import { recordSyncError, reindexLists, restartSync, schedule, syncWrites } from "./sync/worker.js";

const PUBLIC_API = ["/api/v1/session", "/api/v1/public/", "/api/v1/community", "/api/v1/vercel/cron/", "/api/v1/health", "/api/authentication/", SWARM_PATH + "/"];
const PROTECTED = ["/api/", "/checkins/export", "/top/export", "/best/export", "/atlas/export", "/trips/export"];
const SELF_SERVICE = ["/api/v1/account"];   // your own account (export), even while pending
const EXPORT_TABLES = ["checkins", "venues", "categories", "lists", "list_items", "venue_areas", "managed_lists", "managed_items", "writes", "fsq_items"];
const BOARD_METRICS = ["countries", "continents", "regions", "provinces", "cities", "checkins", "places", "km", "streak", "years",
  "trips", "checkins_year", "new_places_month", "category_count", "us_parks", "state_parks", "world_parks", "unesco", "wonders", "stickers"] as const;
const STUCK_AFTER = 3600;
const epoch = (d: Date | null | undefined) => (d ? Math.floor(d.getTime() / 1000) : null);
const starts = (p: string, xs: string[]) => xs.some((x) => p.startsWith(x));

/** The account fields the SPA reads. */
const publicUser = (u: Member) => ({ id: u.id, handle: u.handle, name: u.name, photo: u.image, home_city: u.homeCity,
  fsq_id: u.fsqId ?? null, public: u.isPublic, allow_writes: u.allowWrites, is_owner: isAdmin(u), role: u.role, status: statusOf(u), status_reason: u.banReason,
  sync_state: u.syncState, sync_message: u.syncMessage, last_tick: u.lastTick, created_at: epoch(u.createdAt),
  last_seen: u.lastSeen, decided_at: u.decidedAt });

const getUser = async (uid: string) => (await db().select().from(user).where(eq(user.id, uid)).limit(1))[0] ?? null;

export function createApp() {
  const app = new Hono<Env>();

  app.onError((err, c) => {
    if (err instanceof HTTPException) return c.json({ detail: err.message }, err.status);
    console.error(err);
    return c.json({ detail: "Something went wrong on our side." }, 500);
  });

  // ------------------------------------------------------------------------------------------- auth + access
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
  app.on(["GET", "POST"], "/api/authentication/*", (c) => auth.handler(c.req.raw));

  app.use("*", async (c, next) => {
    const path = c.req.path;
    // anonymous requests (no Better Auth session cookie) skip the session lookup entirely
    const s = (c.req.header("cookie") ?? "").includes("session_token=")
      ? await auth.api.getSession({ headers: c.req.raw.headers }).catch(() => null) : null;
    const u = (s?.user as Member | undefined) ?? null;
    c.set("maybeUser", u);
    if (starts(path, PROTECTED) && !starts(path, PUBLIC_API)) {
      if (!u) return c.json({ detail: "Sign in with Foursquare first." }, 401);
      if (!isApproved(u) && !starts(path, SELF_SERVICE))
        return c.json({ detail: "Your beta access is pending approval.", status: statusOf(u) }, 403);
      if (path.startsWith("/api/v1/admin/") && !isAdmin(u)) return c.json({ detail: "Administrator only." }, 403);
      c.set("user", u);
    }
    await next();
  });

  app.get("/api/v1/health", async (c) => c.json({ ok: true, db: (await db().execute(sql`select 1 ok`)).rows.length ? "postgres" : "down" }));

  app.get("/api/v1/session", (c) => {
    const u = c.get("maybeUser");
    return c.json({ user: u ? { ...publicUser(u), email: contactEmail(u), email_verified: u.emailVerified } : null,
      configured: Boolean(fsq.clientId() && fsq.clientSecret()) });
  });

  // ---------------------------------------------------------------------------------------------- account
  // Profile edits, email change, sessions and account deletion are Better Auth endpoints (/api/authentication/*);
  // a profile change re-publishes community stats and parks or resumes queued writes.
  setProfileChangeHandler(async (uid, changed) => {
    const u = await getUser(uid);
    if (!u || !isApproved(u)) return;   // nothing is processed for an account until it's approved
    if (changed.allowWrites) await withMember(uid, (tx) => syncWrites(tx, u.allowWrites));
    if (changed.isPublic) await publishStats(uid).catch(() => {});
  });

  app.get("/api/v1/account/export", async (c) => {
    const u = c.get("user");
    const out = await withMember(u.id, async (tx) => {
      const tables = [];
      for (const t of EXPORT_TABLES) tables.push({ name: t, rows: ((await tx.execute(sql.raw(`select count(*) n from ${t}`))).rows[0] as any).n });
      return { tables, summary: ((await kvGet<any>(tx, "snap_overview")) ?? {}).data ?? null };
    });
    const pu = publicUser(u);
    return c.json({ format: "internet-adventurer-export/2", generated_at: nowInt(),
      account: { handle: pu.handle, name: pu.name, home_city: pu.home_city, public: pu.public, allow_writes: pu.allow_writes,
        status: pu.status, created_at: pu.created_at }, email: contactEmail(u), ...out });
  });

  app.get("/api/v1/account/export/:table", async (c) => {
    const table = c.req.param("table");
    if (!EXPORT_TABLES.includes(table) || !(MEMBER_TABLES as readonly string[]).includes(table)) throw new HTTPException(404, { message: "Unknown table." });
    const after = Number(c.req.query("after") ?? 0), limit = Math.max(1, Math.min(Number(c.req.query("limit") ?? 500), 1000));
    const rows = await withMember(c.get("user").id, async (tx) => (await tx.execute(
      sql`select * from ${sql.identifier(table)} where rid > ${after} order by rid limit ${limit}`)).rows as any[]);
    const out = rows.map(({ user_id, rid, ...r }) => ({ _rowid: rid, ...r }));
    return c.json({ table, rows: out, next: out.length === limit ? out.at(-1)!._rowid : null });
  });

  // ------------------------------------------------------------------------------------------------- sync
  app.post("/api/v1/sync/restart", async (c) => {
    const uid = c.get("user").id, body = await c.req.json().catch(() => ({}));
    try { return c.json(await restartSync(uid, Boolean(body.full))); }
    catch (e) { throw new HTTPException(500, { message: `Couldn't start the sync: ${await recordSyncError(uid, "start", e)}` }); }
  });
  app.get("/api/v1/sync/progress", async (c) => c.json(await progress(c.get("user").id)));
  app.get("/api/v1/sync/health", async (c) => c.json(await ops.health(c.get("user"))));

  // ------------------------------------------------------------------------ best-of lists on your account
  app.get("/api/v1/lists/publish", async (c) => c.json(await listCandidates(c.get("user").id)));
  app.post("/api/v1/lists/publish", async (c) => c.json(await dispatchLists(c.get("user").id, await c.req.json())));
  // ------------------------------------------------------------------------------------------ your stickers
  app.get("/api/v1/stickers", async (c) => c.json(await withMember(c.get("user").id, (tx) => stickers.mine(tx))));
  // ------------------------------------------------------------------------------------------ your story
  app.get("/api/v1/story", async (c) => {
    const uid = c.get("user").id, u = await getUser(uid);
    return c.json(await withMember(uid, async (tx) => {
      const s = await story.cached(tx);
      const sel = await kvGet<publish.Selection>(tx, "publish_selection");
      const published = new Map((await tx.execute(sql`select m.key, m.list_id, m.item_count, l.url from managed_lists m
        left join lists l on l.id = m.list_id where m.key like 'story:%'`)).rows.map((r: any) => [r.key, r]));
      const lists = Object.entries(story.STORY_LISTS).map(([k, meta]) => {
        const p: any = published.get(`story:${k}`) ?? {};
        return { key: k, ...meta, places: s.lists[k as story.StoryListKey],
          selected: Array.isArray(sel) && sel.includes(`story:${k}`), list_id: p.list_id ?? null, url: p.url ?? null, published: p.item_count ?? 0 };
      });
      return { ...s, lists, writes: Boolean(u?.allowWrites) };
    }));
  });
  app.get("/api/v1/story/community", async (c) => {
    const uid = c.get("user").id;
    const s = await withMember(uid, (tx) => story.cached(tx));
    return c.json(await communityCached(`story:${uid}`, () => story.community(uid, s), 900));
  });
  app.get("/api/v1/story/compare/:handle", async (c) => {
    const uid = c.get("user").id, handle = c.req.param("handle");
    const [o] = await db().select({ id: user.id, handle: user.handle, name: user.name, image: user.image, isPublic: user.isPublic,
      role: user.role, banned: user.banned }).from(user).where(eq(user.handle, handle)).limit(1);
    if (!o || !isApproved(o as any) || (!o.isPublic && o.id !== uid)) throw new HTTPException(404, { message: "No public explorer by that name" });
    return c.json(await communityCached(`compare:${uid}:${o.id}`, () => story.compare(uid, { id: o.id, handle: o.handle!, name: o.name, image: o.image }), 900));
  });
  // a saved trip plan as a Foursquare list: every must-see on the route, then places to eat and stay
  app.post("/api/v1/journeys/plans/:id/publish", async (c) => {
    const uid = c.get("user").id, id = c.req.param("id");
    const u = await getUser(uid);
    if (!u?.allowWrites) throw new HTTPException(403, { message: "Turn on 'Save & publish on my Foursquare account' first." });
    await withMember(uid, async (tx) => {
      const p = ((await kvGet<Record<string, any>>(tx, "trip_plans")) ?? {})[id];
      if (!p) throw new HTTPException(404, { message: "No saved plan with that id" });
      const stops = p.plan.legs.flatMap((l: any) => l.stops);
      const plans = (await kvGet<Record<string, any>>(tx, "journey_plans")) ?? {};
      plans[`trip-${id}`] = { title: `Trip plan: ${p.plan.title}`.slice(0, 80),
        description: `${p.plan.days} days · ${p.plan.legs.map((l: any) => l.where).join(" → ")}.`.slice(0, 300),
        sites: stops.map((s: any) => s.collections[0]), venues: p.plan.legs.flatMap((l: any) => [...l.eat, ...l.stay]).map((x: any) => x.id) };
      await kvSet(tx, "journey_plans", plans);
      const known = new Set((await tx.execute(sql`select collection || '|' || site_id k from site_venues`)).rows.map((x: any) => x.k));
      for (const s of stops) { const c0 = s.collections[0];
        if (!known.has(`${c0.collection}|${c0.id}`)) await enqueue(tx, "site_resolve", `${c0.collection}|${c0.id}`,
          { collection: c0.collection, id: c0.id, name: s.name, lat: s.lat, lng: s.lng, r: 2 }); }
    });
    const cur = await withMember(uid, (tx) => kvGet<publish.Selection>(tx, "publish_selection"));
    const key = `journey:trip-${id}`;
    const scopes = cur === "all" ? ["all", key] : [...new Set([...(cur ?? []), key])];
    return c.json(await dispatchLists(uid, { scopes }));
  });
  app.post("/api/v1/journeys/:id/publish", async (c) => {
    const u = await getUser(c.get("user").id);
    if (!u?.allowWrites) throw new HTTPException(403, { message: "Turn on 'Save & publish on my Foursquare account' first." });
    return c.json(await publishJourney(c.get("user").id, c.req.param("id")));
  });
  app.delete("/api/v1/journeys/:id/publish", async (c) => {
    const uid = c.get("user").id, key = `journey:${c.req.param("id")}`;
    await withMember(uid, async (tx) => {
      const cur = await kvGet<publish.Selection>(tx, "publish_selection");
      if (Array.isArray(cur)) await kvSet(tx, "publish_selection", cur.filter((k) => k !== key));
    });
    return c.json({ ok: true, note: "The list stays on Foursquare; it just won't be updated any more." });
  });
  app.post("/api/v1/story/lists/:key/publish", async (c) => c.json(await publishStoryList(c.get("user").id, c.req.param("key"))));
  app.delete("/api/v1/story/lists/:key/publish", async (c) => {
    const uid = c.get("user").id, key = `story:${c.req.param("key")}`;
    await withMember(uid, async (tx) => {
      const cur = await kvGet<publish.Selection>(tx, "publish_selection");
      if (Array.isArray(cur)) await kvSet(tx, "publish_selection", cur.filter((k) => k !== key));
    });
    return c.json({ ok: true, note: "The list stays on Foursquare; it just won't be updated any more." });
  });
  app.post("/api/v1/lists/recreate", async (c) => c.json(await recreateLists(c.get("user").id)));
  // re-read every followed/created/saved/liked list from Foursquare and re-score favorites once they land
  app.post("/api/v1/lists/reindex", async (c) => c.json(await reindexLists(c.get("user").id)));

  // --------------------------------------------------------------------------------------- admin (owner)
  app.get("/api/v1/admin/users", async (c) => {
    const us = await db().select().from(user).orderBy(asc(sql`coalesce(${user.lastTick}, 0)`));
    return c.json({ mail: { configured: mailer.configured(), from: mailer.sender() },
      users: us.map((u) => ({ ...publicUser(u), email: contactEmail(u), email_verified: u.emailVerified })) });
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
  app.get("/api/v1/admin/settings", async (c) => c.json({ indexing: await settings.indexing() }));
  app.put("/api/v1/admin/settings/indexing", async (c) => {
    const b = await c.req.json<{ site?: boolean; people?: boolean }>();
    const cur = await settings.indexing();
    const next = { site: typeof b.site === "boolean" ? b.site : cur.site, people: typeof b.people === "boolean" ? b.people : cur.people };
    await settings.stateSet("indexing", next);
    return c.json({ indexing: next });
  });
  app.get("/api/v1/admin/research", async (c) => c.json(await researchF.status()));
  // start a fresh run now (this week's budget still applies) and work on it for a while
  app.post("/api/v1/admin/research/run", async (c) => {
    const r = await researchF.tick(40_000, true);
    return c.json({ ...r, ...(await researchF.status()) });
  });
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
  app.get("/api/v1/admin/users/:uid/progress", async (c) => {
    return c.json(await progress(c.req.param("uid")));
  });
  app.post("/api/v1/admin/users/:uid/sync", async (c) => {
    const u = await getUser(c.req.param("uid")), body = await c.req.json().catch(() => ({}));
    try { return c.json(await restartSync(u!.id, Boolean(body.full))); }
    catch (e) { throw new HTTPException(500, { message: `Couldn't start the sync: ${await recordSyncError(u!.id, "start", e)}` }); }
  });
  app.get("/api/v1/admin/users/:uid/lists", async (c) => c.json(await listCandidates(c.req.param("uid"))));
  app.post("/api/v1/admin/users/:uid/lists", async (c) => c.json(await dispatchLists(c.req.param("uid"), await c.req.json())));
  app.post("/api/v1/admin/users/:uid/lists/recreate", async (c) => c.json(await recreateLists(c.req.param("uid"))));

  // ------------------------------------------------------------------------- shared trip journals (unlisted)
  const shared = async (token: string) => {
    const hit = await sharedTrip(token);
    const gone = () => new HTTPException(404, { message: "This journal isn't shared (any more)." });
    if (!hit) throw gone();
    return withMember(hit.uid, async (tx) => {
      const t = (await trips.cached(tx)).trips.find((x) => x.id === hit.tripId);
      if (!t) throw gone();
      return { uid: hit.uid, tx, t };
    });
  };
  app.get("/api/v1/public/journals/:token", async (c) => {
    const hit = await sharedTrip(c.req.param("token"));
    if (!hit) throw new HTTPException(404, { message: "This journal isn't shared (any more)." });
    const u = await getUser(hit.uid);
    const journal = await withMember(hit.uid, async (tx) => {
      const t = (await trips.cached(tx)).trips.find((x) => x.id === hit.tripId);
      if (!t) throw new HTTPException(404, { message: "This journal isn't shared (any more)." });
      return trips.journal(tx, t, true);
    });
    return c.json({ author: { name: (u?.name ?? "").split(" ")[0], photo: u?.image ?? null, handle: u?.isPublic ? u.handle : null }, journal });
  });
  app.get("/api/v1/public/journals/:token/photos/:photo", async (c) => {
    const hit = await sharedTrip(c.req.param("token"));
    if (!hit) throw new HTTPException(404);
    const p = await withMember(hit.uid, async (tx) => {
      const t = (await trips.cached(tx)).trips.find((x) => x.id === hit.tripId);
      if (!t) return null;
      const ids = new Set((await trips.checkinsOf(tx, t)).map((k) => k.id));
      return (await trips.photoIndex(tx)).find((x) => x.id === c.req.param("photo") && ids.has(x.checkin_id)) ?? null;
    });
    if (!p) throw new HTTPException(404);
    return proxyPhoto(c.req.query("thumb") ? p.thumb : p.src);
  });
  void shared;

  // ------------------------------------------------------------------------------------- scheduler (cron)
  app.get("/api/v1/vercel/cron/schedule", async (c) => {
    const secret = env("CRON_SECRET");
    if (!secret || !safeEqual(c.req.header("authorization") ?? "", `Bearer ${secret}`)) throw new HTTPException(401, { message: "bad cron secret" });
    const woke = await schedule();
    // weekly Firecrawl research (one job per tick, within budget); never fails the scheduler
    const research = await researchF.tick(35_000).catch((e) => ({ ran: [], error: String(e?.message ?? e).slice(0, 200) }));
    return c.json({ ...woke, research });
  });

  // ------------------------------------------------------------------------- search engines (robots, indexing)
  app.get("/robots.txt", async (c) => {
    c.header("Cache-Control", "public, s-maxage=300, stale-while-revalidate=3600");
    return c.text(settings.robotsTxt(await settings.indexing()));
  });
  app.get("/api/v1/public/indexing", async (c) => { cdn(c, 300); return c.json(await settings.indexing()); });

  // -------------------------------------------------------------------------------- public home + community
  const PUBLIC_MEMBER = and(eq(user.isPublic, true), APPROVED);
  const cdn = (c: Context, seconds = 60) => c.header("Cache-Control", `public, s-maxage=${seconds}, stale-while-revalidate=600`);

  app.get("/api/v1/community", async (c) => {
    cdn(c);
    return c.json(await communityCached("summary", async () => {
      const leaders = await db().select({ handle: user.handle, name: user.name, photo: user.image, home_city: user.homeCity,
        countries: userStats.countries, cities: userStats.cities, checkins: userStats.checkins, travel_score: userStats.travelScore,
        culture_score: userStats.cultureScore, interest_score: userStats.interestScore })
        .from(user).innerJoin(userStats, eq(userStats.userId, user.id)).where(PUBLIC_MEMBER)
        .orderBy(desc(sql`coalesce(${userStats.countries}, 0)`), desc(sql`coalesce(${userStats.checkins}, 0)`)).limit(8);
      const [tot] = await db().select({ members: count(), checkins: sql<number>`coalesce(sum(${userStats.checkins}), 0)` })
        .from(user).innerJoin(userStats, eq(userStats.userId, user.id)).where(PUBLIC_MEMBER);
      const [cc] = await db().select({ n: sql<number>`count(distinct ${userCountries.cc})` }).from(userCountries)
        .innerJoin(user, eq(user.id, userCountries.userId)).where(PUBLIC_MEMBER);
      return { beta: true, totals: { members: tot.members, checkins: Number(tot.checkins), countries: Number(cc.n) }, leaders };
    }));
  });

  app.get("/api/v1/public/home", async (c) => {
    cdn(c);
    const [r] = await db().select({ handle: user.handle, name: user.name, photo: user.image, home_city: user.homeCity, headline: userStats.headline })
      .from(user).innerJoin(userStats, eq(userStats.userId, user.id)).where(and(eq(user.role, "admin"), eq(user.isPublic, true))).limit(1);
    if (!r?.headline) return c.json({ featured: null });
    const data = JSON.parse(r.headline);
    return c.json({ featured: { handle: r.handle, name: r.name, photo: r.photo, home_city: r.home_city }, headline: data.headline, globe: data.globe });
  });

  const statCols = { countries: userStats.countries, continents: userStats.continents, regions: userStats.regions, cities: userStats.cities,
    checkins: userStats.checkins, places: userStats.places, km: userStats.km, years: userStats.years, updated_at: userStats.updatedAt,
    provinces: userStats.provinces, streak: userStats.streak, trips: userStats.trips, checkins_year: userStats.checkinsYear,
    new_places_month: userStats.newPlacesMonth, category_count: userStats.categoryCount, us_parks: userStats.usParks,
    state_parks: userStats.stateParks, world_parks: userStats.worldParks, unesco: userStats.unesco, wonders: userStats.wonders,
    stickers: userStats.stickers };

  // Countries explored on one continent (AF, AN, AS, EU, NA, OC, SA): ranked from the per-country table.
  app.get("/api/v1/community/leaderboard/continent/:code", async (c) => {
    const code = c.req.param("code").toUpperCase();
    if (!/^(AF|AN|AS|EU|NA|OC|SA)$/.test(code)) throw new HTTPException(400, { message: "continent must be one of AF, AN, AS, EU, NA, OC, SA" });
    cdn(c);
    const meta = countries();
    const ccs = Object.entries(meta).filter(([, m]: any) => m.continentcode === code).map(([cc]) => cc);
    const rows = await communityCached(`board:continent:${code}`, async () => !ccs.length ? [] : (await db().select({ handle: user.handle,
      name: user.name, photo: user.image, home_city: user.homeCity, countries: count(), checkins: sum(userCountries.checkins).mapWith(Number) })
      .from(userCountries).innerJoin(user, eq(user.id, userCountries.userId))
      .where(and(PUBLIC_MEMBER, sql`${userCountries.cc} = any(${sql.param(ccs)})`)).groupBy(user.id)
      .orderBy(desc(count()), desc(sum(userCountries.checkins)), asc(user.handle)).limit(100)).map((r, i) => ({ ...r, rank: i + 1 })));
    return c.json({ continent: code, total: ccs.length, rows });
  });

  // Community best places: every approved member's favorites, aggregated (never who saved what), scoped like Best.
  app.get("/api/v1/community/places", async (c) => {
    const q = c.req.query(), cc = (q.cc ?? "").toUpperCase(), state = q.state ?? "", limit = Math.max(1, Math.min(Number(q.limit ?? 100), 500));
    if (cc && !/^[A-Z]{2}$/.test(cc)) throw new HTTPException(400, { message: "cc must be a 2-letter country code" });
    cdn(c);
    const out = await communityCached(`places:${cc}:${state}:${limit}`, async () => {
      const where = sql`u.role in ('admin', 'member') and coalesce(u.banned, false) = false
        ${cc ? sql`and cv.cc = ${cc}` : sql``} ${state ? sql`and cv.state = ${state}` : sql``}`;
      const rows = (await db().execute(sql`select cv.venue_id id, max(cv.name) name, max(cv.city) city, max(cv.state) state,
          max(cv.cc) cc, max(cv.category) category, avg(cv.lat) lat, avg(cv.lng) lng, count(*)::int members,
          sum(cv.saved)::int saves, sum(cv.liked)::int likes, sum(cv.visited)::int visitors, sum(cv.endorsements)::int endorsements,
          round((sum(cv.score) + 3 * (count(*) - 1))::numeric, 1)::float8 score
        from community_votes cv join "user" u on u.id = cv.user_id where ${where}
        group by cv.venue_id order by score desc, members desc limit ${limit}`)).rows as any[];
      const scopes = (await db().execute(sql`select ${cc ? sql`cv.state` : sql`cv.cc`} key, count(distinct cv.venue_id)::int places,
          count(distinct cv.user_id)::int members from community_votes cv join "user" u on u.id = cv.user_id
        where ${where} and ${cc ? sql`cv.state` : sql`cv.cc`} is not null group by 1 order by places desc limit 300`)).rows as any[];
      return { rows: rows.map((r, i) => ({ ...r, rank: i + 1, country: countryName(r.cc) })),
        scopes: scopes.map((r) => ({ ...r, name: cc ? r.key : countryName(r.key) })) };
    });
    return c.json({ cc, state, ...out });
  });

  // Stickers: the rarest (fewest explorers have them) and the most collected, with public holders of the rarest
  app.get("/api/v1/community/stickers", async (c) => {
    cdn(c);
    return c.json(await communityCached("stickers", () => stickers.community()));
  });

  app.get("/api/v1/community/leaderboard", async (c) => {
    const by = c.req.query("by") ?? "countries", limit = Math.max(1, Math.min(Number(c.req.query("limit") ?? 50), 200));
    if (!(BOARD_METRICS as readonly string[]).includes(by)) throw new HTTPException(400, { message: `by must be one of ${BOARD_METRICS.join(", ")}` });
    cdn(c);
    const rows = await communityCached(`board:${by}:${limit}`, async () => (await db().select({ handle: user.handle, name: user.name,
      photo: user.image, home_city: user.homeCity, ...statCols }).from(user).innerJoin(userStats, eq(userStats.userId, user.id)).where(PUBLIC_MEMBER)
      .orderBy(desc(sql`coalesce(${(statCols as any)[by]}, 0)`), desc(sql`coalesce(${userStats.checkins}, 0)`), asc(user.handle)).limit(limit))
      .map((r, i) => ({ ...r, rank: i + 1 })));
    return c.json({ by, metrics: BOARD_METRICS, rows });
  });

  app.get("/api/v1/community/globe", async (c) => {
    cdn(c);
    const meta = countries();
    const rows = await communityCached("globe", () => db().select({ cc: userCountries.cc, explorers: count(),
      checkins: sum(userCountries.checkins).mapWith(Number), places: sum(userCountries.places).mapWith(Number) })
      .from(userCountries).innerJoin(user, eq(user.id, userCountries.userId)).where(PUBLIC_MEMBER).groupBy(userCountries.cc)
      .orderBy(desc(count()), desc(sum(userCountries.checkins))));
    return c.json({ countries: rows.map((r) => { const m = meta[r.cc] ?? {} as any; return { cc: r.cc, name: m.name ?? r.cc, continent: m.continentcode ?? null,
      iso_n3: m.isonumeric ? String(m.isonumeric).padStart(3, "0") : null, explorers: r.explorers, checkins: r.checkins ?? 0, places: r.places ?? 0,
      best_total: 0, best_seen: 0, saved_left: 0, first: null }; }) });
  });

  app.get("/api/v1/community/explorers/:handle", async (c) => {
    const [r] = await db().select({ handle: user.handle, name: user.name, photo: user.image, home_city: user.homeCity, created: user.createdAt,
      ...statCols, headline: userStats.headline }).from(user).innerJoin(userStats, eq(userStats.userId, user.id))
      .where(and(eq(user.handle, c.req.param("handle")), PUBLIC_MEMBER)).limit(1);
    if (!r) throw new HTTPException(404, { message: "No public explorer with that name." });
    const ranks: Record<string, number> = {};
    for (const m of ["countries", "cities", "checkins"] as const) {
      const [x] = await db().select({ n: count() }).from(user).innerJoin(userStats, eq(userStats.userId, user.id))
        .where(and(PUBLIC_MEMBER, gt(sql`coalesce(${statCols[m]}, 0)`, (r as any)[m] ?? 0)));
      ranks[m] = 1 + x.n;
    }
    const data = JSON.parse(r.headline ?? "{}");
    const { headline: _h, created, ...profile } = r;
    cdn(c);
    const [{ id: pid }] = await db().select({ id: user.id }).from(user).where(eq(user.handle, c.req.param("handle"))).limit(1);
    const stickerSet = await communityCached(`stickers:profile:${pid}`, () => stickers.profile(pid));
    return c.json({ explorer: { ...profile, created_at: epoch(created) }, ranks, headline: data.headline ?? null, globe: data.globe ?? [],
      trips: data.trips ?? null, stickers: stickerSet });
  });

  app.route("/", dataRoutes());
  app.notFound((c) => c.json({ detail: "Not Found" }, 404));
  return app;
}

// ---------------------------------------------------------------------------------------------- helpers ---
async function listsReady(tx: Tx) { return Boolean(await kvGet(tx, "run_complete")) || listsSynced(tx); }

async function listCandidates(uid: string) {
  return withMember(uid, async (tx) => {
    const ready = await listsReady(tx), sel = await kvGet<publish.Selection>(tx, "publish_selection");
    return { ready, selection: sel, lists: ready ? await publish.candidates(tx, sel) : [] };
  });
}

/** Dispatch: remember which best-of lists to publish and plan them now; the sync does the writing. */
async function dispatchLists(uid: string, body: any) {
  const scopes = body?.scopes;
  if (scopes !== "all" && !Array.isArray(scopes)) throw new HTTPException(400, { message: 'scopes must be "all" or a list such as ["world", "top", "country:JP"]' });
  const u = await getUser(uid);
  if (!u?.allowWrites) throw new HTTPException(403, { message: "Turn on 'Save & publish on my Foursquare account' first." });
  const out = await withMember(uid, async (tx) => {
    await syncWrites(tx, true);
    if (!(await listsReady(tx))) throw new HTTPException(409, { message: "Your first sync hasn't finished reading your lists yet. Try again once it has." });
    // story lists are picked one by one on Your story: keep them when the best-of selection changes
    const prev = await kvGet<publish.Selection>(tx, "publish_selection");
    const keep = Array.isArray(prev) ? prev.filter((k) => k.startsWith("story:") || k.startsWith("journey:")) : [];
    const picked = scopes === "all" ? ["all"] : scopes.map(String);
    const merged = [...new Set([...picked, ...keep])].sort();
    const sel: publish.Selection = merged.length === 1 && merged[0] === "all" ? "all" : merged;
    const selection = sel === "all" || sel.length ? sel : null;
    await kvSet(tx, "publish_selection", selection);
    if (selection) await publish.plan(tx, selection);
    await kvSet(tx, "last_plan_at", Date.now() / 1000);
    const [{ n }] = (await tx.execute(sql`select count(*) n from tasks where kind in ('ml_ensure','ml_add','ml_remove') and status = 'pending'`)).rows as any[];
    return { selection, queued: n as number };
  });
  await db().update(user).set({ syncState: "running", syncMessage: `${out.queued.toLocaleString("en-US")} list updates queued` }).where(eq(user.id, uid));
  await wake(uid);
  return out;
}

/** Save a recommended journey as a Foursquare list: remember the plan, match its must-sees to Foursquare venues
 * (Places search, shared budget), and publish it like the other opt-in lists. */
async function publishJourney(uid: string, id: string) {
  const plan = await withMember(uid, async (tx) => {
    const regions = await journeys.recommend(tx, uid, await collections.visits(tx));
    const r = regions.find((x) => x.id === id);
    if (!r) throw new HTTPException(404, { message: "That journey isn't in your recommendations any more" });
    const plans = (await kvGet<Record<string, any>>(tx, "journey_plans")) ?? {};
    plans[id] = { title: `Next journey: ${r.where}`.slice(0, 80),
      description: `${r.days} days · ${r.stops.map((s: any) => s.name).slice(0, 8).join(" → ")}${r.stops.length > 8 ? " …" : ""}.`,
      sites: r.stops.map((s: any) => s.collections[0]), venues: [...r.eat, ...r.stay].map((x: any) => x.id) };
    await kvSet(tx, "journey_plans", plans);
    const known = new Set((await tx.execute(sql`select collection || '|' || site_id k from site_venues`)).rows.map((x: any) => x.k));
    for (const s of r.stops) { const c0 = s.collections[0];
      if (!known.has(`${c0.collection}|${c0.id}`)) await enqueue(tx, "site_resolve", `${c0.collection}|${c0.id}`,
        { collection: c0.collection, id: c0.id, name: s.name, lat: s.lat, lng: s.lng, r: 2 }); }
    return plans[id];
  });
  const cur = await withMember(uid, (tx) => kvGet<publish.Selection>(tx, "publish_selection"));
  const scopes = cur === "all" ? ["all", `journey:${id}`] : [...new Set([...(cur ?? []), `journey:${id}`])];
  return { ...(await dispatchLists(uid, { scopes })), plan };
}

/** One-click publish of a proposed story list: add it to the member's selection (keeping everything else) and plan. */
async function publishStoryList(uid: string, key: string) {
  if (!(key in story.STORY_LISTS)) throw new HTTPException(404, { message: "No such list" });
  const cur = await withMember(uid, (tx) => kvGet<publish.Selection>(tx, "publish_selection"));
  const scopes = cur === "all" ? ["all", `story:${key}`] : [...new Set([...(cur ?? []), `story:${key}`])];
  return dispatchLists(uid, { scopes });
}

/** Delete the app's best-of lists on the member's account and rebuild their selection from scratch. */
async function recreateLists(uid: string) {
  const u = await getUser(uid);
  if (!u?.allowWrites) throw new HTTPException(403, { message: "Turn on 'Save & publish on my Foursquare account' first." });
  const out = await withMember(uid, async (tx) => {
    await syncWrites(tx, true);
    return { deleting: await publish.recreate(tx), selection: await kvGet(tx, "publish_selection") };
  });
  await db().update(user).set({ syncState: "running", syncMessage: `Deleting ${out.deleting} lists, then rebuilding` }).where(eq(user.id, uid));
  await wake(uid);
  return out;
}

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
async function progress(uid: string) {
  const u = (await getUser(uid))!;
  return withMember(uid, async (tx) => {
    const snap = await cachedStatus(tx), sync = snap.sync ?? {};
    return { state: u.syncState, message: u.syncMessage, last_tick: u.lastTick, pause: sync.pause ?? null, rate: sync.groups ?? null,
      error: await kvGet(tx, "sync_error"), failed: failedTasks(snap), stuck: stuck(u, snap), calls_last_hour: sync.calls_last_hour ?? null,
      run: await kvGet(tx, "run_id", 0), full: Boolean(await kvGet(tx, "run_full")), started_at: await kvGet(tx, "run_started_at"),
      finished_at: await kvGet(tx, "run_finished_at"), complete: (await kvGet(tx, "run_complete")) === (await kvGet(tx, "run_id")),
      totals: snap.totals ?? {}, sync: snap.sync, at: snap.at ?? null, writes: u.allowWrites, selection: await kvGet(tx, "publish_selection") };
  });
}
