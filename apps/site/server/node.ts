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
  // one process serves everything here, the points function's DuckDB routes included
  const { pointHistoryRoutes } = await import("./routes/points-history.js");
  const api = createApp((a) => a.route("/", pointHistoryRoutes()));
  const dist = `${root}/web/dist`;
  const pageMatch = pattern(middleware.config.matcher[0]);
  const toApi = vercel.rewrites.filter((r) => r.destination === "/api/index" || r.destination === "/api/v1/points").map((r) => pattern(r.source));
  const headerRules = vercel.headers.map((h) => ({ re: pattern(h.source), headers: h.headers ?? [] }));
  const tidy = (k: string, v: string) => (opts.local && k.startsWith("Content-Security-Policy") ? v.replace("; upgrade-insecure-requests", "") : v);

  const app = new Hono();
  app.get("/healthz", (c) => c.text("ok"));
  // pages run the routing middleware first, as on Vercel: it may answer (a redirect while the site is disabled) or rewrite
  // (/ to off.html); then every matching vercel.json header rule, then the computed policy on pages
  app.use("*", async (c, next) => {
    if (c.req.path === "/healthz" || c.req.path.startsWith("/_fake")) return next();
    const mw = pageMatch.test(c.req.path) ? await middleware.default(c.req.raw) : null;
    if (mw && mw.status >= 300 && mw.status < 400) return new Response(null, { status: mw.status, headers: mw.headers });
    const to = mw?.headers.get("x-middleware-rewrite");
    if (to) {
      const file = `${dist}${new URL(to).pathname}`;
      c.res = new Response(existsSync(file) ? readFileSync(file, "utf8") : "", { headers: { "Content-Type": "text/html; charset=utf-8" } });
    } else await next();
    for (const r of headerRules) if (r.re.test(c.req.path))
      for (const h of r.headers) { if (opts.local && h.key === "Strict-Transport-Security") continue; c.res.headers.set(h.key, tidy(h.key, h.value)); }
    if (mw) for (const [k, v] of mw.headers) {
      if (/^(content-security-policy|reporting-endpoints)/.test(k)) c.res.headers.append(k, tidy(k.replace(/(^|-)([a-z])/g, (_m: string, a: string, b: string) => a + b.toUpperCase()), v));
      else if (/^(cache-control|x-robots-tag|x-ia-answered-by)$/.test(k) && to) c.res.headers.set(k, v);
    }
  });
  // as on Vercel: ":name" in the destination takes the source's value, and the query string carries over
  for (const r of vercel.redirects ?? []) app.get(r.source, (c) => {
    const to = r.destination!.replace(/:(\w+)/g, (_, k) => encodeURIComponent(c.req.param(k) ?? ""));
    const q = new URL(c.req.url).search;
    return c.redirect(to + (q && !to.includes("?") ? q : ""), r.permanent ? 308 : 307);
  });
  app.get("/_vercel/*", (c) => c.body("", 200, { "Content-Type": "text/javascript" }));   // Speed Insights exists only on Vercel
  app.all("*", async (c, next) => (toApi.some((re) => re.test(c.req.path)) ? api.fetch(c.req.raw) : next()));
  app.use("/*", serveStatic({ root: dist, dotfiles: true } as any));
  // cleanUrls (a prerendered /community.html answers /community), then the app shell for every page address; a missing
  // file (anything the shell rewrite leaves out, like /assets/…) gets 404.html, as on Vercel
  const shell = pattern(vercel.rewrites.find((r) => r.destination === "/app.html")!.source);
  const page = (name: string) => (existsSync(`${dist}/${name}`) ? readFileSync(`${dist}/${name}`, "utf8") : null);
  app.get("*", (c) => {
    const p = c.req.path.replace(/\/$/, "");
    if (p && !p.includes("..") && existsSync(`${dist}${p}.html`)) return c.html(readFileSync(`${dist}${p}.html`, "utf8"));
    if (!shell.test(c.req.path)) return c.html(page("404.html") ?? "Not found", 404);
    return c.html(page("app.html") ?? page("index.html")!);
  });
  // a crash outside the API (which answers its own errors) gets 500.html with Vercel's tokens filled in, as Vercel does
  app.onError((err, c) => {
    const ref = crypto.randomUUID();
    console.error(`[${ref}] ${c.req.method} ${c.req.path}`, err);
    const html = (page("500.html") ?? "Something went wrong. Reference ::vercel:REQUEST_ID::")
      .replaceAll("::vercel:REQUEST_ID::", ref).replaceAll("::vercel:ERROR_CODE::", "INTERNAL_SERVER_ERROR");
    return c.html(html, 500);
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
