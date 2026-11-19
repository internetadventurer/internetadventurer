/** Admin › KPIs: the product's KPIs, the privacy incident log, and accuracy audits on the administrator's own data.
 * Under /api/v1/admin/, so only the administrator reaches them. */
import { Hono } from "hono";
import * as kpis from "../features/kpis.js";
import type { Env } from "./types.js";

const body = (c: any) => c.req.json().catch(() => ({}));

export function kpiRoutes() {
  const app = new Hono<Env>();
  const uid = (c: any) => c.get("user").id as string;
  app.get("/api/v1/admin/kpis", async (c) => c.json({ ...(await kpis.report(c.req.query("fresh") === "1")), incidents: await kpis.incidents() }));
  app.post("/api/v1/admin/kpis/incidents", async (c) => c.json({ incidents: await kpis.addIncident(uid(c), await body(c)) }, 201));
  app.post("/api/v1/admin/kpis/incidents/:id/fixed", async (c) => c.json({ incidents: await kpis.fixIncident(c.req.param("id"), await body(c)) }));
  app.get("/api/v1/admin/kpis/audit/:kind", async (c) => c.json(await kpis.auditSample(uid(c), c.req.param("kind"))));
  app.post("/api/v1/admin/kpis/audit", async (c) => c.json(await kpis.auditAnswer(uid(c), await body(c))));
  return app;
}
