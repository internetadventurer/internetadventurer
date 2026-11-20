/** The external API (/api/external/v1) and its MCP endpoint (/api/external/mcp), both built from features/extapi-spec.ts.
 * No cookies are read here, so any origin may call it; a credential is the only way in to a member's data. Apps and
 * credentials are managed, signed in, under /api/v1/developer. */
import { Hono } from "hono";
import * as ext from "../features/extapi.js";
import { mcp, openapi, OPS, scopeHelp } from "../features/extapi-spec.js";
import type { Env } from "./types.js";

export function externalRoutes() {
  const app = new Hono<Env>();
  app.use("/api/external/*", async (c, next) => {
    c.header("Access-Control-Allow-Origin", "*");
    c.header("Access-Control-Allow-Headers", "authorization, content-type, mcp-protocol-version");
    c.header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    c.header("Access-Control-Max-Age", "86400");
    if (c.req.method === "OPTIONS") return c.body(null, 204);
    await next();
    if (!c.res.headers.get("Cache-Control")) c.header("Cache-Control", "private, no-store");
  });
  const origin = (c: any) => { const u = new URL(c.req.url); return `${c.req.header("x-forwarded-proto") ?? u.protocol.replace(":", "")}://${c.req.header("x-forwarded-host") ?? c.req.header("host") ?? u.host}`; };
  app.get("/api/external/v1/openapi.json", (c) => { c.header("Cache-Control", "public, max-age=300"); return c.json(openapi(origin(c))); });
  for (const op of OPS) {
    const path = `/api/external/v1${op.path.replace(/\{(\w+)\}/g, ":$1")}`;
    const handler = async (c: any) => {
      const who = op.scope ? await ext.caller(c.req.header("authorization")) : null;
      const args = { ...c.req.query(), ...c.req.param(), ...(op.method === "POST" ? await c.req.json().catch(() => ({})) : {}) };
      if (!op.scope) c.header("Cache-Control", "public, max-age=300");
      return c.json(await op.run(who, args), (op.status ?? 200) as any);
    };
    if (op.method === "GET") app.get(path, handler); else if (op.method === "POST") app.post(path, handler); else app.delete(path, handler);
  }
  // MCP: one JSON-RPC message (or a batch) per POST; no server-to-client stream
  app.post("/api/external/mcp", async (c) => {
    const body = await c.req.json().catch(() => null);
    const auth = c.req.header("authorization");
    if (Array.isArray(body)) { const out = (await Promise.all(body.map((m) => mcp(m, auth)))).filter(Boolean); return out.length ? c.json(out) : c.body(null, 202); }
    const out = await mcp(body, auth);
    return out ? c.json(out) : c.body(null, 202);
  });
  app.get("/api/external/mcp", (c) => c.json({ detail: "This MCP server answers POST only (no event stream)." }, 405));

  // the developer portal's own calls (signed in)
  const uid = (c: any) => c.get("user").id as string;
  const body = (c: any) => c.req.json().catch(() => ({}));
  app.get("/api/v1/developer/apps", async (c) => { c.header("Cache-Control", "private, no-store"); return c.json({ ...(await ext.apps(uid(c))), scope_help: scopeHelp() }); });
  app.post("/api/v1/developer/apps", async (c) => c.json(await ext.createApp(uid(c), await body(c)), 201));
  app.put("/api/v1/developer/apps/:id", async (c) => c.json(await ext.updateApp(uid(c), c.req.param("id"), await body(c))));
  app.delete("/api/v1/developer/apps/:id", async (c) => c.json(await ext.removeApp(uid(c), c.req.param("id"))));
  app.post("/api/v1/developer/apps/:id/keys", async (c) => c.json(await ext.createKey(uid(c), c.req.param("id"), await body(c)), 201));
  app.delete("/api/v1/developer/keys/:id", async (c) => c.json(await ext.revokeKey(uid(c), c.req.param("id"))));
  return app;
}
