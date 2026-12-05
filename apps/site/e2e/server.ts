/**
 * The app, the built SPA and a fake Foursquare on one port, for the browser suite.
 *   tsx e2e/server.ts <port>
 * Foursquare's consent screen is replaced by an instant approval for whoever POST /_fake/next-user named ("owner"
 * has a 600-checkin history; "eve" and "max" are new, empty accounts). Email lands in GET /_fake/outbox.
 */
import { serve } from "@hono/node-server";

// local development: outbound addresses may be the stand-ins on localhost (security/outbound.ts is strict otherwise)
process.env.NODE_ENV ??= "development";
import { Hono } from "hono";
import pg from "pg";
import { FakeFoursquare, PEOPLE, fakeServices } from "../tests/fake-foursquare.js";

const port = Number(process.argv[2] ?? 4173);
const base = `http://127.0.0.1:${port}`;
const dbUrl = process.env.E2E_DATABASE_URL ?? "postgresql://postgres@localhost:5433/ia_e2e";
Object.assign(process.env, {
  DATABASE_URL: dbUrl, BETTER_AUTH_URL: base,
  BETTER_AUTH_SECRET: "e".repeat(40), CRON_SECRET: "e2e-cron", MAIL_CAPTURE: "1", QUEUE_MODE: "local", QUEUE_AUTORUN: "1",
  FOURSQUARE_API_BASE: `${base}/_fake/v2`, FOURSQUARE_AUTH_URL: `${base}/_fake/oauth2/authenticate`,
  FOURSQUARE_TOKEN_URL: `${base}/_fake/oauth2/access_token`, NPM_REGISTRY_URL: `${base}/_fake/npm`, PYPI_URL: `${base}/_fake/pypi`,
  FOURSQUARE_CLIENT_ID: "e2e-client", FOURSQUARE_CLIENT_SECRET: "e2e-secret", RESEND_API_KEY: "re_e2e", MAPBOX_PUBLIC_TOKEN: "pk.e2e",
  PHOTOS_ALLOW_PRIVATE: "1",   // the stand-in photo library below runs on this machine
});

// a Strava app (the stand-in below), so members can link Strava in the journeys
Object.assign(process.env, { STRAVA_CLIENT_ID: "e2e-strava", STRAVA_CLIENT_SECRET: "e2e-strava-secret" });

// settings live in the database, never the environment: the open-data services point at the fakes for this process only
const { override } = await import("../server/config.js");
for (const [k, v] of Object.entries({ ...fakeServices(`${base}/_fake`), "limits.rate_limit_scale": 50, "auth.foursquare_signup": true })) override(k, v);   // fake members arrive through the fake Foursquare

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
// DEMO_CHECKINS makes a heavier owner (the default is 600), to measure the site the way a decades-long member uses it
const fake = new FakeFoursquare(Number(process.env.DEMO_CHECKINS ?? 600));
fake.url = `${base}/_fake`;
fake.owner = { id: "1", firstName: "Dana", lastName: "Owner", homeCity: "Madrid", contact: { email: "dana@example.com" } };
const fakeApp = fake.app();

const { outbox } = await import("../server/features/mailer.js");
const { recordSyncError } = await import("../server/sync/worker.js");
const { selfHosted } = await import("../server/node.js");

// the fakes first, then the self-hosted site exactly as a container runs it (server/node.ts: vercel.json's rewrites,
// header rules and redirects, plus the Routing Middleware's computed policy), so the browser suite runs under both
// policies at once, like a real browser on the real site
const app = new Hono();
app.post("/_fake/next-user", async (c) => {
  const b = await c.req.json();
  fake.nextWho = b.who;
  if (b.refused) fake.refused.add(b.who); else fake.refused.delete(b.who);   // Foursquare refusing this account's token
  return c.json({ next: fake.nextWho });
});
// a stand-in Immich library
app.get("/_fake/immich/api/users/me", (c) => (c.req.header("x-api-key") === "e2e-immich-key" ? c.json({ id: "u1" }) : c.json({}, 401)));
app.post("/_fake/immich/api/search/metadata", (c) => c.json({ assets: { nextPage: null, items: [
  { id: "img1", localDateTime: new Date(Date.now() - 3600_000).toISOString(), exifInfo: { latitude: 41.4036, longitude: 2.1744, city: "Barcelona" } }] } }));
app.get("/_fake/immich/api/assets/:id/thumbnail", () => new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), { headers: { "content-type": "image/jpeg" } }));
app.post("/_fake/rate-limit", async (c) => { fake.rateLimit = Number((await c.req.json()).limit); fake.calls = 0; return c.json({ limit: fake.rateLimit }); });
app.post("/_fake/sync-error", async (c) => {
  const b = await c.req.json();
  return c.json({ message: await recordSyncError(b.uid, "step", new Error(b.message ?? "boom")) });
});
app.get("/_fake/outbox", (c) => c.json({ messages: outbox.map((m) => ({ ...m, to: [m.to], from: "Internet Adventurer <help@internetadventurer.com>" })) }));
// a stand-in Strava (sign-in and API)
const { FakeStrava } = await import("../tests/fake-strava.js");
override("services.strava_oauth", `${base}/_fake/strava/oauth`);
override("services.strava_api", `${base}/_fake/strava/api/v3`);
app.route("/_fake/strava", new FakeStrava().app());
app.route("/_fake", fakeApp);
app.route("/", await selfHosted({ root: process.cwd(), local: true }));

serve({ fetch: app.fetch, port, hostname: "127.0.0.1" }, () => console.log(`e2e server on ${base}`));
