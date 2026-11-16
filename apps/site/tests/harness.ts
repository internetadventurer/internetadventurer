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

export async function harness() {
  await freshDatabase();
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
  const app = createApp();
  const client = new Client(app);

  /** Sign in through Better Auth and the fake Foursquare as "owner", "eve" or "max". */
  async function signIn(who = "owner", c = client) {
    c.cookies.clear();
    fake.nextWho = who;
    const start = await c.get("/api/authentication/foursquare");
    const authorize = await fetch(start.headers.get("location")!, { redirect: "manual" });
    const back = new URL(authorize.headers.get("location")!);
    const res = await c.get(`${back.pathname}${back.search}`);
    if (res.status >= 400) throw new Error(`sign-in failed: ${res.status} ${await res.text()}`);
    return res;
  }

  /** Run queued sync deliveries until nothing is due within 15 minutes (retries run, rate-limit pauses wait). */
  const drain = (max = 300) => queue.drainLocal({ within: 900, max });

  // the pool stays open across tests in a file: Better Auth's adapter holds on to it (each file is its own worker)
  const close = () => new Promise((r) => (fake as any).server.close(r));
  return { app, client, fake, signIn, drain, close, newClient: () => new Client(app) };
}
