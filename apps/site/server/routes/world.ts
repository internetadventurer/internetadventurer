/**
 * The world's designated places over HTTP (docs/specs/world.md, "Wonders and collections"): UNESCO in full, the world's
 * park systems, and trails and scenic routes, each with a landing page (public, CDN-cached), what is designated on and
 * around every place page, and for members their progress through every list.
 */
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import * as world from "../features/world.js";
import * as best from "../features/worlds-best.js";
import { cdn, member } from "./helpers.js";
import type { Env } from "./types.js";

const ccOf = (v?: string) => {
  const cc = (v ?? "").toUpperCase();
  if (cc && !/^[A-Z]{2}$/.test(cc)) throw new HTTPException(400, { message: "cc must be a 2-letter country code" });
  return cc || null;
};

export function worldRoutes() {
  const app = new Hono<Env>();

  // ------------------------------------------------------------------------------------------------- public
  // the world's best, across every open collection: a ranked list in pages of 100 to the top 2,000 (features/worlds-best.ts)
  app.get("/api/v1/public/worlds-best", async (c) => {
    cdn(c, 600);
    return c.json(await best.view(Number(c.req.query("offset") ?? 0) || 0, Number(c.req.query("limit") ?? 100) || 100));
  });
  app.get("/api/v1/worlds-best/seen", (c) => member(c, async (tx) => { c.header("Cache-Control", "private, no-store"); return c.json(await best.seen(tx)); }));
  app.get("/api/v1/public/world/heritage", async (c) => { cdn(c, 600); return c.json(await world.heritage()); });
  app.get("/api/v1/public/world/heritage/:category", async (c) => {
    const r = await world.heritageList(c.req.param("category"), ccOf(c.req.query("cc")));
    if (!r) throw new HTTPException(404, { message: `No UNESCO list "${c.req.param("category")}". Try one of: ${world.HERITAGE.map((h) => h.key).join(", ")}.` });
    cdn(c, 600);
    return c.json(r);
  });
  app.get("/api/v1/public/world/parks", async (c) => { cdn(c, 600); return c.json(await world.parks()); });
  app.get("/api/v1/public/world/parks/system/:key", async (c) => {
    const r = await world.parkSystem(c.req.param("key").toLowerCase());
    if (!r) throw new HTTPException(404, { message: "We don't list that park system. See every system at /places/parks." });
    cdn(c, 600);
    return c.json(r);
  });
  app.get("/api/v1/public/world/parks/country/:cc", async (c) => { const cc = ccOf(c.req.param("cc"))!; cdn(c, 600); return c.json(await world.parkCountry(cc)); });
  app.get("/api/v1/public/world/trails", async (c) => {
    const r = await world.trails(c.req.query("type") || null, ccOf(c.req.query("cc")));
    if (!r) throw new HTTPException(400, { message: `type is one of: ${world.TRAIL_TYPES.map((t) => t.slug).join(", ")}` });
    cdn(c, 600);
    return c.json(r);
  });
  // designations that ended: delisted, off the danger list, withdrawn; with why where Wikidata says
  app.get("/api/v1/public/world/former", async (c) => {
    const kind = c.req.query("kind") || undefined;
    if (kind && !["unesco", "danger", "tentative", "biosphere", "geopark"].includes(kind)) throw new HTTPException(400, { message: "kind is one of: unesco, danger, tentative, biosphere, geopark" });
    cdn(c, 600);
    return c.json({ kind: kind ?? null, sites: await world.history({ kind }) });
  });
  app.get("/api/v1/public/world/place/:slug", async (c) => {
    const r = await world.forPlace(c.req.param("slug"));
    if (!r) throw new HTTPException(404, { message: "We don't have a page for that place yet." });
    cdn(c, 600);
    return c.json(r);
  });

  // ------------------------------------------------------------------------------------------------ members
  app.get("/api/v1/world/progress", (c) => member(c, async (tx) => c.json(await world.progress(tx))));
  return app;
}
