/** Public: the home page's featured explorer, community boards and aggregates, public profiles, search-engine rules. */
import { and, asc, count, desc, eq, sql, sum } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { db } from "../db/client.js";
import { user, userCountries, userStats } from "../db/schema.js";
import { communityCached } from "../features/cache.js";
import * as settings from "../features/settings.js";
import * as gmaps from "../features/gmaps.js";
import * as costs from "../features/costs.js";
import * as basemap from "../features/basemap.js";
import * as search from "../features/search.js";
import * as content from "../features/content.js";
import * as analytics from "../features/analytics.js";
import * as contact from "../features/contact.js";
import * as security from "../features/security.js";
import { isApproved } from "../auth.js";
import { env, siteUrl } from "../env.js";
import { setting } from "../config.js";
import * as stickers from "../features/stickers.js";
import { flags, STICKERS_RETIRED } from "../features/switches.js";
import * as progress from "../features/progress.js";
import { countries, countryName } from "../geo/taxonomy.js";
import { BOARD_METRICS, cdn, epoch, PUBLIC_MEMBER, statCols } from "./helpers.js";
import type { Env } from "./types.js";

const APPROVED_SQL = sql`u.role in ('admin', 'member') and coalesce(u.banned, false) = false`;

export function communityRoutes() {
  const app = new Hono<Env>();

  // search engines: robots.txt, the sitemap and the per-page rule the app applies (all off until the administrator allows
  // them). Cached at the CDN for a few minutes at most, so a switch in Admin takes effect quickly.
  app.get("/robots.txt", async (c) => {
    cdn(c, 300, false);
    return c.text(settings.robotsTxt(await settings.effectiveIndexing(), siteUrl(), await content.text("robots")));
  });
  app.get("/sitemap.xml", async (c) => {
    cdn(c, 3600, false);
    const ix = await settings.effectiveIndexing();
    const explorers = ix.site && ix.people ? await communityCached("sitemap:explorers", async () => (await db().select({ handle: user.handle, updated: userStats.updatedAt })
      .from(user).innerJoin(userStats, eq(userStats.userId, user.id)).where(PUBLIC_MEMBER).orderBy(asc(user.handle)).limit(45_000))
      .filter((r): r is { handle: string; updated: number | null } => Boolean(r.handle)), 3600) : [];
    const placePages = ix.site ? await communityCached("sitemap:places", async () => (await db().execute(sql`select slug, updated_at updated from places
      where kind in ('country', 'region', 'city', 'neighbourhood', 'street') order by kind, slug limit 40000`)).rows as { slug: string; updated: number | null }[], 3600) : [];
    // the world's landing pages: every UNESCO list, park system, country's parks and kind of route
    const worldPages = ix.site ? await communityCached("sitemap:world", async () => {
      const w = await import("../features/world.js");
      const systems = (await db().execute(sql`select distinct category k, cc from designations where kind = 'park' order by 1 limit 20000`)).rows as { k: string; cc: string }[];
      return [...w.HERITAGE.map((h) => `/places/heritage/${h.key}`), ...w.TRAIL_TYPES.map((t) => `/places/trails?type=${t.slug}`),
        ...systems.map((s) => `/places/parks/system/${encodeURIComponent(s.k)}`), ...[...new Set(systems.map((s) => s.cc))].map((cc) => `/places/parks/country/${cc}`)];
    }, 3600) : [];
    // published journeys (an unpublished one leaves within ten minutes)
    const journeyPages = ix.site ? await communityCached("sitemap:journeys", async () => ((await db().execute(sql`select slug from publications
      where state = 'approved' order by published_at desc limit 20000`)).rows as { slug: string }[]).map((r) => `/journey/${r.slug}`), 600) : [];
    return c.body(settings.sitemapXml(ix, siteUrl(), explorers, placePages, [...worldPages, ...journeyPages]), 200, { "Content-Type": "application/xml; charset=utf-8" });
  });
  app.get("/api/v1/public/indexing", async (c) => {
    cdn(c, 60, false);
    return c.json({ ...(await settings.effectiveIndexing()), ...settings.PATHS });
  });
  // whether the public site is disabled: read by the routing middleware (middleware.ts) for signed-out visitors and by
  // the app. Cached briefly at the CDN, so a switch in Admin reaches every visitor within about a minute.
  app.get("/api/v1/public/site", (c) => {
    cdn(c, 30, false);
    return c.json({ disabled: setting<boolean>("site.disabled") });
  });

  // what the app can hand off to Google (the OAuth client ID is public by design)
  // anonymous page-view beacon (features/analytics.ts): route pattern + previous route + signed in or not; nothing else
  app.post("/api/v1/public/beacon", async (c) => {
    const b = await c.req.json().catch(() => null);
    const dnt = c.req.header("dnt") === "1" || c.req.header("sec-gpc") === "1";
    if (!dnt && b) analytics.view({ path: b.path, from: b.from, member: Boolean(c.get("maybeUser")) });
    return c.body(null, 204);
  });
  // the contact page (features/contact.ts): mailed to the contact address, nothing stored
  app.get("/api/v1/public/contact", (c) => c.json({ topics: contact.TOPICS }));
  app.post("/api/v1/public/contact", async (c) => {
    const b = await c.req.json().catch(() => ({}));
    const ip = security.ipOf((n) => c.req.header(n)) || "unknown";
    return c.json(await contact.send(b ?? {}, { ip, handle: (c.get("maybeUser") as any)?.handle ?? null }), 201);
  });
  // what readers do on public pages (features/analytics.ts event): counts per day, never who
  app.post("/api/v1/public/event", async (c) => {
    const b = await c.req.json().catch(() => null);
    const dnt = c.req.header("dnt") === "1" || c.req.header("sec-gpc") === "1";
    // one event, or a batch of up to 50 sent together by the browser
    if (!dnt && b) for (const e of (Array.isArray(b.events) ? b.events.slice(0, 50) : [b])) analytics.event(e);
    return c.body(null, 204);
  });
  app.get("/api/v1/search", async (c) => {
    const u = c.get("maybeUser");   // signed-in and approved: your own places and lists too
    const r = await search.search(c.req.query("q") ?? "", u && isApproved(u) ? u.id : null);
    c.header("Cache-Control", r.hits.world.length ? "no-store" : "private, max-age=30");   // Mapbox results may not be cached
    return c.json(r);
  });
  app.get("/api/v1/public/config", async (c) => {
    cdn(c, 60, false);
    const m = await costs.mode();
    const fx = costs.EFFECTS[m.mode];
    return c.json({ google_client_id: env("GOOGLE_CLIENT_ID") ?? null, gmaps_exact: gmaps.enabled(), mode: m.mode, features: flags(),
      play: { rooms: fx.rooms, room_poll_ms: fx.roomPollMs, lobby_poll_ms: fx.lobbyPollMs }, snapshots: fx.snapshots,
      map: await basemap.publicConfig(), logo: await content.logoUrl() });
  });

  // the site in numbers (aggregates of public explorers only, plus reference data): for Built with
  app.get("/api/v1/public/numbers", async (c) => {
    cdn(c, 600);
    return c.json(await communityCached("numbers", async () => {
      const [[t], [cc], [s]] = await Promise.all([
        db().select({ explorers: count(), checkins: sql<number>`coalesce(sum(${userStats.checkins}), 0)::int`,
          places: sql<number>`coalesce(sum(${userStats.places}), 0)::int` }).from(user).innerJoin(userStats, eq(userStats.userId, user.id)).where(PUBLIC_MEMBER),
        db().select({ n: sql<number>`count(distinct ${userCountries.cc})::int` }).from(userCountries).innerJoin(user, eq(user.id, userCountries.userId)).where(PUBLIC_MEMBER),
        db().execute(sql`select (select count(*)::int from sites) sites, (select count(distinct collection)::int from sites) collections`).then((r) => r.rows as any[]),
      ]);
      return { explorers: t.explorers, checkins: t.checkins, places: t.places, countries: cc.n, sites: s.sites, collections: s.collections };
    }, 600));
  });

  app.get("/api/v1/community", async (c) => {
    cdn(c);
    return c.json(await communityCached("summary", async () => {
      const [leaders, [tot], [cc]] = await Promise.all([
        db().select({ handle: user.handle, name: user.name, photo: user.image, home_city: user.homeCity,
          countries: userStats.countries, cities: userStats.cities, checkins: userStats.checkins, travel_score: userStats.travelScore,
          culture_score: userStats.cultureScore, interest_score: userStats.interestScore })
          .from(user).innerJoin(userStats, eq(userStats.userId, user.id)).where(PUBLIC_MEMBER)
          .orderBy(desc(sql`coalesce(${userStats.countries}, 0)`), desc(sql`coalesce(${userStats.checkins}, 0)`)).limit(10),
        db().select({ members: count(), checkins: sql<number>`coalesce(sum(${userStats.checkins}), 0)` })
          .from(user).innerJoin(userStats, eq(userStats.userId, user.id)).where(PUBLIC_MEMBER),
        db().select({ n: sql<number>`count(distinct ${userCountries.cc})` }).from(userCountries)
          .innerJoin(user, eq(user.id, userCountries.userId)).where(PUBLIC_MEMBER),
      ]);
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

  // Countries explored on one continent (AF, AN, AS, EU, NA, OC, SA): ranked from the per-country table.
  app.get("/api/v1/community/leaderboard/continent/:code", async (c) => {
    const code = c.req.param("code").toUpperCase();
    if (!/^(AF|AN|AS|EU|NA|OC|SA)$/.test(code)) throw new HTTPException(400, { message: "continent must be one of AF, AN, AS, EU, NA, OC, SA" });
    cdn(c);
    const ccs = Object.entries(countries()).filter(([, m]: any) => m.continentcode === code).map(([cc]) => cc);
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
      const where = sql`${APPROVED_SQL} ${cc ? sql`and cv.cc = ${cc}` : sql``} ${state ? sql`and cv.state = ${state}` : sql``}`;
      const scope = cc ? sql`cv.state` : sql`cv.cc`;
      const [rows, scopes] = await Promise.all([
        db().execute(sql`select cv.venue_id id, max(cv.name) name, max(cv.city) city, max(cv.state) state,
            max(cv.cc) cc, max(cv.category) category, avg(cv.lat) lat, avg(cv.lng) lng, count(*)::int members,
            sum(cv.saved)::int saves, sum(cv.liked)::int likes, sum(cv.visited)::int visitors, sum(cv.endorsements)::int endorsements,
            round((sum(cv.score) + 3 * (count(*) - 1))::numeric, 1)::float8 score
          from community_votes cv join "user" u on u.id = cv.user_id where ${where}
          group by cv.venue_id order by score desc, members desc limit ${limit}`).then((r) => r.rows as any[]),
        db().execute(sql`select ${scope} key, count(distinct cv.venue_id)::int places, count(distinct cv.user_id)::int members
          from community_votes cv join "user" u on u.id = cv.user_id
          where ${where} and ${scope} is not null group by 1 order by places desc limit 300`).then((r) => r.rows as any[]),
      ]);
      return { rows: rows.map((r, i) => ({ ...r, rank: i + 1, country: countryName(r.cc) })),
        scopes: scopes.map((r) => ({ ...r, name: cc ? r.key : countryName(r.key) })) };
    });
    return c.json({ cc, state, ...out });
  });

  // Stickers: the rarest (fewest explorers have them) and the most collected, with public holders of the rarest
  // explorer levels: members who opted in, by level, and the public ones at the top
  app.get("/api/v1/community/levels", async (c) => { cdn(c, 300); return c.json(await progress.community()); });

  app.get("/api/v1/community/stickers", async (c) => {
    if (STICKERS_RETIRED) return c.json({ detail: "Swarm stickers are retired; see badges." }, 410);
    cdn(c);
    return c.json(await communityCached("stickers", () => stickers.community()));
  });

  app.get("/api/v1/community/leaderboard", async (c) => {
    // the top 100 by default, then pages (?offset=) to the top 2,000, the most any board shows
    const by = c.req.query("by") ?? "countries", offset = Math.max(0, Math.min(Number(c.req.query("offset") ?? 0) || 0, 1999));
    const limit = Math.max(1, Math.min(Number(c.req.query("limit") ?? 100) || 100, 100, 2000 - offset));
    if (!(BOARD_METRICS as readonly string[]).includes(by)) throw new HTTPException(400, { message: `by must be one of ${BOARD_METRICS.join(", ")}` });
    cdn(c);
    const rows = await communityCached(`board:${by}:${offset}:${limit}`, async () => (await db().select({ handle: user.handle, name: user.name,
      photo: user.image, home_city: user.homeCity, ...statCols }).from(user).innerJoin(userStats, eq(userStats.userId, user.id)).where(PUBLIC_MEMBER)
      .orderBy(desc(sql`coalesce(${(statCols as any)[by]}, 0)`), desc(sql`coalesce(${userStats.checkins}, 0)`), asc(user.handle)).limit(limit + 1).offset(offset))
      .map((r, i) => ({ ...r, rank: offset + i + 1 })));
    return c.json({ by, metrics: BOARD_METRICS, offset, rows: rows.slice(0, limit), more: rows.length > limit && offset + limit < 2000 });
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
    const [r] = await db().select({ id: user.id, handle: user.handle, name: user.name, photo: user.image, home_city: user.homeCity, created: user.createdAt, show_level: user.showLevel,
      ...statCols, headline: userStats.headline }).from(user).innerJoin(userStats, eq(userStats.userId, user.id))
      .where(and(eq(user.handle, c.req.param("handle")), PUBLIC_MEMBER)).limit(1);
    if (!r) throw new HTTPException(404, { message: "No public explorer with that name." });
    // rank on three boards in one pass, and the sticker shelf alongside
    const ahead = (m: "countries" | "cities" | "checkins") => sql<number>`count(*) filter (where coalesce(${statCols[m]}, 0) > ${(r as any)[m] ?? 0})::int`;
    const [[x], shelf] = await Promise.all([
      db().select({ countries: ahead("countries"), cities: ahead("cities"), checkins: ahead("checkins") })
        .from(user).innerJoin(userStats, eq(userStats.userId, user.id)).where(PUBLIC_MEMBER),
      STICKERS_RETIRED ? Promise.resolve(null) : communityCached(`stickers:profile:${r.id}`, () => stickers.profile(r.id)),
    ]);
    const level = r.show_level ? await communityCached(`progress:${r.id}`, () => progress.publicShelf(r.id), 600) : null;
    const ranks = { countries: 1 + x.countries, cities: 1 + x.cities, checkins: 1 + x.checkins };
    const data = JSON.parse(r.headline ?? "{}");
    const { headline: _h, created, id: _id, show_level: _sl, ...profile } = r;
    cdn(c, 15, false);
    return c.json({ explorer: { ...profile, created_at: epoch(created) }, ranks, headline: data.headline ?? null, globe: data.globe ?? [],
      trips: data.trips ?? null, stickers: shelf, progress: level });
  });
  return app;
}
