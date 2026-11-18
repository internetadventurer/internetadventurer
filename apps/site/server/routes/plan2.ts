/**
 * Plan, part two: group trips (proposals, your dates and ticks, read-only links), the planner's ideas and AI draft,
 * your own holidays, and where people from a region go each month.
 */
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import * as gp from "../features/groupplan.js";
import * as hol from "../features/myholidays.js";
import * as seasons from "../features/seasons.js";
import * as ideas from "../features/tripideas.js";
import { cdn } from "./helpers.js";
import type { Env } from "./types.js";

const body = (c: any) => c.req.json().catch(() => ({}));

export function plan2Routes() {
  const app = new Hono<Env>();
  const uid = (c: any) => c.get("user").id as string;

  // ------------------------------------------------------------------------------------------------ group trips
  app.get("/api/v1/plans/:id/propose", async (c) => c.json(await gp.propose(uid(c), c.req.param("id"))));
  app.get("/api/v1/plans/:id/me", async (c) => c.json(await gp.myPrefs(uid(c), c.req.param("id"))));
  app.put("/api/v1/plans/:id/me", async (c) => c.json(await gp.setPrefs(uid(c), c.req.param("id"), await body(c))));
  app.post("/api/v1/plans/:id/link", async (c) => c.json(await gp.makeLink(uid(c), c.req.param("id")), 201));
  app.delete("/api/v1/plans/:id/link", async (c) => c.json(await gp.revokeLinks(uid(c), c.req.param("id"))));
  app.get("/api/v1/public/trip-links/:token", async (c) => {
    c.header("Cache-Control", "private, no-store");
    c.header("X-Robots-Tag", "noindex");
    return c.json(await gp.byLink(c.req.param("token")));
  });

  // ------------------------------------------------------------------------------------- ideas and the AI draft
  app.get("/api/v1/plans/:id/ideas", async (c) => c.json(await ideas.ideas(uid(c), c.req.param("id"))));
  app.post("/api/v1/plans/:id/draft", async (c) => c.json(await ideas.draft(uid(c), c.req.param("id"))));
  app.post("/api/v1/plans/:id/draft/apply", async (c) => c.json(await ideas.applyDraft(uid(c), c.req.param("id"), await body(c))));

  // ------------------------------------------------------------------------------------------- your holidays
  app.get("/api/v1/holidays", async (c) => c.json(await hol.list(uid(c))));
  app.post("/api/v1/holidays", async (c) => c.json(await hol.add(uid(c), await body(c)), 201));
  app.get("/api/v1/holidays/windows", async (c) => c.json(await hol.windows(uid(c))));
  app.delete("/api/v1/holidays/:id", async (c) => c.json(await hol.remove(uid(c), c.req.param("id"))));

  // ---------------------------------------------------------------------------------- where people from X go
  app.get("/api/v1/public/seasons/where", async (c) => {
    const from = String(c.req.query("from") ?? "Europe"), month = Number(c.req.query("month") ?? new Date().getUTCMonth());
    try {
      const r = await seasons.whereFrom(from, Math.trunc(month));
      cdn(c, 900);
      return c.json({ ...r, regions: seasons.HOME_REGIONS });
    } catch (e: any) { if (e?.status === 400) throw new HTTPException(400, { message: e.message }); throw e; }
  });
  return app;
}
