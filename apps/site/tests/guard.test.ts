/** The guard rails: cost modes (threshold, forecast, spikes, bursts), offline mode, ops tokens, data freshness and `ia`. */
import { spawnSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
let costs: typeof import("../server/features/costs.js");
let offline: typeof import("../server/features/offline.js");
const db = async () => ({ ...(await import("../server/db/client.js")), ...(await import("drizzle-orm")) });

beforeAll(async () => {
  h = await harness();
  costs = await import("../server/features/costs.js");
  offline = await import("../server/features/offline.js");
  await h.signIn("owner");
  await h.client.post("/api/v1/sync/restart");
  await h.drain();
  // no plan fees, so the totals below depend only on the metered usage each test sets (not on the day of the month)
  await h.client.json("/api/v1/admin/costs", { method: "POST", json: { budget: 50, threshold: 35, fixed: Object.fromEntries(ZERO) } });
});
const ZERO = ["vercel", "neon", "cloudflare", "resend", "firecrawl", "mapbox", "foursquare", "domain"].map((p) => [p, 0]);
afterAll(async () => { offline.reset(); costs.forgetMode(); await h.close(); });

const usage = async (metric: string, n: number) => {
  const { db: d, sql } = await db();
  await d().execute(sql`insert into usage_daily(day, metric, n) values (${new Date().toISOString().slice(0, 10)}, ${metric}, ${n})
    on conflict (day, metric) do update set n = excluded.n`);
  costs.forgetMode();
};

describe("cost guard", () => {
  it("breaks spend down by provider with a forecast, and trips low cost at the threshold, then minimal at the budget", async () => {
    let c = await h.client.json("/api/v1/admin/costs");
    expect(c.spend.providers.map((p: any) => p.id)).toEqual(expect.arrayContaining(["vercel", "neon", "cloudflare", "resend", "firecrawl", "mapbox", "foursquare", "domain"]));
    expect(c.spend.forecast).toMatchObject({ next_month: expect.any(Number), next_12_months: expect.any(Number) });
    expect(c.mode).toBe("normal");
    await usage("firecrawl_credits", 7000);                       // ≈ $37 > $35 threshold
    c = await h.client.json("/api/v1/admin/costs");
    expect(c).toMatchObject({ mode: "low", trigger: expect.stringMatching(/threshold|forecast/) });
    expect((await h.newClient().json("/api/v1/public/config")).mode).toBe("low");
    await usage("firecrawl_credits", 12000);                      // ≈ $64 > $50 budget
    expect((await h.client.json("/api/v1/admin/costs")).mode).toBe("minimal");
    await usage("firecrawl_credits", 0);
    expect((await h.client.json("/api/v1/admin/costs")).mode).toBe("normal");
  });

  it("trips low cost on the forecast alone, and on the administrator's word at once", async () => {
    // a threshold out of reach, and a budget between spend so far and the month-end forecast (a $100 plan, prorated)
    let c = await h.client.json("/api/v1/admin/costs", { method: "POST", json: { fixed: { neon: 100 } } });
    if (c.spend.day < c.spend.days) {
      const budget = Math.round((c.spend.total + c.spend.projected) / 2);
      c = await h.client.json("/api/v1/admin/costs", { method: "POST", json: { threshold: 1000, budget } });
      expect(c).toMatchObject({ mode: "low", trigger: "forecast" });
      expect(c.why).toMatch(/on pace/);
    }
    c = await h.client.json("/api/v1/admin/costs", { method: "POST", json: { threshold: 35, budget: 50, fixed: { neon: 0 } } });
    expect(c.mode).toBe("normal");
    c = await h.client.json("/api/v1/admin/costs", { method: "POST", json: { mode: "low" } });
    expect(c).toMatchObject({ mode: "low", trigger: "manual" });
    c = await h.client.json("/api/v1/admin/costs", { method: "POST", json: { mode: "bogus" } });   // unknown modes are ignored
    expect(c.settings.mode).toBe("low");
    await h.client.json("/api/v1/admin/costs", { method: "POST", json: { mode: "auto" } });
  });

  it("holds low cost for six hours after a traffic spike, and on a burst on one server", async () => {
    const { db: d, sql } = await db();
    const hour = (ago: number) => new Date(Date.now() - ago * 3600_000).toISOString().slice(0, 13);
    for (let i = 2; i < 30; i++) await d().execute(sql`insert into usage_hourly(hour, metric, n) values (${hour(i)}, 'requests', 300) on conflict do nothing`);
    await d().execute(sql`insert into usage_hourly(hour, metric, n) values (${hour(1)}, 'requests', 30000), (${hour(0)}, 'requests', 30000)
      on conflict (hour, metric) do update set n = excluded.n`);
    costs.forgetMode();
    let c = await h.client.json("/api/v1/admin/costs");
    expect(c).toMatchObject({ mode: "low", trigger: "spike" });
    expect(c.why).toMatch(/weekly average/);
    await d().execute(sql`delete from usage_hourly`);
    costs.forgetMode();
    expect((await h.client.json("/api/v1/admin/costs")).trigger).toBe("spike");                     // held
    c = await h.client.json("/api/v1/admin/costs", { method: "POST", json: { clear_spike: true } });
    expect(c.mode).toBe("normal");
    // a burst on this server: no database round trip needed
    for (let i = 0; i < costs.burstPerMinute(); i++) costs.count("requests");
    const m = await costs.mode();
    expect(m).toMatchObject({ mode: "low", trigger: "spike" });
    await h.client.json("/api/v1/admin/costs", { method: "POST", json: { clear_spike: true } });
    costs.forgetMode();
  });
});

describe("offline mode", () => {
  it("serves saved reads, keeps the member signed in and refuses writes while the database is down", async () => {
    offline.reset();
    const fresh = await h.client.json("/api/v1/story");                 // served live and saved
    await new Promise((r) => setTimeout(r, 50));
    expect(h.client.cookies.has("ia_offline")).toBe(true);
    offline.markDown();
    const r = await h.client.get("/api/v1/story");
    expect(r.status).toBe(200);
    expect(r.headers.get("X-IA-Offline")).toBeTruthy();
    expect(await r.json()).toEqual(fresh);
    const s = await h.client.json("/api/v1/session");
    expect(s).toMatchObject({ user: { id: expect.any(String) }, offline: { offline: true } });
    const w = await h.client.post("/api/v1/sync/restart");
    expect(w.status).toBe(503);
    expect((await w.json()).detail).toMatch(/offline mode/);
    const stranger = await h.newClient().get("/api/v1/story");          // no identity: still asked to sign in
    expect(stranger.status).toBe(401);
    offline.reset();
    expect((await h.client.get("/api/v1/story")).headers.get("X-IA-Offline")).toBeNull();
  });

  it("tells database outages from other failures", () => {
    expect(offline.isDbError(Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:5432"), { code: "ECONNREFUSED" }))).toBe(true);
    expect(offline.isDbError(Object.assign(new Error("terminating connection due to administrator command"), { code: "57P01" }))).toBe(true);
    expect(offline.isDbError(Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNRESET" } }))).toBe(false);   // another service
    expect(offline.isDbError(new Error("Neon unreachable"))).toBe(false);
  });
});

describe("ops tokens and data freshness", () => {
  it("lets the ia CLI act as the administrator on the admin API only, until revoked", async () => {
    const t = await h.client.json("/api/v1/admin/tokens", { method: "POST", json: { name: "laptop" } });
    expect(t.token).toMatch(/^ia_/);
    expect(JSON.stringify(await h.client.json("/api/v1/admin/tokens"))).not.toContain(t.token);   // only a hash is kept
    const cli = h.newClient();
    const auth = { headers: { Authorization: `Bearer ${t.token}` } };
    expect((await cli.req("/api/v1/admin/costs", auth)).status).toBe(200);
    expect((await cli.req("/api/v1/story", auth)).status).toBe(401);                                 // not a session
    expect((await cli.req("/api/v1/admin/costs", { headers: { Authorization: "Bearer ia_not-a-real-token-at-all" } })).status).toBe(401);
    await h.client.json(`/api/v1/admin/tokens/${t.id}/revoke`, { method: "POST" });
    expect((await cli.req("/api/v1/admin/costs", auth)).status).toBe(401);
  });

  it("lists everything we depend on with its freshness, and refreshes what can be", async () => {
    const d = await h.client.json("/api/v1/admin/data");
    const ids = d.items.map((i: any) => i.id);
    expect(ids).toEqual(expect.arrayContaining(["admin1", "countries", "globe", "collections", "wikidata", "nominatim", "open", "tiles", "backups", "offline", "foursquare"]));
    expect(d.items.find((i: any) => i.id === "admin1")).toMatchObject({ group: "bundled", status: expect.stringMatching(/fresh|due|stale/) });
    const r = await h.client.json("/api/v1/admin/data/refresh", { method: "POST", json: { id: "wikidata" } });
    expect(r).toMatchObject({ ok: true, message: expect.stringMatching(/Marked/) });
    const bundled = await h.client.req("/api/v1/admin/data/refresh", { method: "POST", json: { id: "admin1" } });
    expect(bundled.status).toBe(409);
    expect((await bundled.json()).message).toMatch(/refresh_admin1\.py/);
  });

  it("`ia --direct` runs the same admin routes in-process against the database", () => {
    const run = spawnSync("npx", ["tsx", "bin/ia.ts", "--direct", "--json", "costs"], { env: { ...process.env, VITEST: "" }, encoding: "utf8", timeout: 60_000 });
    expect(run.status, run.stderr).toBe(0);
    expect(JSON.parse(run.stdout)).toMatchObject({ mode: expect.any(String), spend: { providers: expect.any(Array) } });
    const help = spawnSync("npx", ["tsx", "bin/ia.ts", "help"], { encoding: "utf8", timeout: 30_000 });
    expect(help.stdout).toContain("ia data refresh");
  });
});
