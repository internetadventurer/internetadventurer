/**
 * @purpose The map home over HTTP: layers for a box (yours when signed in, the community's for anyone), what's popular
 *   this week, month or year, and the member's choice to be counted in community activity.
 * @why Thin handlers over features/map.ts. Answers with personal layers are never cached; community-only answers are,
 *   briefly, at the CDN. See docs/prd/map-home.md.
 */
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { isApproved } from "../auth.js";
import * as map from "../features/map.js";
import * as privacy from "../features/api-privacy.js";
import * as haunts from "../features/haunts.js";
import { cdn } from "./helpers.js";
import type { Env } from "./types.js";

export function mapRoutes() {
  const app = new Hono<Env>();
  const me = (c: any): string | null => { const u = c.get("maybeUser"); return u && isApproved(u) ? u.id : null; };

  app.get("/api/v1/public/map", async (c) => {
    const box = map.parseBox(c.req.query("bbox"));
    if (!box) throw new HTTPException(400, { message: "Send bbox=west,south,east,north in degrees." });
    const asked = String(c.req.query("layers") ?? "discover,activity").split(",").filter(Boolean) as map.Layer[];
    const uid = me(c);
    if (uid) c.header("Cache-Control", "private, no-store"); else cdn(c, 60);
    return c.json(await map.layers(uid, box, asked));
  });

  app.get("/api/v1/public/popular", async (c) => {
    const period = (c.req.query("period") ?? "week") as map.Period, scope = c.req.query("scope") === "me" ? "me" : "community";
    if (!(period in map.PERIODS)) throw new HTTPException(400, { message: "period is week, month or year." });
    const uid = me(c);
    if (scope === "me" && !uid) throw new HTTPException(401, { message: "Sign in to see your own popular places." });
    if (scope === "me") c.header("Cache-Control", "private, no-store"); else cdn(c, 300);
    return c.json(await map.popular(uid, period, scope, Number(c.req.query("limit") ?? 10) || 10, Number(c.req.query("offset") ?? 0) || 0));
  });

  // counted in community activity (Privacy Center)
  app.get("/api/v1/account/community-activity", async (c) => c.json({ counted: await map.isCounted(c.get("user").id) }));
  app.put("/api/v1/account/community-activity", async (c) => {
    const b = await c.req.json().catch(() => ({}));
    if (typeof b?.counted !== "boolean") throw new HTTPException(400, { message: "Send {counted: true} or {counted: false}." });
    return c.json(await map.setCounted(c.get("user").id, b.counted));
  });

  app.get("/api/v1/timeline", async (c) => {
    c.header("Cache-Control", "private, no-store");
    return c.json(await map.timeline(c.get("user").id, Number(c.req.query("before")) || undefined, Number(c.req.query("limit")) || 50));
  });
  // what apps see near home (Privacy Center), and your haunts through either view
  app.get("/api/v1/account/api-privacy", async (c) => c.json(await privacy.settings(c.get("user").id)));
  app.put("/api/v1/account/api-privacy", async (c) => c.json(await privacy.save(c.get("user").id, await c.req.json().catch(() => ({})))));
  app.get("/api/v1/haunts", async (c) => {
    const uid = c.get("user").id;
    const v = await privacy.viewFor(uid, c.req.query("privacy") ?? "filtered", true);
    c.header("Cache-Control", "private, no-store");
    return c.json(await haunts.haunts(uid, v, { days: Number(c.req.query("days")) || undefined, limit: Number(c.req.query("limit")) || 10 }));
  });
  return app;
}
