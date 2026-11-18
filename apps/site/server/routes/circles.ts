/** Circles and connections (members), plus the public preview of an invite link. */
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import * as checkin from "../features/checkin.js";
import * as circles from "../features/circles.js";
import type { Env } from "./types.js";

const body = (c: any) => c.req.json().catch(() => ({}));

export function circleRoutes() {
  const app = new Hono<Env>();
  const uid = (c: any) => c.get("user").id as string;

  app.get("/api/v1/circles", async (c) => c.json(await circles.overview(uid(c))));
  app.post("/api/v1/circles", async (c) => c.json(await circles.createCircle(uid(c), await body(c)), 201));
  app.patch("/api/v1/circles/:id", async (c) => c.json(await circles.updateCircle(uid(c), c.req.param("id"), await body(c))));
  app.delete("/api/v1/circles/:id", async (c) => c.json(await circles.removeCircle(uid(c), c.req.param("id"))));
  app.put("/api/v1/circles/:id/members/:member", async (c) => c.json(await circles.addToCircle(uid(c), c.req.param("id"), c.req.param("member"))));
  app.delete("/api/v1/circles/:id/members/:member", async (c) => c.json(await circles.removeFromCircle(uid(c), c.req.param("id"), c.req.param("member"))));

  app.post("/api/v1/connections", async (c) => c.json(await circles.ask(uid(c), await body(c)), 201));
  app.post("/api/v1/connections/:id/accept", async (c) => c.json(await circles.respond(uid(c), c.req.param("id"), true, (await body(c)).circle_id ?? null)));
  app.post("/api/v1/connections/:id/decline", async (c) => c.json(await circles.respond(uid(c), c.req.param("id"), false)));
  app.delete("/api/v1/connections/:id", async (c) => c.json(await circles.cancel(uid(c), c.req.param("id"))));
  app.delete("/api/v1/connected/:member", async (c) => c.json(await circles.disconnect(uid(c), c.req.param("member"))));

  app.post("/api/v1/circles/links", async (c) => c.json(await circles.createLink(uid(c), await body(c)), 201));
  app.delete("/api/v1/circles/links/:id", async (c) => c.json(await circles.revokeLink(uid(c), c.req.param("id"))));
  app.post("/api/v1/invite/:token", async (c) => c.json(await circles.acceptLink(uid(c), c.req.param("token"), (await body(c)).circle_id ?? null)));
  app.get("/api/v1/public/invite/:token", async (c) => {
    c.header("Cache-Control", "no-store");
    return c.json(await circles.peekLink(c.req.param("token")));
  });

  app.get("/api/v1/people/:handle", async (c) => {
    const h = c.req.param("handle");
    if (!h) throw new HTTPException(404);
    c.header("Cache-Control", "private, no-store");
    return c.json(await circles.view(uid(c), h));
  });
  // our own check-ins: places nearby, checking in (shared with the circles you pick), your recent ones, and the feed
  app.get("/api/v1/checkin/nearby", async (c) => {
    const num = (k: string) => { const v = c.req.query(k); return v == null || v === "" ? undefined : Number(v); };
    return c.json(await checkin.nearby(uid(c), { lat: num("lat"), lng: num("lng"), q: c.req.query("q") }));
  });
  app.post("/api/v1/checkin", async (c) => c.json(await checkin.checkIn(uid(c), await body(c)), 201));
  app.delete("/api/v1/checkin/:id", async (c) => c.json(await checkin.remove(uid(c), c.req.param("id"))));
  app.get("/api/v1/checkin/mine", async (c) => c.json({ checkins: await checkin.mine(uid(c)) }));
  app.get("/api/v1/circles/feed", async (c) => { c.header("Cache-Control", "private, no-store"); return c.json(await checkin.feed(uid(c))); });
  return app;
}
