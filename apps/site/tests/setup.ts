/** Test environment, set before the app is imported: a dedicated Postgres database and the fake Foursquare. */
/** IA_PORT_OFFSET shifts every test port, so several checkouts can run their suites at once. */
export const PORT_OFFSET = Number(process.env.IA_PORT_OFFSET ?? 0);
export const FAKE_PORT = 18555 + PORT_OFFSET;
const fake = `http://127.0.0.1:${FAKE_PORT}`;
Object.assign(process.env, {
  DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgresql://postgres@localhost:5433/ia_test",
  BETTER_AUTH_URL: "http://ia.test",
  BETTER_AUTH_SECRET: "k".repeat(40), CRON_SECRET: "cron-secret", FOURSQUARE_WEBHOOK_SECRET: "push-secret", MAIL_CAPTURE: "1", QUEUE_MODE: "local",
  FOURSQUARE_API_BASE: `${fake}/v2`, FOURSQUARE_AUTH_URL: `${fake}/oauth2/authenticate`, FOURSQUARE_TOKEN_URL: `${fake}/oauth2/access_token`,
  GOOGLE_PLACES_URL: `${fake}/gplaces`, FOURSQUARE_CLIENT_ID: "CID", FOURSQUARE_CLIENT_SECRET: "CSEC",
  FOURSQUARE_PLACES_API_KEY: "PLACES-KEY", FOURSQUARE_PLACES_API_BASE: fake, NPM_REGISTRY_URL: `${fake}/npm`, PYPI_URL: `${fake}/pypi`,
});
delete process.env.VERCEL;
delete process.env.VERCEL_ENV;
// settings live in the database, never the environment: point the open-data services at the fakes for this process only
const { override } = await import("../server/config.js");
const { fakeServices } = await import("./fake-foursquare.js");
for (const [k, v] of Object.entries({ ...fakeServices(fake), "limits.rate_limit_scale": 50 })) override(k, v);
