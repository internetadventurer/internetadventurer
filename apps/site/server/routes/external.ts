/**
 * The platform's routes.
 * - The external API (/api/external/v1) and its MCP endpoint (/api/external/mcp), built from features/extapi-spec.ts. No
 *   cookies are read there, so any origin may call it; a credential is the only way in to a member's data. Every request
 *   is counted for the developer's analytics (features/extapi.ts record).
 * - OAuth 2.1 (features/oauth.ts): /api/oauth/token and /revoke for apps, /api/v1/oauth/* for the consent screen, and the
 *   discovery documents under /.well-known.
 * - The developer dashboard (/api/v1/developer, signed in), Admin › Developers (/api/v1/admin/developers) and the public
 *   gallery (/api/v1/public/apps).
 */
import { createHash } from "node:crypto";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import * as privacy from "../features/api-privacy.js";
import * as ext from "../features/extapi.js";
import * as oauth from "../features/oauth.js";
import * as hooks from "../features/webhooks.js";
import * as devadmin from "../features/devadmin.js";
import * as x2 from "../features/extapi2.js";
import { MCP_VERSIONS, McpAuth, mcp, openapi, OPS, scopeHelp } from "../features/extapi-spec.js";
import type { Env } from "./types.js";

export function externalRoutes() {
  const app = new Hono<Env>();
  const origin = (c: any) => { const u = new URL(c.req.url); return `${c.req.header("x-forwarded-proto") ?? u.protocol.replace(":", "")}://${c.req.header("x-forwarded-host") ?? c.req.header("host") ?? u.host}`; };
  const cors = async (c: any, next: any) => {
    c.header("Access-Control-Allow-Origin", "*");
    c.header("Access-Control-Allow-Headers", "authorization, content-type, idempotency-key, mcp-protocol-version, mcp-method, mcp-name");
    c.header("Access-Control-Expose-Headers", "ratelimit, ratelimit-policy, retry-after, x-request-id, idempotent-replayed, www-authenticate");
    c.header("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
    c.header("Access-Control-Max-Age", "86400");
    if (c.req.method === "OPTIONS") return c.body(null, 204);
    await next();
    if (!c.res.headers.get("Cache-Control")) c.header("Cache-Control", "private, no-store");
  };
  app.use("/api/external/*", cors);
  app.use("/api/oauth/*", cors);
  app.use("/.well-known/oauth-*", cors);

  app.get("/api/external/v1/openapi.json", (c) => { c.header("Cache-Control", "public, max-age=300"); return c.json(openapi(origin(c))); });
  for (const op of OPS) {
    const path = `/api/external/v1${op.path.replace(/\{(\w+)\}/g, ":$1")}`;
    const handler = async (c: any) => {
      const started = performance.now();
      let who: ext.Caller | null = null, status = op.status ?? 200, error: string | undefined;
      try {
        // the MCP server and API share one resource; RFC 9728 points clients that lack a token at our authorization server
        // this hour's budget on every answer, the IETF RateLimit headers way, so clients can slow down before a 429
        const limits = (r?: ext.Rate) => { if (!r) return;
          c.header("RateLimit-Policy", `"hourly";q=${r.limit};w=3600`); c.header("RateLimit", `"hourly";r=${r.remaining};t=${r.reset}`);
          if (!r.remaining) c.header("Retry-After", String(r.reset)); };
        if (op.scope) {
          try { who = await ext.caller(c.req.header("authorization")); limits(who.rate); }
          catch (e: any) {
            if (e instanceof HTTPException && e.status === 401) c.header("WWW-Authenticate", `Bearer resource_metadata="${origin(c)}/.well-known/oauth-protected-resource"`);
            if (e?.caller) who = { id: e.caller.id, appId: e.caller.app_id } as any;
            limits(e?.rate);
            throw e;
          }
        }
        const sent = op.method === "POST" || op.method === "PATCH" ? await c.req.json().catch(() => ({})) : {};
        const args = { ...c.req.query(), ...c.req.param(), ...sent };
        // the member's privacy view near home (Privacy Center): filtered by default, raw only when they allow it
        if (who?.uid) who.view = await privacy.viewFor(who.uid, typeof args.privacy === "string" ? args.privacy : undefined, false);
        if (!op.scope) c.header("Cache-Control", "public, max-age=300");
        // a write retried with the same Idempotency-Key answers as the first one did, instead of acting twice
        const ikey = op.method === "POST" && who ? c.req.header("idempotency-key") : undefined;
        if (ikey !== undefined && !/^[\x21-\x7e]{1,255}$/.test(ikey)) throw new HTTPException(400, { message: "An Idempotency-Key is 1 to 255 visible ASCII characters (a UUID is ideal)." });
        const print = ikey ? createHash("sha256").update(`${op.id} ${JSON.stringify(args)}`).digest("hex") : "";
        if (ikey) {
          const seen = await ext.replay(who!.id, ikey, print);
          if (seen) { c.header("Idempotent-Replayed", "true"); status = seen.status; return c.json(seen.body, seen.status as any); }
        }
        const out = await op.run(who, args);
        if (ikey) await ext.remember(who!.id, ikey, print, status, out);
        if (op.stream) {
          const iter = out as AsyncIterable<unknown>, enc = new TextEncoder();
          const body = new ReadableStream({ async start(ctl) {
            try { for await (const x of iter) ctl.enqueue(enc.encode(`${JSON.stringify(x)}\n`)); } catch (e: any) { ctl.enqueue(enc.encode(`${JSON.stringify({ error: String(e?.message ?? e) })}\n`)); }
            ctl.close();
          } });
          return new Response(body, { status: 200, headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "private, no-store",
            "content-disposition": `attachment; filename="${op.path.split("/").pop()}"`, "access-control-allow-origin": "*" } });
        }
        return c.json(out, status as any);
      } catch (e: any) {
        status = e instanceof HTTPException ? e.status : 500;
        error = e?.message;
        throw e;
      } finally {
        void ext.record({ appId: who?.appId ?? null, keyId: who?.id ?? null, op: op.id, method: op.method, path: new URL(c.req.url).pathname,
          status, ms: performance.now() - started, error: status >= 400 ? error : undefined });
      }
    };
    if (op.method === "GET") app.get(path, handler); else if (op.method === "POST") app.post(path, handler); else if (op.method === "PATCH") app.patch(path, handler); else app.delete(path, handler);
  }
  // MCP: one JSON-RPC message (or a small batch) per POST; no server-to-client stream
  app.post("/api/external/mcp", async (c) => {
    const body = await c.req.json().catch(() => null);
    // the version header is checked after negotiation (on initialize the client is still asking which version to use)
    const version = c.req.header("mcp-protocol-version"), initializing = !Array.isArray(body) && body?.method === "initialize";
    if (version && !initializing && !MCP_VERSIONS.includes(version))
      return c.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: `Unsupported MCP-Protocol-Version. This server speaks ${MCP_VERSIONS.join(", ")}.` } }, 400);
    const auth = c.req.header("authorization");
    const challenge = (e: McpAuth) => {
      const meta = `resource_metadata="${origin(c)}/.well-known/oauth-protected-resource"`;
      c.header("WWW-Authenticate", e.status === 401 ? `Bearer ${meta}${e.scope ? `, scope="${e.scope}"` : ""}`
        : `Bearer error="insufficient_scope", scope="${e.scope}", ${meta}`);
    };
    if (Array.isArray(body)) {
      if (body.length > 10) return c.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Send at most 10 messages in a batch." } }, 400);
      const out = (await Promise.all(body.map((m) => mcp(m, auth).catch((e) => {
        if (!(e instanceof McpAuth)) throw e;
        return { jsonrpc: "2.0", id: m?.id ?? null, result: { content: [{ type: "text", text: e.message }], isError: true } };
      })))).filter(Boolean);
      return out.length ? c.json(out) : c.body(null, 202);
    }
    try {
      const out = await mcp(body, auth);
      return out ? c.json(out) : c.body(null, 202);
    } catch (e) {
      if (!(e instanceof McpAuth)) throw e;
      challenge(e);
      return c.json({ jsonrpc: "2.0", id: body?.id ?? null, error: { code: -32001, message: e.message } }, e.status);
    }
  });
  app.get("/api/external/mcp", (c) => c.json({ detail: "This MCP server answers POST only (no event stream)." }, 405));

  // ---- OAuth 2.1
  app.get("/.well-known/oauth-authorization-server", (c) => { c.header("Cache-Control", "public, max-age=3600"); return c.json(oauth.metadata(origin(c))); });
  app.get("/.well-known/oauth-protected-resource", (c) => { c.header("Cache-Control", "public, max-age=3600"); return c.json(oauth.resource(origin(c))); });
  app.get("/.well-known/oauth-protected-resource/*", (c) => { c.header("Cache-Control", "public, max-age=3600"); return c.json(oauth.resource(origin(c))); });
  const form = async (c: any): Promise<Record<string, string>> => {
    const type = c.req.header("content-type") ?? "";
    if (type.includes("application/json")) return (await c.req.json().catch(() => ({}))) ?? {};
    return Object.fromEntries(Object.entries(await c.req.parseBody().catch(() => ({}))).map(([k, v]) => [k, String(v)]));
  };
  const oauthErr = (c: any, e: any) => {
    if (e instanceof oauth.OAuthError) return c.json({ error: e.error, error_description: e.description }, e.status);
    throw e;
  };
  app.post("/api/oauth/token", async (c) => {
    c.header("Cache-Control", "no-store");
    try { return c.json(await oauth.token(await form(c), c.req.header("authorization"))); } catch (e) { return oauthErr(c, e); }
  });
  app.post("/api/oauth/revoke", async (c) => {
    try { return c.json(await oauth.revoke(await form(c), c.req.header("authorization"))); } catch (e) { return oauthErr(c, e); }
  });
  const uid = (c: any) => c.get("user").id as string;
  const body = (c: any) => c.req.json().catch(() => ({}));
  // the consent screen (signed in; same-site writes only, like the rest of /api/v1)
  app.get("/api/v1/oauth/authorize", async (c) => { c.header("Cache-Control", "private, no-store"); return c.json(await oauth.describe(uid(c), c.req.query())); });
  app.post("/api/v1/oauth/authorize", async (c) => c.json(await oauth.decide(uid(c), c.req.query(), await body(c))));
  app.get("/api/v1/oauth/connected", async (c) => { c.header("Cache-Control", "private, no-store"); return c.json(await oauth.connected(uid(c))); });
  app.delete("/api/v1/oauth/connected/:id", async (c) => c.json(await oauth.disconnect(uid(c), c.req.param("id"))));
  // changes apps proposed to the member's places and check-ins (Account › Suggestions)
  app.get("/api/v1/proposals", async (c) => { c.header("Cache-Control", "private, no-store"); return c.json(await x2.inbox(uid(c))); });
  app.post("/api/v1/proposals/:id", async (c) => c.json(await x2.decide(uid(c), c.req.param("id"), Boolean((await body(c)).accept))));

  // ---- the developer dashboard (signed in)
  app.get("/api/v1/developer/apps", async (c) => { c.header("Cache-Control", "private, no-store"); return c.json({ ...(await ext.apps(uid(c))), scope_help: scopeHelp(), events: hooks.EVENTS }); });
  app.post("/api/v1/developer/apps", async (c) => c.json(await ext.createApp(uid(c), await body(c)), 201));
  app.put("/api/v1/developer/apps/:id", async (c) => c.json(await ext.updateApp(uid(c), c.req.param("id"), await body(c))));
  app.delete("/api/v1/developer/apps/:id", async (c) => c.json(await ext.removeApp(uid(c), c.req.param("id"))));
  app.post("/api/v1/developer/apps/:id/review", async (c) => c.json(await ext.requestReview(uid(c), c.req.param("id"), false, await body(c))));
  app.delete("/api/v1/developer/apps/:id/review", async (c) => c.json(await ext.requestReview(uid(c), c.req.param("id"), true)));
  app.post("/api/v1/developer/apps/:id/secret", async (c) => c.json(await ext.rotateSecret(uid(c), c.req.param("id"))));
  app.get("/api/v1/developer/apps/:id/usage", async (c) => c.json(await ext.appUsage(uid(c), c.req.param("id"), Number(c.req.query("days") ?? 30))));
  app.post("/api/v1/developer/apps/:id/keys", async (c) => c.json(await ext.createKey(uid(c), c.req.param("id"), await body(c)), 201));
  app.delete("/api/v1/developer/keys/:id", async (c) => c.json(await ext.revokeKey(uid(c), c.req.param("id"))));
  app.get("/api/v1/developer/apps/:id/webhooks", async (c) => c.json(await hooks.list(uid(c), c.req.param("id"))));
  app.post("/api/v1/developer/apps/:id/webhooks", async (c) => c.json(await hooks.create(uid(c), c.req.param("id"), await body(c)), 201));
  app.put("/api/v1/developer/webhooks/:id", async (c) => c.json(await hooks.update(uid(c), c.req.param("id"), await body(c))));
  app.delete("/api/v1/developer/webhooks/:id", async (c) => c.json(await hooks.remove(uid(c), c.req.param("id"))));
  app.post("/api/v1/developer/webhooks/:id/secret", async (c) => c.json(await hooks.rotate(uid(c), c.req.param("id"))));
  app.get("/api/v1/developer/webhooks/:id/secret", async (c) => { c.header("Cache-Control", "private, no-store"); return c.json(await hooks.reveal(uid(c), c.req.param("id"))); });
  app.post("/api/v1/developer/webhooks/:id/test", async (c) => c.json(await hooks.test(uid(c), c.req.param("id"))));
  app.get("/api/v1/developer/webhooks/:id/deliveries", async (c) => c.json(await hooks.deliveries(uid(c), c.req.param("id"))));
  app.post("/api/v1/developer/deliveries/:id/redeliver", async (c) => c.json(await hooks.redeliver(uid(c), c.req.param("id"))));

  // ---- Admin › Developers, and the public gallery
  app.get("/api/v1/admin/developers", async (c) => c.json(await devadmin.overview()));
  app.get("/api/v1/admin/queue", async (c) => { c.header("Cache-Control", "private, no-store"); return c.json(await devadmin.queue()); });
  app.post("/api/v1/admin/developers/:id", async (c) => c.json(await devadmin.act(uid(c), c.req.param("id"), await body(c))));
  app.get("/api/v1/public/apps", async (c) => { c.header("Cache-Control", "public, max-age=0, s-maxage=300"); return c.json(await devadmin.gallery()); });
  return app;
}
