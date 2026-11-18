/**
 * The place reference over HTTP: the world index and every place page (public, CDN-cached), members' suggestions
 * (community claims, reviewed before they show), and the administrator's source levels, purge and review queue.
 */
import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { db, queryOne, queryRows } from "../db/client.js";
import { isAdmin } from "../auth.js";
import * as ref from "../features/reference.js";
import * as sources from "../features/sources.js";
import * as sup from "../features/superlatives.js";
import * as discover from "../features/discover.js";
import { cdn, PUBLIC_MEMBER } from "./helpers.js";
import { user, userCountries } from "../db/schema.js";
import type { Env } from "./types.js";

const SUGGESTABLE = new Set(["nickname", "known_for", "best_time_to_visit", "local_tip", "pronunciation", "fun_fact"]);

export function referenceRoutes() {
  const app = new Hono<Env>();

  // ------------------------------------------------------------------------------------------------- public
  app.get("/api/v1/public/places/world", async (c) => {
    cdn(c, 600);
    const rows = await queryRows<any>(db(), sql`select p.id, p.name, p.slug, p.cc, p.population,
        (select coalesce(value->>0, value #>> '{}') from claims k where k.place_id = p.id and k.property = 'continent' and k.superseded_at is null and k.status = 'live' limit 1) continent,
        (select count(*)::int from places r where r.parent_id = p.id) regions
      from places p where p.kind = 'country' order by p.name`);
    const counts = await queryOne<any>(db(), sql`select count(*) filter (where kind = 'country')::int countries, count(*) filter (where kind = 'region')::int regions,
      count(*) filter (where kind = 'city')::int cities, (select count(*)::int from claims where superseded_at is null and status = 'live') claims from places`);
    return c.json({ countries: rows, counts });
  });

  app.get("/api/v1/public/place/:slug", async (c) => {
    cdn(c, 600);
    const pg = await ref.page(c.req.param("slug"));
    if (!pg) throw new HTTPException(404, { message: "We don't have a page for that place yet." });
    const continent = pg.facts.continent?.value ?? null;
    const superlatives = await sup.forPlace(pg.place, continent);
    // the community: how many explorers who chose to be public have been here (countries for now)
    const community = pg.place.kind === "country" && pg.place.cc
      ? await queryOne<any>(db(), sql`select count(*)::int explorers, coalesce(sum(${userCountries.checkins}), 0)::int checkins from ${userCountries}
          join ${user} on ${user.id} = ${userCountries.userId} where ${userCountries.cc} = ${pg.place.cc} and ${PUBLIC_MEMBER}`)
      : null;
    // Discover: the outline, what's there by group, what's inside, the community's favourites and every list covering it
    const local = await discover.localView(pg.place, pg.chain, pg.children);
    return c.json({ ...pg, superlatives, community, local });
  });

  app.get("/api/v1/public/impact", async (c) => { cdn(c, 300); return c.json(await (await import("../features/contributors.js")).impact()); });

  // ---------------------------------------------------------------------------------------- members suggest
  app.post("/api/v1/places/:id/suggest", async (c) => {
    const u = c.get("user"), id = c.req.param("id");
    const b = await c.req.json().catch(() => ({}));
    const property = String(b.property ?? ""), value = String(b.value ?? "").trim(), cite = String(b.source_url ?? "").trim();
    if (!SUGGESTABLE.has(property)) throw new HTTPException(400, { message: `Suggest one of: ${[...SUGGESTABLE].join(", ")}.` });
    if (value.length < 2 || value.length > 500) throw new HTTPException(400, { message: "Write between 2 and 500 characters." });
    if (cite && !/^https:\/\/\S+$/.test(cite)) throw new HTTPException(400, { message: "A source must be an https:// link." });
    if (!(await queryOne(db(), sql`select 1 from places where id = ${id}`))) throw new HTTPException(404, { message: "No such place." });
    await db().execute(sql`insert into claims(place_id, property, value, source_id, source_ref, retrieved_at, license, status, contributor, qualifiers)
      values (${id}, ${property}, ${JSON.stringify(value)}::jsonb, 'community', ${u.id}, ${Math.floor(Date.now() / 1000)}, 'CC0-1.0', 'pending', ${u.id},
        ${JSON.stringify(cite ? { reference_url: cite } : {})}::jsonb)
      on conflict do nothing`);
    return c.json({ pending: true, note: "Thanks! It shows on the page once it's reviewed. Contributions are shared as open data (CC0)." }, 201);
  });

  // -------------------------------------------------------------------------------------------- administrator
  const admin = (c: any) => { if (!isAdmin(c.get("user"))) throw new HTTPException(403, { message: "Administrator only." }); return c.get("user"); };
  app.get("/api/v1/admin/sources", async (c) => {
    const lv = await sources.levels();
    const counts = new Map((await queryRows<any>(db(), sql`select source_id, count(*)::int n, max(retrieved_at) last from claims where superseded_at is null group by source_id`)).map((r) => [r.source_id, r]));
    return c.json({ sources: sources.SOURCES.map((s) => ({ id: s.id, name: s.name, url: s.url, kind: s.kind, license: s.license, attribution: s.attribution, levels: s.levels,
      level: lv[s.id], frozen: Boolean(s.frozen), verified: s.verified ?? null, claims: counts.get(s.id)?.n ?? 0, last: counts.get(s.id)?.last ?? null })),
      log: await sources.log(50), progress: await (await import("../features/settings.js")).stateGet("reference_progress", {}) });
  });
  app.post("/api/v1/admin/sources/:id/level", async (c) => {
    const u = admin(c), b = await c.req.json().catch(() => ({}));
    try { return c.json({ level: await sources.setLevel(c.req.param("id"), b.level, u.name ?? u.id, String(b.reason ?? "")) }); }
    catch (e: any) { throw new HTTPException(400, { message: e.message }); }
  });
  app.post("/api/v1/admin/sources/:id/purge", async (c) => {
    const u = admin(c), b = await c.req.json().catch(() => ({}));
    if (b.confirm !== "PURGE") throw new HTTPException(400, { message: "Type PURGE to confirm. This deletes everything stored from this source." });
    try { return c.json(await sources.purge(c.req.param("id"), u.name ?? u.id, String(b.reason ?? "purged"))); }
    catch (e: any) { throw new HTTPException(400, { message: e.message }); }
  });
  app.get("/api/v1/admin/mappings", async (c) => { admin(c); const m = await import("../features/mapping.js"); return c.json({ domains: await m.domains(), mappings: await m.list() }); });
  app.post("/api/v1/admin/mappings", async (c) => {
    const u = admin(c), b = await c.req.json().catch(() => ({}));
    const m = await import("../features/mapping.js");
    if (!b.domain || !b.source_id || !b.raw) throw new HTTPException(400, { message: "Send domain, source_id and raw (and canonical, or null to mark it as not mappable)." });
    try { await m.set(String(b.domain), String(b.source_id), String(b.raw), b.canonical ?? null, u.name ?? u.id, b.note ? String(b.note).slice(0, 300) : null); }
    catch (e: any) { throw new HTTPException(400, { message: e.message }); }
    return c.json({ saved: true });
  });
  app.post("/api/v1/admin/reference/refresh", async (c) => { admin(c); return c.json(await ref.tick(45_000)); });
  app.get("/api/v1/admin/claims/pending", async (c) => {
    admin(c);
    return c.json({ claims: await queryRows(db(), sql`select c.id, c.place_id, p.name place, p.slug, c.property, c.value, c.qualifiers, c.retrieved_at, u.name member, u.handle
      from claims c join places p on p.id = c.place_id left join "user" u on u.id = c.contributor where c.status = 'pending' order by c.retrieved_at limit 200`) });
  });
  app.post("/api/v1/admin/claims/:id/review", async (c) => {
    admin(c);
    const b = await c.req.json().catch(() => ({}));
    const r = await db().execute(sql`update claims set status = ${b.approve ? "live" : "rejected"} where id = ${Number(c.req.param("id"))} and status = 'pending'`);
    if (!r.rowCount) throw new HTTPException(404, { message: "Nothing pending with that id." });
    return c.json({ status: b.approve ? "live" : "rejected" });
  });
  return app;
}
