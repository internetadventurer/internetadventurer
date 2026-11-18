/**
 * Discover over HTTP: the world and continent views, best-of lists, famous streets, comparing two neighbourhoods and
 * finding a city (public, CDN-cached), and for members their progress anywhere and "This weekend, for you".
 */
import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { queryOne } from "../db/client.js";
import { kvSet } from "../db/kv.js";
import * as discover from "../features/discover.js";
import * as weekend from "../features/weekend.js";
import { cdn, member, visitsFor } from "./helpers.js";
import type { Env } from "./types.js";

export function discoverRoutes() {
  const app = new Hono<Env>();

  // ------------------------------------------------------------------------------------------------- public
  app.get("/api/v1/public/places/global", async (c) => { cdn(c, 600); return c.json(await discover.globalView()); });
  app.get("/api/v1/public/places/continent/:slug", async (c) => {
    cdn(c, 600);
    const v = await discover.continentView(c.req.param("slug"));
    if (!v) throw new HTTPException(404, { message: `No continent "${c.req.param("slug")}". Try one of: ${discover.CONTINENTS.map((x) => x.slug).join(", ")}.` });
    return c.json(v);
  });
  app.get("/api/v1/public/places/lists", async (c) => { cdn(c, 600); return c.json(await discover.bestOfLists()); });
  app.get("/api/v1/public/places/streets", async (c) => {
    const cc = (c.req.query("cc") ?? "").toUpperCase();
    if (cc && !/^[A-Z]{2}$/.test(cc)) throw new HTTPException(400, { message: "cc must be a 2-letter country code" });
    cdn(c, 600);
    return c.json({ cc: cc || null, streets: await discover.streetsCollection(cc || null) });
  });
  app.get("/api/v1/public/places/compare", async (c) => {
    const a = c.req.query("a") ?? "", b = c.req.query("b") ?? "";
    if (!a || !b) throw new HTTPException(400, { message: "Pick two places to compare: ?a=<place>&b=<place>." });
    cdn(c, 600);
    const r = await discover.compare(a, b);
    if (!r.a || !r.b) throw new HTTPException(404, { message: "Compare works for neighbourhoods, streets and cities we have pages for." });
    return c.json(r);
  });
  app.get("/api/v1/public/places/search", async (c) => {
    const kinds = (c.req.query("kind") ?? "city").split(",").filter((k) => ["country", "region", "city", "neighbourhood", "street", "place"].includes(k));
    cdn(c, 600);
    return c.json({ places: await discover.search(c.req.query("q") ?? "", kinds.length ? kinds : ["city"]) });
  });

  // ------------------------------------------------------------------------------------------------ members
  app.get("/api/v1/discover/progress/:place", (c) => member(c, async (tx) => {
    const p = await discover.progress(tx, c.req.param("place"));
    if (!p) throw new HTTPException(404, { message: "We don't have a page for that place yet." });
    return c.json(p);
  }));
  app.get("/api/v1/discover/streets", (c) => member(c, async (tx) => c.json({ visited: await discover.streetsVisited(tx) })));
  app.get("/api/v1/weekend", (c) => member(c, async (tx, uid) => {
    const reach = c.req.query("reach") as weekend.Reach | undefined;
    if (reach && !(reach in weekend.REACH)) throw new HTTPException(400, { message: `reach is one of: ${Object.keys(weekend.REACH).join(", ")}` });
    return c.json(await weekend.suggest(tx, uid, await visitsFor(uid, tx), { city: c.req.query("city") || null, reach }));
  }));
  // ask once: the city weekends start from when we can't tell where home is (null clears it)
  app.put("/api/v1/weekend/origin", (c) => member(c, async (tx) => {
    const b = await c.req.json().catch(() => ({}));
    const city = b.city == null || b.city === "" ? null : String(b.city).slice(0, 120);
    if (city && !(await queryOne(tx, sql`select 1 from places where (slug = ${city} or id = ${city}) and lat is not null`)))
      throw new HTTPException(404, { message: "Pick a city from the list." });
    await kvSet(tx, "weekend_origin", city);
    return c.json({ city });
  }));
  return app;
}
