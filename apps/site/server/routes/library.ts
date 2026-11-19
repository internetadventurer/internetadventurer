/** The photo library: every photo of a member's with its place, date, kind and source; labels; AI labels on request. */
import { Hono } from "hono";
import * as library from "../features/library.js";
import type { Env } from "./types.js";

const body = (c: any) => c.req.json().catch(() => ({}));

export function libraryRoutes() {
  const app = new Hono<Env>();
  const uid = (c: any) => c.get("user").id as string;
  app.get("/api/v1/library", async (c) => {
    c.header("Cache-Control", "private, no-store");
    const y = Number(c.req.query("year"));
    return c.json(await library.library(uid(c), { year: Number.isInteger(y) && y > 1990 ? y : undefined, kind: c.req.query("kind") || undefined,
      source: c.req.query("source") || undefined, unlabelled: c.req.query("unlabelled") === "1" }));
  });
  app.put("/api/v1/library/label", async (c) => { const b = await body(c); return c.json(await library.label(uid(c), String(b.key ?? ""), b.kind ?? null)); });
  app.post("/api/v1/library/ai-label", async (c) => c.json(await library.aiLabel(uid(c), (await body(c)).keys)));
  return app;
}
