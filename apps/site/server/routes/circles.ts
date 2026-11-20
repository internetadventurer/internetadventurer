/** Circles and connections (members), plus the public preview of an invite link. */
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import * as checkin from "../features/checkin.js";
import * as together from "../features/together.js";
import * as circles from "../features/circles.js";
import * as myplaces from "../features/myplaces.js";
import * as privacy from "../features/privacy.js";
import * as profile from "../features/profile.js";
import { isApproved } from "../auth.js";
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

  // profiles (features/profile.ts): the page each viewer may see, and the member's own settings
  app.get("/api/v1/public/profiles/:handle", async (c) => {
    c.header("Cache-Control", "private, no-store");
    const u = c.get("maybeUser") as any;
    return c.json(await profile.page(c.req.param("handle"), u ? { id: u.id, approved: isApproved(u) } : null, c.req.query("as")));
  });
  app.get("/api/v1/profile", async (c) => { c.header("Cache-Control", "private, no-store"); return c.json(await profile.mine(uid(c))); });
  app.put("/api/v1/profile", async (c) => c.json(await profile.save(uid(c), await body(c))));
  app.put("/api/v1/profile/handle", async (c) => c.json(await profile.setHandle(uid(c), (await body(c)).handle)));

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
  // check-ins with friends (features/together.ts): who you can add, what waits for you, your answers and settings
  app.get("/api/v1/checkin/with", async (c) => c.json(await together.candidates(uid(c), c.req.query("q") ?? "")));
  app.get("/api/v1/checkin/with-you", async (c) => { c.header("Cache-Control", "private, no-store"); return c.json(await together.inbox(uid(c))); });
  app.put("/api/v1/checkin/with-you/settings", async (c) => c.json(await together.setSettings(uid(c), await body(c))));
  app.post("/api/v1/checkin/with-you/:id/approve", async (c) => c.json(await together.decide(uid(c), c.req.param("id"), true)));
  app.post("/api/v1/checkin/with-you/:id/decline", async (c) => c.json(await together.decide(uid(c), c.req.param("id"), false)));
  app.delete("/api/v1/checkin/with-you/:id", async (c) => c.json(await together.untag(uid(c), c.req.param("id"))));
  app.delete("/api/v1/checkin/:id", async (c) => c.json(await checkin.remove(uid(c), c.req.param("id"))));
  app.get("/api/v1/checkin/mine", async (c) => c.json({ checkins: await checkin.mine(uid(c)) }));
  app.get("/api/v1/circles/feed", async (c) => { c.header("Cache-Control", "private, no-store"); return c.json(await checkin.feed(uid(c))); });
  // the privacy center: who can see what, in one call
  app.get("/api/v1/privacy", async (c) => { c.header("Cache-Control", "private, no-store"); return c.json(await privacy.summary(uid(c))); });
  app.get("/api/v1/checkin/audience", async (c) => c.json(await checkin.audience(uid(c))));
  app.put("/api/v1/checkin/audience", async (c) => c.json(await checkin.setAudience(uid(c), await body(c))));

  // one circle's page, and the order of your circles (the id pattern keeps /circles/feed and /circles/links apart)
  app.put("/api/v1/circles/order", async (c) => c.json(await circles.reorder(uid(c), (await body(c)).ids)));
  app.get("/api/v1/circles/:id{[A-Za-z0-9_-]{12}}", async (c) => { c.header("Cache-Control", "private, no-store"); return c.json(await circles.detail(uid(c), c.req.param("id"))); });

  // finding a place to check in at: yours and the open data near you (free, as you type), then OpenStreetMap and the
  // paid providers only when asked
  const num = (c: any, k: string) => { const v = c.req.query(k); return v == null || v === "" ? undefined : Number(v); };
  const where = (c: any) => ({ lat: num(c, "lat"), lng: num(c, "lng"), q: c.req.query("q") });
  app.get("/api/v1/checkin/places", async (c) => { c.header("Cache-Control", "private, no-store"); return c.json(await myplaces.find(uid(c), where(c))); });
  app.get("/api/v1/checkin/places/osm", async (c) => c.json(await myplaces.osm(uid(c), where(c))));
  app.get("/api/v1/checkin/places/reverse", async (c) => c.json(await myplaces.reverse(uid(c), where(c))));
  app.get("/api/v1/checkin/places/paid", async (c) => c.json(await myplaces.paidSearch(uid(c), { ...where(c), provider: c.req.query("provider") })));
  app.get("/api/v1/checkin/places/open/:id", async (c) => {
    const p = await myplaces.openPlace(c.req.param("id"));
    if (!p) throw new HTTPException(404, { message: "Foursquare doesn't list that place any more." });
    return c.json({ place: p });
  });

  // your places: add, see, correct, reset, delete
  app.post("/api/v1/my-places", async (c) => c.json(await myplaces.create(uid(c), await body(c)), 201));
  app.get("/api/v1/my-places/categories", async (c) => c.json(await myplaces.categories(uid(c)), 200, { "Cache-Control": "private, max-age=600" }));
  app.get("/api/v1/my-places/:id", async (c) => { c.header("Cache-Control", "private, no-store"); return c.json(await myplaces.get(uid(c), c.req.param("id"))); });
  app.patch("/api/v1/my-places/:id", async (c) => c.json(await myplaces.edit(uid(c), c.req.param("id"), await body(c))));
  app.delete("/api/v1/my-places/:id/edits", async (c) => c.json(await myplaces.reset(uid(c), c.req.param("id"))));
  app.delete("/api/v1/my-places/:id", async (c) => c.json(await myplaces.remove(uid(c), c.req.param("id"))));
  return app;
}
