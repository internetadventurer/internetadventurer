/** Safety: the emergency circle, plans, SOS, the last-seen page (for that circle, or through an alert link) and reports. */
import { Hono } from "hono";
import * as safety from "../features/safety.js";
import type { Env } from "./types.js";

const body = (c: any) => c.req.json().catch(() => ({}));

export function safetyRoutes() {
  const app = new Hono<Env>();
  const uid = (c: any) => c.get("user").id as string;
  const fresh = (c: any) => c.header("Cache-Control", "private, no-store");

  app.get("/api/v1/safety", async (c) => { fresh(c); return c.json(await safety.status(uid(c))); });
  app.post("/api/v1/safety/setup", async (c) => c.json(await safety.setup(uid(c))));
  app.post("/api/v1/safety/plans", async (c) => c.json(await safety.plan(uid(c), await body(c)), 201));
  app.post("/api/v1/safety/plans/:id/safe", async (c) => c.json(await safety.safe(uid(c), c.req.param("id"))));
  app.post("/api/v1/safety/plans/:id/cancel", async (c) => c.json(await safety.cancel(uid(c), c.req.param("id"))));
  app.post("/api/v1/safety/sos", async (c) => {
    if ((await body(c)).confirm !== true) return c.json({ detail: "Send confirm: true to alert your emergency circle." }, 400);
    return c.json(await safety.sos(uid(c)));
  });
  app.delete("/api/v1/safety/links/:id", async (c) => c.json(await safety.revokeLink(uid(c), c.req.param("id"))));
  app.get("/api/v1/safety/people/:handle", async (c) => { fresh(c); return c.json(await safety.viewAsMember(uid(c), c.req.param("handle"))); });
  app.post("/api/v1/safety/people/:handle/reports", async (c) => c.json(await safety.report(uid(c), c.req.param("handle"), await body(c)), 201));
  // an alert link works without signing in; a signed-in viewer is recorded by name
  app.get("/api/v1/public/seen/:token", async (c) => {
    fresh(c); c.header("X-Robots-Tag", "noindex");
    return c.json(await safety.viewByLink(c.req.param("token"), (c.get("maybeUser") as any)?.id ?? null));
  });
  return app;
}
