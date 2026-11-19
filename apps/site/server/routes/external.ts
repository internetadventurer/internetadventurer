/** The external API (/api/external/v1): a member's own places for their other apps, by API key (features/extapi.ts).
 * No cookies are read here, so any origin may call it; the key is the only credential. Keys are managed under /api/v1/api-keys. */
import { Hono } from "hono";
import * as ext from "../features/extapi.js";
import type { Env } from "./types.js";

export function externalRoutes() {
  const app = new Hono<Env>();
  app.use("/api/external/*", async (c, next) => {
    c.header("Access-Control-Allow-Origin", "*");
    c.header("Access-Control-Allow-Headers", "authorization");
    c.header("Access-Control-Max-Age", "86400");
    if (c.req.method === "OPTIONS") return c.body(null, 204);
    await next();
    c.header("Cache-Control", "private, no-store");
  });
  const who = (c: any) => ext.caller(c.req.header("authorization"));
  app.get("/api/external/v1/me", async (c) => c.json(ext.me(await who(c))));
  app.get("/api/external/v1/places", async (c) => c.json(await ext.places(await who(c), c.req.query())));
  app.get("/api/external/v1/places.geojson", async (c) => c.json(await ext.geojson(await who(c), c.req.query())));
  app.get("/api/external/v1/lists", async (c) => c.json(await ext.lists(await who(c))));
  app.get("/api/external/v1/lists/:id", async (c) => c.json(await ext.list(await who(c), c.req.param("id"))));

  // the member's own keys (signed in)
  const uid = (c: any) => c.get("user").id as string;
  app.get("/api/v1/api-keys", async (c) => { c.header("Cache-Control", "private, no-store"); return c.json({ keys: await ext.keys(uid(c)), scopes: ext.SCOPES }); });
  app.post("/api/v1/api-keys", async (c) => c.json(await ext.createKey(uid(c), await c.req.json().catch(() => ({}))), 201));
  app.delete("/api/v1/api-keys/:id", async (c) => c.json(await ext.revokeKey(uid(c), c.req.param("id"))));
  return app;
}
