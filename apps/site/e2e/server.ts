/**
 * The app, the built SPA and a fake Foursquare on one port, for the browser suite.
 *   tsx e2e/server.ts <port>
 * Foursquare's consent screen is replaced by an instant approval for whoever POST /_fake/next-user named ("owner"
 * has a 600-checkin history; "eve" and "max" are new, empty accounts). Email lands in GET /_fake/outbox.
 */
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { existsSync, readFileSync } from "node:fs";
import pg from "pg";
import { FakeFoursquare, PEOPLE } from "../tests/fake-foursquare.js";

const port = Number(process.argv[2] ?? 4173);
const base = `http://127.0.0.1:${port}`;
const dbUrl = process.env.E2E_DATABASE_URL ?? "postgresql://postgres@localhost:5433/ia_e2e";
Object.assign(process.env, {
  DATABASE_URL: dbUrl, BETTER_AUTH_URL: base,
  BETTER_AUTH_SECRET: "e".repeat(40), CRON_SECRET: "e2e-cron", MAIL_CAPTURE: "1", RATE_LIMIT_SCALE: "50", QUEUE_MODE: "local", QUEUE_AUTORUN: "1",
  FOURSQUARE_API_BASE: `${base}/_fake/v2`, FOURSQUARE_AUTH_URL: `${base}/_fake/oauth2/authenticate`,
  FOURSQUARE_TOKEN_URL: `${base}/_fake/oauth2/access_token`, BOUNDARIES_META_URL: `${base}/_fake/gb/{iso3}/ALL/`, OSM_SEARCH_URL: `${base}/_fake/osm/search`, WIKIDATA_SPARQL_URL: `${base}/_fake/wikidata/sparql`,
  OVERPASS_URL: `${base}/_fake/overpass`, NPM_REGISTRY_URL: `${base}/_fake/npm`, PYPI_URL: `${base}/_fake/pypi`,
  FOURSQUARE_CLIENT_ID: "e2e-client", FOURSQUARE_CLIENT_SECRET: "e2e-secret", RESEND_API_KEY: "re_e2e", MAPBOX_TOKEN: "pk.e2e",
});

// a fresh database for every run
const u = new URL(dbUrl), name = u.pathname.slice(1);
const admin = new pg.Client({ connectionString: Object.assign(new URL(u), { pathname: "/postgres" }).toString() });
await admin.connect();
await admin.query(`drop database if exists ${name} with (force)`);
await admin.query(`create database ${name}`);
await admin.end();
const { runMigrations } = await import("../server/db/migrate.js");
await runMigrations(dbUrl);

PEOPLE.eve = { id: "2", firstName: "Eve", lastName: "Explorer", homeCity: "Lisbon", contact: { email: "eve@example.com" } };
PEOPLE.max = { id: "3", firstName: "Max", lastName: "Mapper", homeCity: "Oslo", contact: { email: "max@example.com" } };
const fake = new FakeFoursquare();
fake.url = `${base}/_fake`;
fake.owner = { id: "1", firstName: "Dana", lastName: "Owner", homeCity: "Madrid", contact: { email: "dana@example.com" } };
const fakeApp = fake.app();

const { createApp } = await import("../server/app.js");
const { outbox } = await import("../server/features/mailer.js");
const { recordSyncError } = await import("../server/sync/worker.js");

const app = new Hono();
app.post("/_fake/next-user", async (c) => { fake.nextWho = (await c.req.json()).who; return c.json({ next: fake.nextWho }); });
app.post("/_fake/rate-limit", async (c) => { fake.rateLimit = Number((await c.req.json()).limit); fake.calls = 0; return c.json({ limit: fake.rateLimit }); });
app.post("/_fake/sync-error", async (c) => {
  const b = await c.req.json();
  return c.json({ message: await recordSyncError(b.uid, "step", new Error(b.message ?? "boom")) });
});
app.get("/_fake/outbox", (c) => c.json({ messages: outbox.map((m) => ({ ...m, to: [m.to], from: "Internet Adventurer <hello@internetadventurer.com>" })) }));
// the production response headers, as Vercel sends them: vercel.json's static rules (the baseline policy on pages, deny-all
// on the API and tiles), plus the Routing Middleware's computed policy on page requests, so the browser suite runs under
// both policies at once, like a real browser on the real site
const vercel = JSON.parse(readFileSync("vercel.json", "utf8"));
const middleware = await import("../middleware.ts");
const pageMatch = new RegExp(`^${middleware.config.matcher[0]}$`);
const ruleFor = (path: string) => vercel.headers.find((h: any) => new RegExp(`^${h.source}$`).test(path) && h.headers.some((x: any) => x.key === "Content-Security-Policy"));
const local = (k: string, v: string) => (k.startsWith("Content-Security-Policy") ? v.replace("; upgrade-insecure-requests", "") : v);
app.use("*", async (c, next) => {
  await next();
  if (c.req.path.startsWith("/_fake")) return;
  for (const h of ruleFor(c.req.path)?.headers ?? []) {
    if (h.key === "Strict-Transport-Security") continue;   // plain http on localhost
    c.res.headers.set(h.key, local(h.key, h.value));
  }
  if (pageMatch.test(c.req.path))
    for (const [k, v] of middleware.default(c.req.raw).headers) if (/^(content-security-policy|reporting-endpoints)/.test(k)) c.res.headers.append(k, local(k.replace(/(^|-)([a-z])/g, (_m, a, b) => a + b.toUpperCase()), v));
});
for (const r of vercel.redirects ?? []) app.get(r.source, (c) => c.redirect(r.destination, r.permanent ? 308 : 307));
app.route("/_fake", fakeApp);
app.get("/_vercel/*", (c) => c.body("", 200, { "Content-Type": "text/javascript" }));   // Speed Insights only exists on Vercel
const api = createApp();
const toApi = (c: any) => api.fetch(c.req.raw);
app.all("/api/*", toApi);
app.get("/robots.txt", toApi);   // mirrors the Vercel rewrites
app.on(["GET", "HEAD"], "/tiles/*", toApi);
app.get("/:section{(checkins|top|best|atlas|trips|lists|collections|journeys|story|community|tripplaces|tastes)}/:file{export\\..+}", toApi);
app.use("/*", serveStatic({ root: "./web/dist", dotfiles: true } as any));
// mirrors Vercel's cleanUrls (a prerendered /community.html answers /community), then the app shell for every other route
app.get("*", (c) => {
  const p = c.req.path.replace(/\/$/, "");
  if (p && !p.includes("..") && existsSync(`web/dist${p}.html`)) return c.html(readFileSync(`web/dist${p}.html`, "utf8"));
  return c.html(readFileSync(existsSync("web/dist/app.html") ? "web/dist/app.html" : "web/dist/index.html", "utf8"));
});

serve({ fetch: app.fetch, port, hostname: "127.0.0.1" }, () => console.log(`e2e server on ${base}`));
