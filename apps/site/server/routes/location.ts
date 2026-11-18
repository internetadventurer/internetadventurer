/**
 * Location, part 2, in the main API: named areas on your map, Google saved lists, Strava, and what's held out of
 * community counts (with why). The map's aggregations (fog of war cells, countries and cities from points) live in the
 * points function (routes/points-history.ts), which carries DuckDB.
 */
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { auth } from "../auth.js";
import * as areas from "../features/location-areas.js";
import * as saved from "../features/saved-lists.js";
import * as strava from "../features/strava.js";
import * as trust from "../features/trust.js";
import type { Env } from "./types.js";

export function locationRoutes() {
  const app = new Hono<Env>();
  const body = (c: any) => c.req.json().catch(() => ({}));
  const uid = (c: any) => c.get("user").id as string;

  // named areas with their visit counts
  app.get("/api/v1/location/areas", async (c) => c.json({ areas: await areas.list(uid(c)) }));
  app.post("/api/v1/location/areas", async (c) => c.json(await areas.add(uid(c), await body(c)), 201));
  app.delete("/api/v1/location/areas/:id", async (c) => c.json(await areas.remove(uid(c), c.req.param("id"))));

  // Google saved lists (Takeout's Saved Places.json and saved-list CSVs), read in the browser and sent in parts
  app.get("/api/v1/saved-lists", async (c) => c.json({ lists: await saved.lists(uid(c)) }));
  app.post("/api/v1/saved-lists", async (c) => c.json(await saved.importPart(uid(c), await body(c))));
  app.delete("/api/v1/saved-lists/:id{.+}", async (c) => c.json(await saved.remove(uid(c), c.req.param("id"))));

  // Strava: hidden unless the site has its client id and secret
  app.get("/api/v1/strava", async (c) => c.json(await strava.status(uid(c))));
  app.post("/api/v1/strava/link", async (c) => {
    if (!strava.configured()) throw new HTTPException(404, { message: "Strava isn't set up on this site." });
    let res: Response;
    try {
      res = await auth.api.linkSocialAccount({ body: { provider: strava.PROVIDER, callbackURL: "/account?connected=strava", errorCallbackURL: "/account?connected=failed",
        disableRedirect: true }, headers: c.req.raw.headers, asResponse: true });
    } catch { throw new HTTPException(503, { message: "Strava linking isn't available right now. Try again after the next deploy." }); }
    const j = (await res.clone().json().catch(() => ({}))) as { url?: string; message?: string };
    if (!res.ok || !j.url) throw new HTTPException(res.status >= 400 && res.status < 500 ? (res.status as 400) : 502, { message: j.message ?? "Couldn't start linking Strava. Try again." });
    const to = new URL(strava.authorizeUrl());
    to.search = new URL(j.url).search;   // Better Auth's request (state, redirect, scope) sent to the configured address
    const out = c.json({ url: to.toString() });
    for (const cookie of res.headers.getSetCookie()) out.headers.append("Set-Cookie", cookie);
    return out;
  });
  app.post("/api/v1/strava/sync", async (c) => c.json(await strava.sync(uid(c), 40_000)));
  app.delete("/api/v1/strava/:account", async (c) => c.json(await strava.unlink(uid(c), c.req.param("account"))));

  // trust: what's held out of community counts, and why (never deleted)
  app.get("/api/v1/account/held", async (c) => c.json(await trust.list(uid(c))));
  return app;
}
