/**
 * Content (features/content.ts): the public files and pages that can be overridden, and Admin › Content.
 *
 * Public: /llms.txt, /humans.txt, /og.png and the icons are answered here (vercel.json rewrites them to the API, and the
 * build leaves them out of the static output so the rewrite wins), the site's pages read their Markdown override from
 * /api/v1/public/content/page/:key, and the logo override is /api/v1/public/content/logo. All are cached briefly at the
 * CDN and carry an ETag, so a change shows within minutes and an unchanged file costs a 304.
 */
import { createHash } from "node:crypto";
import { Hono, type Context } from "hono";
import { HTTPException } from "hono/http-exception";
import * as content from "../features/content.js";
import * as mailer from "../features/mailer.js";
import * as storage from "../features/storage.js";
import { cdn } from "./helpers.js";
import type { Env } from "./types.js";

/** The public files the API serves in place of static ones (vercel.json's rewrites list the same paths). */
const FILES: Record<string, string> = { "/llms.txt": "llms", "/humans.txt": "humans", "/og.png": "og-image", "/favicon.svg": "favicon",
  "/apple-touch-icon.png": "apple-touch-icon", "/icon-192.png": "icon-192", "/icon-512.png": "icon-512", "/icon-maskable-512.png": "icon-maskable-512" };

/** A feature error (status on the Error) as an HTTP error the client can read. */
const http = (e: any): never => {
  if (e instanceof HTTPException) throw e;
  if (e?.status && e.status < 500) throw new HTTPException(e.status, { message: e.message });
  throw e;
};
const run = async <T,>(fn: () => Promise<T> | T) => { try { return await fn(); } catch (e) { return http(e); } };
const by = (c: Context<Env>) => { const u = c.get("user"); return { id: u?.id ?? null, name: u?.name ?? u?.email ?? null }; };

/** Bytes with an ETag; a matching If-None-Match gets 304. */
function serveBytes(c: Context<Env>, f: { bytes: Uint8Array; type: string; etag: string }, cache?: string) {
  if (cache) c.header("Cache-Control", cache);
  c.header("ETag", f.etag);
  if (c.req.header("if-none-match") === f.etag) return c.body(null, 304);
  return c.body(f.bytes as unknown as ArrayBuffer, 200, { "Content-Type": f.type });
}
const IMAGE_CACHE = "public, max-age=3600, s-maxage=600, stale-while-revalidate=86400";

export function contentRoutes() {
  const app = new Hono<Env>();

  // ------------------------------------------------------------------------------------------- public files
  for (const [path, key] of Object.entries(FILES)) {
    app.get(path, async (c) => {
      const it = content.item(key);
      if (it.kind === "image") {
        const f = await content.image(key);
        if (!f) return c.body(null, 404);
        return serveBytes(c, f, IMAGE_CACHE);
      }
      const bytes = new TextEncoder().encode(await content.text(key));
      cdn(c, 300);
      return serveBytes(c, { bytes, type: it.type, etag: `"${createHash("sha256").update(bytes).digest("hex").slice(0, 32)}"` });
    });
  }
  app.get("/api/v1/public/content/logo", async (c) => {
    // only an uploaded logo is served here; the app draws its built-in mark itself
    const f = (await content.logoUrl()) ? await content.image("logo") : null;
    if (!f) throw new HTTPException(404, { message: "The site uses its built-in logo." });
    return serveBytes(c, f, IMAGE_CACHE);
  });
  app.get("/api/v1/public/content/page/:key", async (c) => {
    const o = await run(() => content.pageOverride(c.req.param("key")));
    cdn(c, 60);
    return c.json(o ?? { markdown: null, version: null, updated_at: null });
  });

  // ------------------------------------------------------------------------------------------ Admin › Content
  app.get("/api/v1/admin/content", async (c) => c.json(await content.overview()));
  // the Protomaps planet files in the primary bucket, for the tiles setting's picker (Admin › Settings)
  app.get("/api/v1/admin/content/tiles", async (c) => {
    if (!storage.configured()) return c.json({ configured: false, files: [] });
    try {
      const files = (await storage.list("tiles/")).filter((o) => /\.pmtiles$/.test(o.key)).map((o) => ({ path: `/${o.key}`, bytes: o.size }));
      return c.json({ configured: true, files });
    } catch (e: any) { return c.json({ configured: true, files: [], error: String(e?.message ?? e).slice(0, 200) }); }
  });
  app.get("/api/v1/admin/content/:key", async (c) => c.json(await run(() => content.detail(c.req.param("key")))));
  app.get("/api/v1/admin/content/:key/versions/:v", async (c) => {
    const v = c.req.param("v");
    return c.json(await run(() => content.version(c.req.param("key"), v === "default" ? "default" : Number(v))));
  });
  app.get("/api/v1/admin/content/:key/diff", async (c) =>
    c.json(await run(() => content.compare(c.req.param("key"), c.req.query("from") ?? "default", c.req.query("to") ?? "current"))));
  // an image version (or the default) for the editor's preview; never cached
  app.get("/api/v1/admin/content/:key/file", async (c) => {
    const v = c.req.query("v");
    const f = await run(() => content.image(c.req.param("key"), v === "default" ? "default" : v ? Number(v) : undefined));
    if (!f) throw new HTTPException(404, { message: "The built-in image is part of the app (no file)." });
    return serveBytes(c, f, "private, no-store");
  });
  // the live check while editing: problems as a 400; for email, the message as it would be sent (with sample values)
  app.post("/api/v1/admin/content/:key/check", async (c) => {
    const key = c.req.param("key"), b = await c.req.json().catch(() => ({}));
    const text = await run(() => content.check(key, b.text));
    const it = content.item(key);
    return c.json({ ok: true, preview: it.template ? mailer.render(key, text, it.template.sample) : null });
  });
  app.put("/api/v1/admin/content/:key", async (c) => {
    const b = await c.req.json().catch(() => ({}));
    return c.json(await run(() => content.saveText(c.req.param("key"), b.text, b.reason, by(c))));
  });
  // images arrive as multipart form data (file, reason); app.ts allows up to 2 MB here
  app.post("/api/v1/admin/content/:key/upload", async (c) => {
    const form = await c.req.parseBody().catch(() => ({} as Record<string, unknown>));
    const file = form.file;
    if (!(file instanceof File)) throw new HTTPException(400, { message: "Choose an image file to upload." });
    const bytes = new Uint8Array(await file.arrayBuffer());
    return c.json(await run(() => content.upload(c.req.param("key"), bytes, form.reason, by(c))));
  });
  app.post("/api/v1/admin/content/:key/revert", async (c) => {
    const b = await c.req.json().catch(() => ({}));
    return c.json(await run(() => content.revert(c.req.param("key"), b.version, b.reason, by(c))));
  });
  app.post("/api/v1/admin/content/:key/reset", async (c) => {
    const b = await c.req.json().catch(() => ({}));
    return c.json(await run(() => content.reset(c.req.param("key"), b.reason, by(c))));
  });
  return app;
}
