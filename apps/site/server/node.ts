/**
 * Internet Adventurer outside Vercel: one Node process that serves the API, the built site and the same response
 * headers Vercel would. For a container (Kubernetes on Hetzner or Google, Docker Compose, a plain VM):
 *
 *   node --import tsx server/node.ts        (or the container image: deploy/Containerfile)
 *
 * vercel.json stays the one definition of routing and headers: its rewrites decide what the API answers, its header
 * rules and redirects apply here too, and the Routing Middleware's computed Content-Security-Policy is added to pages,
 * so a self-hosted site behaves exactly like the hosted one. What Vercel provides elsewhere:
 *   Cron     a Kubernetes CronJob (or any timer) calls GET /api/v1/vercel/cron/schedule with "Authorization: Bearer $CRON_SECRET"
 *   Queues   QUEUE_MODE=local: background work runs from the database queue, drained here every few seconds
 *   CDN      the ingress or a CDN in front; assets are content-hashed and sent with long cache lifetimes
 * Probes: GET /healthz (the process is up) and GET /api/v1/health (the database answers too).
 */
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

type Rule = { source: string; destination?: string; permanent?: boolean; headers?: { key: string; value: string }[] };
/** vercel.json's path patterns ("/:section(a|b)/export.:fmt", "/tiles/(.*)") as anchored regular expressions. */
export const pattern = (source: string) => new RegExp(`^${source.replace(/:(\w+)\(/g, "(").replace(/:(\w+)/g, "[^/]+")}$`);

/**
 * The self-hosted site as a Hono app. `root` holds vercel.json and web/dist; `local` drops what plain http on
 * localhost can't use (HSTS, upgrade-insecure-requests), for development and the browser tests.
 */
export async function selfHosted(opts: { root?: string; local?: boolean } = {}) {
  const root = opts.root ?? fileURLToPath(new URL("..", import.meta.url));
  const vercel = JSON.parse(readFileSync(`${root}/vercel.json`, "utf8")) as { rewrites: Rule[]; headers: Rule[]; redirects?: Rule[] };
  const middleware = await import("../middleware.js");
  const { createApp } = await import("./app.js");
  const api = createApp();
  const dist = `${root}/web/dist`;
  const pageMatch = pattern(middleware.config.matcher[0]);
  const toApi = vercel.rewrites.filter((r) => r.destination === "/api/index").map((r) => pattern(r.source));
  const headerRules = vercel.headers.map((h) => ({ re: pattern(h.source), headers: h.headers ?? [] }));
  const tidy = (k: string, v: string) => (opts.local && k.startsWith("Content-Security-Policy") ? v.replace("; upgrade-insecure-requests", "") : v);

  const app = new Hono();
  app.get("/healthz", (c) => c.text("ok"));
  // headers: every matching vercel.json rule (as Vercel applies them), then the computed policy on pages
  app.use("*", async (c, next) => {
    await next();
    if (c.req.path === "/healthz" || c.req.path.startsWith("/_fake")) return;
    for (const r of headerRules) if (r.re.test(c.req.path))
      for (const h of r.headers) { if (opts.local && h.key === "Strict-Transport-Security") continue; c.res.headers.set(h.key, tidy(h.key, h.value)); }
    if (pageMatch.test(c.req.path))
      for (const [k, v] of middleware.default(c.req.raw).headers)
        if (/^(content-security-policy|reporting-endpoints)/.test(k)) c.res.headers.append(k, tidy(k.replace(/(^|-)([a-z])/g, (_m, a, b) => a + b.toUpperCase()), v));
  });
  for (const r of vercel.redirects ?? []) app.get(r.source, (c) => c.redirect(r.destination!, r.permanent ? 308 : 307));
  app.get("/_vercel/*", (c) => c.body("", 200, { "Content-Type": "text/javascript" }));   // Speed Insights exists only on Vercel
  app.all("*", async (c, next) => (toApi.some((re) => re.test(c.req.path)) ? api.fetch(c.req.raw) : next()));
  app.use("/*", serveStatic({ root: dist, dotfiles: true } as any));
  // cleanUrls (a prerendered /community.html answers /community), then the app shell for every other route
  app.get("*", (c) => {
    const p = c.req.path.replace(/\/$/, "");
    if (p && !p.includes("..") && existsSync(`${dist}${p}.html`)) return c.html(readFileSync(`${dist}${p}.html`, "utf8"));
    return c.html(readFileSync(existsSync(`${dist}/app.html`) ? `${dist}/app.html` : `${dist}/index.html`, "utf8"));
  });
  return app;
}

/** Run it: the site on PORT (default 3000), the database queue drained in-process, and a clean stop on SIGTERM. */
async function main() {
  process.env.QUEUE_MODE ??= "local";
  const port = Number(process.env.PORT ?? 3000);
  const app = await selfHosted();
  const { drainLocal } = await import("./sync/queue.js");
  const timer = setInterval(() => void drainLocal().catch((e) => console.error("queue", e)), 5000);
  const server = serve({ fetch: app.fetch, port, hostname: "0.0.0.0" }, () => console.log(`Internet Adventurer on :${port}`));
  for (const sig of ["SIGINT", "SIGTERM"] as const)
    process.on(sig, () => { clearInterval(timer); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 10_000).unref(); });
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
