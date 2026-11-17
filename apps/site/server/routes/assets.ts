/**
 * Two things browsers fetch from us that aren't pages or the API proper:
 *   /tiles/<file>.pmtiles   self-hosted map tiles, streamed from R2 with HTTP range requests, so the map is served from
 *                           internetadventurer.com itself (no tiles host to allow in the Content-Security-Policy, no
 *                           public bucket, no DNS change). The tiles path setting (/tiles/planet.pmtiles) switches it on.
 *   /api/v1/security/csp    Content-Security-Policy violation reports (both the Reporting API and the older report-uri
 *                           format), sampled into the security log so Admin › Security shows what a policy blocks.
 */
import { Hono } from "hono";
import * as storage from "../features/storage.js";
import * as security from "../features/security.js";
import { count } from "../features/costs.js";
import type { Env } from "./types.js";

const FILE = /^[A-Za-z0-9._-]{1,80}\.pmtiles$/;
const KEEP = ["content-type", "content-length", "content-range", "accept-ranges", "etag", "last-modified"];
const seen = new Map<string, number>();   // one log entry per kind, directive and host per hour per server

export function assetRoutes() {
  const app = new Hono<Env>();

  app.on(["GET", "HEAD"], "/tiles/:file", async (c) => {
    const file = c.req.param("file");
    if (!FILE.test(file) || !storage.configured()) return c.json({ detail: "Not Found" }, 404);
    // a whole planet in one request would run until the function stops: map clients always ask for byte ranges
    if (c.req.method === "GET" && !/^bytes=\d+-\d*$/.test(c.req.header("range") ?? ""))
      return c.json({ detail: "Ask for a byte range (HTTP Range), as map clients do." }, 416);
    const r = await storage.tilesFetch(file, c.req.raw.headers);
    if (r.status === 404) return c.json({ detail: "Not Found" }, 404);
    const headers = new Headers();
    for (const h of KEEP) { const v = r.headers.get(h); if (v) headers.set(h, v); }
    headers.set("content-type", "application/vnd.pmtiles");
    headers.set("cache-control", "public, max-age=86400");   // the planet changes monthly; the ETag catches a new one
    headers.set("cross-origin-resource-policy", "same-origin");
    count("tile_requests"); count("tile_bytes", Number(r.headers.get("content-length") ?? 0));
    return new Response(c.req.method === "HEAD" ? null : r.body, { status: r.status, headers });
  });

  app.post("/api/v1/security/csp", async (c) => {
    const text = (await c.req.text().catch(() => "")).slice(0, 64_000);
    let reports: any[] = [];
    try { const j = JSON.parse(text); reports = Array.isArray(j) ? j.map((r) => r?.body ?? r) : [j?.["csp-report"] ?? j]; } catch { return c.body(null, 204); }
    const hour = Math.floor(Date.now() / 3600_000);
    for (const r of reports.slice(0, 20)) {
      const directive = String(r?.effectiveDirective ?? r?.["effective-directive"] ?? r?.violatedDirective ?? r?.["violated-directive"] ?? "?").split(" ")[0];
      const blocked = String(r?.blockedURL ?? r?.["blocked-uri"] ?? "?");
      let host = blocked;
      try { host = new URL(blocked).origin; } catch { /* inline, eval, data: … */ }
      const kind = (r?.disposition ?? (r?.["disposition"] ?? "enforce")) === "report" ? "csp_report_only" : "csp_violation";
      const page = String(r?.documentURL ?? r?.["document-uri"] ?? "");
      const key = `${kind}|${directive}|${host}|${hour}`;
      if (seen.has(key)) continue;
      seen.set(key, hour);
      if (seen.size > 2000) seen.clear();
      let path: string | null = null;
      try { path = new URL(page).pathname; } catch { path = null; }
      await security.event(kind, security.ipOf((n) => c.req.header(n)), c.get("maybeUser")?.id ?? null, path, `${directive} ${host}`);
    }
    return c.body(null, 204);
  });
  return app;
}
