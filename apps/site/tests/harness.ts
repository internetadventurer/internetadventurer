/** The real app against a fake Foursquare over HTTP and a fresh Postgres database per test. */
import pg from "pg";
import { FakeFoursquare } from "./fake-foursquare.js";
import { FAKE_PORT } from "./setup.js";

let migrated = false;

async function freshDatabase() {
  const url = new URL(process.env.DATABASE_URL!);
  const name = url.pathname.slice(1);
  if (!migrated) {
    const admin = new pg.Client({ connectionString: Object.assign(new URL(url), { pathname: "/postgres" }).toString() });
    await admin.connect();
    await admin.query(`drop database if exists ${name} with (force)`);
    await admin.query(`create database ${name}`);
    await admin.end();
    const { runMigrations } = await import("../server/db/migrate.js");
    await runMigrations(url.toString());
    migrated = true;
    return;
  }
  const c = new pg.Client({ connectionString: url.toString() });
  await c.connect();
  const { rows } = await c.query(`select tablename from pg_tables where schemaname = 'public' and tablename not like '\\_\\_%'`);
  await c.query(`truncate ${rows.map((r) => `"${r.tablename}"`).join(", ")} restart identity cascade`);
  await c.end();
}

/** A browser-like client: keeps cookies, never follows redirects. */
class Client {
  cookies = new Map<string, string>();
  private app: { request: (input: string, init?: RequestInit) => Response | Promise<Response> };
  constructor(app: Client["app"]) { this.app = app; }
  async req(path: string, init: RequestInit & { json?: unknown } = {}) {
    const headers = new Headers(init.headers);
    if (this.cookies.size) headers.set("cookie", [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "));
    if (init.json !== undefined) { headers.set("content-type", "application/json"); init.body = JSON.stringify(init.json); }
    headers.set("origin", "http://ia.test");
    const res = await this.app.request(`http://ia.test${path}`, { ...init, headers, redirect: "manual" });
    for (const sc of res.headers.getSetCookie()) {
      const [kv] = sc.split(";"), i = kv.indexOf("=");
      const k = kv.slice(0, i).trim(), v = kv.slice(i + 1);
      if (/max-age=0/i.test(sc) || v === "") this.cookies.delete(k); else this.cookies.set(k, v);
    }
    return res;
  }
  get = (p: string) => this.req(p);
  post = (p: string, json: unknown = {}) => this.req(p, { method: "POST", json });
  async json<T = any>(p: string, init?: RequestInit & { json?: unknown }): Promise<T> {
    const r = await this.req(p, init);
    if (!r.ok) throw new Error(`${p} → ${r.status} ${await r.text()}`);
    return r.json() as Promise<T>;
  }
}

/**
 * The site runs defensible first and members start private; most suites exercise the feature-first paths and public
 * pages too, so by default the harness switches the built feature-first uses on and makes signed-in members public
 * (as an administrator and the members themselves would). tests/switches.test.ts covers the real defaults.
 */
const FEATURE_FIRST = { "features.stored_ratings": true, "features.places_discovery": true, "features.scraped_catalogs": true,
  "features.fsq_friend_graph": true };
export async function harness(opts: { defaults?: boolean; points?: boolean } = {}) {
  await freshDatabase();
  // the suites sign members in through the fake Foursquare, so they allow Foursquare sign-up (off on the real site)
  await (await import("../server/config.js")).save({ "auth.foursquare_signup": true, ...(opts.defaults ? {} : FEATURE_FIRST) });
  const fake = new FakeFoursquare();
  await new Promise<void>((resolve) => {   // fixed port: the app reads the fake's URLs from the environment
    import("@hono/node-server").then(({ serve }) => {
      const server = serve({ fetch: fake.app().fetch, port: FAKE_PORT }, () => resolve());
      (fake as any).server = server;
    });
  });
  fake.url = `http://127.0.0.1:${FAKE_PORT}`;
  const { createApp } = await import("../server/app.js");
  const queue = await import("../server/sync/queue.js");
  await import("../server/sync/worker.js");
  queue.clearLocal();
  // points: true serves the points function too (history, heatmap, exports and compaction, with DuckDB)
  const extra = opts.points ? await import("../server/routes/points-history.js").then((m) => (a: any) => a.route("/", m.pointHistoryRoutes())) : undefined;
  const app = createApp(extra);
  const client = new Client(app);

  const seen = new Set<string>();   // members already made public once (a later switch to private sticks)
  /** Sign in through Better Auth and the fake Foursquare as "owner", "eve" or "max". */
  async function signIn(who = "owner", c = client) {
    c.cookies.clear();
    fake.nextWho = who;
    const start = await c.get("/api/authentication/foursquare");
    const authorize = await fetch(start.headers.get("location")!, { redirect: "manual" });
    const back = new URL(authorize.headers.get("location")!);
    const res = await c.get(`${back.pathname}${back.search}`);
    if (res.status >= 400) throw new Error(`sign-in failed: ${res.status} ${await res.text()}`);
    if (!opts.defaults) {   // members opt in to the community in these suites
      const { db } = await import("../server/db/client.js");
      const { sql } = await import("drizzle-orm");
      const ids = ((await db().execute(sql`select id from "user"`)).rows as { id: string }[]).map((r) => r.id).filter((id) => !seen.has(id));
      for (const id of ids) { seen.add(id); await db().execute(sql`update "user" set is_public = true, show_level = true where id = ${id}`); }
    }
    return res;
  }

  /** Run queued sync deliveries until nothing is due within 15 minutes (retries run, rate-limit pauses wait). */
  const drain = (max = 300) => queue.drainLocal({ within: 900, max });

  // the pool stays open across tests in a file: Better Auth's adapter holds on to it (each file is its own worker)
  const close = () => new Promise((r) => (fake as any).server.close(r));
  return { app, client, fake, signIn, drain, close, newClient: () => new Client(app) };
}
