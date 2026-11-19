/** Publishing: members' journeys, the editors' review queue, and the public pages readers see. */
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import * as pub from "../features/publishing.js";
import * as security from "../features/security.js";
import { proxyPhoto } from "./shared.js";
import { cdn } from "./helpers.js";
import type { Env } from "./types.js";

const body = (c: any) => c.req.json().catch(() => ({}));

export function publishingRoutes() {
  const app = new Hono<Env>();
  const uid = (c: any) => c.get("user").id as string;
  const mine = (c: any) => { c.header("Cache-Control", "private, no-store"); };

  // the member's own journeys
  app.get("/api/v1/publications", async (c) => { mine(c); return c.json({ journeys: await pub.mine(uid(c)) }); });
  app.post("/api/v1/publications", async (c) => { const r = await pub.create(uid(c), await body(c)); return c.json(r, r.existing ? 200 : 201); });
  app.get("/api/v1/publications/:id", async (c) => { mine(c); return c.json(await pub.get(uid(c), c.req.param("id"))); });
  app.patch("/api/v1/publications/:id", async (c) => c.json(await pub.edit(uid(c), c.req.param("id"), await body(c))));
  app.post("/api/v1/publications/:id/submit", async (c) => c.json(await pub.submit(uid(c), c.req.param("id"))));
  app.post("/api/v1/publications/:id/unpublish", async (c) => c.json(await pub.unpublish(uid(c), c.req.param("id"))));
  app.get("/api/v1/publications/ai/status", async (c) => c.json(await pub.aiStatus()));
  app.post("/api/v1/publications/:id/suggest", async (c) => c.json(await pub.suggest(uid(c), c.req.param("id"))));
  app.post("/api/v1/publications/:id/use-draft", async (c) => c.json(await pub.useDraft(uid(c), c.req.param("id"))));
  app.delete("/api/v1/publications/:id", async (c) => c.json(await pub.remove(uid(c), c.req.param("id"))));

  // editors
  app.get("/api/v1/editorial", async (c) => { mine(c); return c.json(await pub.queue(uid(c))); });
  app.post("/api/v1/editorial/:id/decide", async (c) => c.json(await pub.decide(uid(c), c.req.param("id"), await body(c))));
  app.post("/api/v1/editorial/:id/correct", async (c) => c.json(await pub.correct(uid(c), c.req.param("id"), await body(c))));
  app.post("/api/v1/editorial/reports/:id/close", async (c) => c.json(await pub.closeReport(uid(c), c.req.param("id"), await body(c))));
  app.put("/api/v1/editorial/editors", async (c) => c.json({ editors: await pub.addEditor(uid(c), (await body(c)).who) }));
  app.delete("/api/v1/editorial/editors/:id", async (c) => c.json({ editors: await pub.removeEditor(uid(c), c.req.param("id")) }));

  // readers
  app.get("/api/v1/public/journeys", async (c) => {
    cdn(c, 120);
    return c.json({ journeys: await pub.publicList(Number(c.req.query("limit") ?? 20), { cc: c.req.query("cc"), city: c.req.query("city") }) });
  });
  app.get("/api/v1/public/journeys/random-day", async (c) => { c.header("Cache-Control", "no-store"); return c.json({ day: await pub.randomPublishedDay() }); });
  app.get("/api/v1/public/journeys/:slug", async (c) => {
    const r = await pub.publicGet(c.req.param("slug"));
    cdn(c, 60, false);   // an unpublished journey must disappear quickly
    return c.json(r);
  });
  app.get("/api/v1/public/journeys/:slug/photos/:photo", async (c) => {
    const p = await pub.publicPhoto(c.req.param("slug"), c.req.param("photo"));
    if (!p) throw new HTTPException(404, { message: "No such photo." });
    return proxyPhoto(c.req.query("thumb") ? p.thumb : p.src);
  });
  app.post("/api/v1/public/journeys/:slug/report", async (c) => {
    const who = security.ipOf((n) => c.req.header(n)) || "unknown";
    return c.json(await pub.report(c.req.param("slug"), (await body(c)).text, who), 201);
  });
  return app;
}
