/**
 * Scenarios from the user-flows doc not covered elsewhere (ids match the doc: G = play, D = your data,
 * W = when things go wrong, C = cost modes). Everything else is covered by the other suites and e2e/journeys.spec.ts.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FAKE_PORT } from "./setup.js";
import { harness } from "./harness.js";

const fake = `http://127.0.0.1:${FAKE_PORT}`;
let h: Awaited<ReturnType<typeof harness>>;
beforeAll(() => { Object.assign(process.env, { S3_ENDPOINT: `${fake}/s3`, S3_BUCKET: "ia", S3_ACCESS_KEY_ID: "k", S3_SECRET_ACCESS_KEY: "s" }); });
afterAll(() => { for (const k of ["S3_ENDPOINT", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"]) delete process.env[k]; });
beforeEach(async () => { h = await harness(); });
afterEach(async () => {
  const costs = await import("../server/features/costs.js");
  const { stateSet } = await import("../server/features/settings.js");
  await stateSet("cost_settings", { mode: "auto", budget: 50 }).catch(() => {});
  costs.forgetMode();
  await h.close();
});
const G = "/api/v1/public/games";
const db = async () => ({ ...(await import("../server/db/client.js")), ...(await import("drizzle-orm")) });

async function owner() {
  await h.signIn("owner");
  await h.client.post("/api/v1/sync/restart");
  await h.drain();
}

describe("scenarios", () => {
  it("G1–G3 spin your own pools; G10 higher-or-lower board; D12 a year with no trips", async () => {
    await owner();
    const saved = await h.client.json(`${G}/spin?pool=saved`);
    expect(saved.why).toMatch(/Saved on Foursquare|saved/i);
    if (saved.place) expect(saved.place).toHaveProperty("venue_id");
    const loved = await h.client.json(`${G}/spin?pool=loved`);
    expect(loved).toHaveProperty("pool", "loved");   // a place, or none when every favourite is recent
    // higher or lower: a run of at least one banks on the board
    const run = await h.client.json(`${G}/hl/start`, { method: "POST" });
    let r: any, id = run.id, picks = 0;
    do { r = await h.client.json(`${G}/hl/answer`, { method: "POST", json: { id, pick: picks % 2 ? "less" : "more" } }); picks++; } while (!r.over && picks < 40);
    const b = await h.client.json(`${G}/boards?game=hl&span=day`);
    if (r.streak > 0) expect(b.rows[0]).toMatchObject({ you: true, score: r.streak });
    // a year with checkins but no trips still renders
    const w = await h.client.json("/api/v1/wrapped");
    for (const y of w.years) {
      const one = await h.client.json(`/api/v1/wrapped?year=${y}`);
      expect(one.totals.trips).toBeGreaterThanOrEqual(0);
      expect(one.months.length).toBe(12);
    }
  });

  it("G15 a player who stops polling shows as away; G16 a full room refuses the 21st; W6 instant answers are flagged", async () => {
    await owner();
    const { code } = await h.client.json(`${G}/rooms`, { method: "POST", json: { rounds: 3 } });
    const { db: d, sql } = await db();
    // 19 more explorers (approved), 20 in all
    for (let i = 0; i < 19; i++) {
      const uid = `fake-${i}`;
      await d().execute(sql`insert into "user"(id, name, email, email_verified, role, created_at, updated_at, handle, is_public)
        values (${uid}, ${`Player ${i}`}, ${`p${i}@example.com`}, false, 'member', now(), now(), ${`player-${i}`}, true)`);
      await d().execute(sql`insert into game_players(code, user_id, joined_at, seen_at) values (${code}, ${uid}, ${Date.now()}, ${Date.now() - 60_000})`);
    }
    const eve = h.newClient();
    await h.signIn("eve", eve);
    const users = await h.client.json("/api/v1/admin/users");
    const e = users.users.find((u: any) => u.name?.startsWith("Eve"));
    await h.client.post(`/api/v1/admin/users/${e.id}/status`, { status: "approved" });
    await h.signIn("eve", eve);
    expect((await eve.post(`${G}/rooms/${code}/join`, {})).status).toBe(409);   // full
    const v = await h.client.json(`${G}/rooms/${code}`);
    expect(v.players.filter((p: any) => !p.online).length).toBe(19);
    expect(v.players.find((p: any) => p.you).online).toBe(true);
    await h.client.post(`${G}/rooms/${code}/start`, {});
    await h.client.json(`${G}/rooms/${code}/answer`, { method: "POST", json: { lat: 1, lng: 1 } });
    const ev = await h.client.json("/api/v1/admin/security");
    expect(ev.events.some((x: any) => x.kind === "suspicious" && /ms after the round opened/.test(x.detail))).toBe(true);
  });

  it("C1–C6 cost modes: auto from the budget, manual override, and what each mode switches off", async () => {
    await owner();
    const costs = await import("../server/features/costs.js");
    const { db: d, sql } = await db();
    let c = await h.client.json("/api/v1/admin/costs");
    expect(c).toMatchObject({ mode: "normal", settings: { mode: "auto", budget: 50, threshold: 35 } });
    expect(c.spend.usage.requests).toBeGreaterThan(0);                  // C1 the meter counts this app's requests
    // plan fees off, so the totals depend only on the metered usage set below (not on the day of the month)
    await h.client.json("/api/v1/admin/costs", { method: "POST", json: { fixed: Object.fromEntries(["vercel", "neon", "cloudflare", "domain"].map((p) => [p, 0])) } });
    // C2 auto: spend past the $35 billing threshold → low cost; past the $50 budget → minimal
    const day = new Date().toISOString().slice(0, 10);
    await d().execute(sql`insert into usage_daily(day, metric, n) values (${day}, 'firecrawl_credits', 8000)
      on conflict (day, metric) do update set n = excluded.n`);    // 8,000 × $0.0053 ≈ $42 of $50
    costs.forgetMode();
    c = await h.client.json("/api/v1/admin/costs");
    expect(c.mode).toBe("low");
    expect(c.why).toMatch(/billing threshold|on pace/);
    await d().execute(sql`update usage_daily set n = 20000 where day = ${day} and metric = 'firecrawl_credits'`);
    costs.forgetMode();
    expect((await h.client.json("/api/v1/admin/costs")).mode).toBe("minimal");
    // C3 minimal: no new races, public config tells the app, research paused
    await costs.mode();
    expect((await h.client.post(`${G}/rooms`, {})).status).toBe(503);
    const cfg = await h.newClient().json("/api/v1/public/config");
    expect(cfg).toMatchObject({ mode: "minimal", snapshots: true, play: { rooms: false } });
    const research = await import("../server/features/research.js");
    expect((await research.tick(1000)).paused).toMatch(/paused/);
    // C4 longer caches in low-cost / minimal
    const r = await h.newClient().get("/api/v1/community");
    expect(Number(r.headers.get("cache-control")!.match(/s-maxage=(\d+)/)![1])).toBeGreaterThanOrEqual(60 * 60);
    // C5 manual override wins over the budget
    c = await h.client.json("/api/v1/admin/costs", { method: "POST", json: { mode: "normal" } });
    expect(c).toMatchObject({ mode: "normal", why: "set by the administrator" });
    expect((await h.client.post(`${G}/rooms`, {})).status).toBe(200);
    // C6 budget edits are validated; nobody else can change them
    c = await h.client.json("/api/v1/admin/costs", { method: "POST", json: { mode: "auto", budget: -5 } });
    expect(c.settings.budget).toBe(50);
    await d().execute(sql`update usage_daily set n = 0 where day = ${day} and metric = 'firecrawl_credits'`);   // else the forecast trips it
    c = await h.client.json("/api/v1/admin/costs", { method: "POST", json: { budget: 1000, threshold: 1000 } });
    expect(c).toMatchObject({ mode: "normal", settings: { budget: 1000, threshold: 1000 } });
    expect((await h.newClient().get("/api/v1/admin/costs")).status).toBe(401);
  });

  it("W2 a photo whose Foursquare copy is gone is served from the archive; R relaxed retention keeps the guaranteed copies", async () => {
    await owner();
    const me = (await h.client.json("/api/v1/session")).user;
    const { photos } = await h.client.json("/api/v1/photos?all=1");
    expect(photos.length).toBeGreaterThan(0);
    const p = photos[0];
    const { db: d, sql } = await db();
    h.fake.s3.set(`media/photos/${me.id}/${p.id}`, { body: new Uint8Array([255, 216, 255, 1]), type: "image/jpeg" });
    await d().execute(sql`insert into media_archive(key, user_id, kind, ref, bytes, type, at) values (${`media/photos/${me.id}/${p.id}`}, ${me.id}, 'photo', ${p.id}, 4, 'image/jpeg', 1)`);
    const r = await h.client.get(`/api/v1/photos/${encodeURIComponent(p.id)}${p.c ? `?c=${encodeURIComponent(p.c)}` : ""}`);
    expect(r.status).toBe(200);
    expect(new Uint8Array(await r.arrayBuffer()).slice(0, 2)).toEqual(new Uint8Array([255, 216]));
    // another member can't read it
    expect((await h.newClient().get(`/api/v1/photos/${encodeURIComponent(p.id)}`)).status).toBe(401);

    // retention: 3 daily kept; the newest data backup and every yearly one always kept
    const archive = await import("../server/features/archive.js");
    const put = (id: string, at: number, tags: string[], scope = "data+app") => h.fake.s3.set(`backups/database/${id}/manifest.json`,
      { body: new TextEncoder().encode(JSON.stringify({ id, at, scope, tags, rows: 1, bytes: 1 })), type: "application/json" });
    put("20200101T000000000Z-full", 1577836800, ["daily", "yearly"]);
    for (let i = 2; i <= 9; i++) put(`2020010${i}T000000000Z-full`, 1577836800 + i * 86400, ["daily"]);
    put("20200110T000000000Z-app", 1577836800 + 10 * 86400, ["daily"], "app");
    const gone = await archive.prune();
    const left = (await archive.index()).map((b: any) => b.id);
    expect(left).toContain("20200101T000000000Z-full");      // yearly
    expect(left).toContain("20200109T000000000Z-full");      // the newest data backup
    expect(left.length).toBe(4);                              // 3 newest daily + the yearly
    expect(gone.length).toBe(6);
    const s = await h.client.json("/api/v1/admin/archive/settings", { method: "POST", json: { keep: { daily: 0, weekly: 2 } } });
    expect(s.settings.keep).toMatchObject({ daily: 3, weekly: 2 });   // 0 refused, 2 accepted
  });

  it("W database down: a clear 503 with Retry-After", async () => {
    const { createApp } = await import("../server/app.js");
    const app = createApp();
    app.get("/api/v1/public/test-db-down", () => { const e: any = new Error("connect ECONNREFUSED 127.0.0.1:5432"); e.code = "ECONNREFUSED"; throw e; });
    const r = await app.request("http://ia.test/api/v1/public/test-db-down");
    expect(r.status).toBe(503);
    expect(r.headers.get("retry-after")).toBe("30");
    expect(r.headers.get("x-ia-database")).toBe("down");                 // and the offline-mode breaker is open
    const offline = await import("../server/features/offline.js");
    expect(offline.isDown()).toBe(true);
    offline.reset();
  });
  it("M map tiles: only configured providers are offered; the choice reaches the public config; unset falls back", async () => {
    await owner();
    let m = await h.client.json("/api/v1/admin/map");
    expect(m).toMatchObject({ provider: "openfreemap", available: ["openfreemap"] });
    expect((await h.client.post("/api/v1/admin/map", { provider: "protomaps" })).status).toBe(400);
    const bad = await h.client.req("/api/v1/admin/settings", { method: "POST", json: { values: { "map.tiles_path": "https://tiles.example.com/planet.pmtiles" } } });
    expect((await bad.json()).detail).toMatch(/served by the site itself/);   // tiles come from our own origin only
    await h.client.json("/api/v1/admin/settings", { method: "POST", json: { values: { "map.tiles_path": "/tiles/planet.pmtiles" } } });
    process.env.MAPBOX_PUBLIC_TOKEN = "pk.test";
    try {
      m = await h.client.json("/api/v1/admin/map", { method: "POST", json: { provider: "protomaps" } });
      expect(m).toMatchObject({ provider: "protomaps", available: ["openfreemap", "protomaps", "mapbox"] });
      const cfg = await h.newClient().json("/api/v1/public/config");
      expect(cfg.map).toEqual({ provider: "protomaps", pmtiles_url: "/tiles/planet.pmtiles", glyphs: null });
      expect(JSON.stringify(cfg)).not.toContain("pk.test");                 // only the chosen provider's settings go out
      await h.client.post("/api/v1/admin/map", { provider: "mapbox" });
      expect((await h.newClient().json("/api/v1/public/config")).map).toEqual({ provider: "mapbox", mapbox_token: "pk.test", mapbox_style: "light-v11" });
      expect((await h.newClient().post("/api/v1/admin/map", { provider: "openfreemap" })).status).toBe(401);
    } finally { await h.client.json("/api/v1/admin/settings", { method: "POST", json: { values: { "map.tiles_path": "" } } }); delete process.env.MAPBOX_PUBLIC_TOKEN; }
    expect((await h.newClient().json("/api/v1/public/config")).map).toEqual({ provider: "openfreemap" });  // token removed → safe default
    await h.client.post("/api/v1/admin/map", { provider: "openfreemap" });
  });

  it("E open places data: venue list out, facts back in (merged, never blanked); labels photos; feeds search", async () => {
    await owner();
    const sys = h.newClient();
    const auth = { authorization: `Bearer ${process.env.CRON_SECRET}` };
    expect((await sys.get("/api/v1/system/places/pending")).status).toBe(401);
    const p = await sys.json("/api/v1/system/places/pending?source=nominatim&limit=10", { headers: auth });
    expect(p.total).toBeGreaterThan(0);
    const v = p.venues[0];
    expect(v).toMatchObject({ id: expect.any(String), lat: expect.any(Number), lng: expect.any(Number) });
    const save = (facts: any[]) => sys.json("/api/v1/system/places/facts", { method: "POST", headers: auth, json: { facts } });
    expect((await save([{ venue_id: v.id, source: "nominatim", neighborhood: "Zanzibarquarter", locality: "Testville" },
      { venue_id: "bad id!", source: "nominatim" }, { venue_id: v.id, source: "nonsense" }])).saved).toBe(1);
    expect((await save([{ venue_id: v.id, source: "overture", landmark: "Historic site", aliases: ["Old Gate", "Porta Vecchia"], neighborhood: null }])).saved).toBe(1);
    const { db: d, sql } = await db();
    const [f] = (await d().execute(sql`select * from place_facts where venue_id = ${v.id}`)).rows as any[];
    expect(f).toMatchObject({ neighborhood: "Zanzibarquarter", landmark: "Historic site", locality: "Testville" });   // overture didn't blank the neighborhood
    expect([...f.sources].sort()).toEqual(["nominatim", "overture"]);
    expect(f.search_text).toContain("Porta Vecchia");
    // done venues drop out of the pending list
    const again = await sys.json("/api/v1/system/places/pending?source=nominatim&limit=20000", { headers: auth });
    expect(again.venues.some((x: any) => x.id === v.id)).toBe(false);
    // photos at that venue carry the labels
    const { photos } = await h.client.json("/api/v1/photos?all=1");
    const vName = ((await d().execute(sql`select name from venues where id = ${v.id} limit 1`)).rows[0] as any).name;
    for (const ph of photos.filter((x: any) => x.venue === vName && x.c)) expect(ph).toMatchObject({ neighborhood: "Zanzibarquarter", landmark: "Historic site" });
    // search: by neighborhood, by alias, and a typo'd explorer name; visitors never see members' places
    const s1 = await h.client.json(`/api/v1/search?q=${encodeURIComponent("zanzibarquarter")}`);
    expect(s1.hits.place.map((x: any) => x.id)).toContain(v.id);
    expect(s1.hits.place.find((x: any) => x.id === v.id).subtitle).toContain("Zanzibarquarter");
    expect((await h.client.json(`/api/v1/search?q=porta+vecchia`)).hits.place.map((x: any) => x.id)).toContain(v.id);
    const me = (await h.client.json("/api/v1/session")).user;
    await d().execute(sql`update "user" set is_public = true, handle = coalesce(handle, 'owner') where id = ${me.id}`);
    const typo = (me.name as string).slice(0, 3) + (me.name as string).slice(4);
    expect((await h.newClient().json(`/api/v1/search?q=${encodeURIComponent(typo)}`)).hits.explorer.length).toBeGreaterThan(0);
    const anon = await h.newClient().json(`/api/v1/search?q=zanzibarquarter`);
    expect(anon.hits.place).toEqual([]);
    expect((await h.newClient().json(`/api/v1/search?q=a`)).hits.explorer).toEqual([]);   // too short
  });

  it("B storage & budget: inventory, savings, clear-out keeps the guarantees; backup pause / resume / stop", async () => {
    await owner();
    const { db: d, sql } = await db();
    const old = Math.floor(Date.now() / 1000) - 40 * 86400;
    await d().execute(sql`insert into security_events(at, kind, ip, path, detail) values (${old}, 'failed_sign_in', '1.2.3.4', '/x', 'old')`);
    await d().execute(sql`insert into place_facts(venue_id, sources, at, neighborhood) values ('gone-venue', '{nominatim}', 1, 'Nowhere')`);
    const put = (k: string, n: number) => h.fake.s3.set(k, { body: new Uint8Array(n), type: "application/octet-stream" });
    put("media/photos/someone-who-left/p1", 5000);
    put("backups/database/20190101T000000000Zabcd-full/data/x.jsonl.gz", 7000);   // no manifest: an unfinished backup
    put("backups/community/2020-03-04.json.gz", 3000); put("backups/community/2020-03-01.json.gz", 3000);
    let o = await h.client.json("/api/v1/admin/storage");
    expect(o.r2.configured).toBe(true);
    expect(o.r2.shelves.map((x: any) => x.label)).toEqual(expect.arrayContaining(["media/photos: photo archive", "backups/database: database backups", "backups/community: community roll-ups"]));
    expect(o.postgres.bytes).toBeGreaterThan(0);
    const ids = o.items.map((i: any) => i.id);
    expect(ids).toEqual(expect.arrayContaining(["security_events", "place_facts", "media_orphans", "backups_partial", "master_daily"]));
    for (const i of o.items) expect(i.monthly_saving).toBeGreaterThanOrEqual(0);
    o = await h.client.json("/api/v1/admin/storage/optimize", { method: "POST", json: { ids } });
    expect(o.removed).toMatchObject({ security_events: 1, place_facts: 1, media_orphans: 1, backups_partial: 1, master_daily: 1 });
    expect(h.fake.s3.has("backups/community/2020-03-01.json.gz")).toBe(true);          // the monthly copy stays
    expect(h.fake.s3.has("media/photos/someone-who-left/p1")).toBe(false);
    expect(o.items.map((i: any) => i.id)).not.toContain("security_events");
    expect((await h.newClient().get("/api/v1/admin/storage")).status).toBe(401);
    expect((await h.client.post("/api/v1/admin/storage/optimize", { ids: [] })).status).toBe(400);

    // backup control
    const archive = await import("../server/features/archive.js");
    expect((await h.client.post("/api/v1/admin/archive/job/pause", {})).status).toBe(409);   // nothing running
    await archive.start("backup", { scope: "data+app", tags: ["manual"], by: "test" });
    let j = await h.client.json("/api/v1/admin/archive/job/pause", { method: "POST", json: {} });
    expect(j.job.state).toBe("paused");
    const at = (await archive.current())!.i;
    await archive.step(2000);
    expect((await archive.current())!.i).toBe(at);                                           // paused: no progress
    await expect(archive.start("backup", { by: "test" })).rejects.toThrow(/already running/);  // holds the slot
    j = await h.client.json("/api/v1/admin/archive/job/resume", { method: "POST", json: {} });
    expect(j.job.state).toBe("running");
    put(`backups/database/${j.job.id}/data/partial.jsonl.gz`, 100);                                  // as if a few parts were written
    j = await h.client.json("/api/v1/admin/archive/job/stop", { method: "POST", json: {} });
    expect(j.job.state).toBe("stopped");
    expect([...h.fake.s3.keys()].some((k) => k.startsWith(`backups/database/${j.job.id}/`))).toBe(false);   // no half-backup left
    await archive.start("backup", { scope: "app", tags: ["manual"], by: "test" });            // a new one can start
    await archive.step(30_000);
    expect((await archive.current())!.done).toBeTruthy();
  });

  it("R deleted accounts leave every backup 30 days after deletion; the weekly clean-up clears only safe items", async () => {
    await owner();
    const archive = await import("../server/features/archive.js");
    const audit = await import("../server/features/storage-audit.js");
    const { stateSet } = await import("../server/features/settings.js");
    const { db: d, sql } = await db();
    // a second member with data, then a full backup that includes them
    const eve = h.newClient();
    await h.signIn("eve", eve);
    const eid = (await eve.json("/api/v1/session")).user.id;
    await d().execute(sql`insert into game_runs(id, user_id, game, state, at) values ('run-eve', ${eid}, 'hl', '{}', 1)`);
    await archive.start("backup", { scope: "data+app", tags: ["manual"], by: "test" });
    for (let i = 0; i < 20 && !(await archive.current())!.done; i++) await archive.step(30_000);
    const id = (await archive.current())!.id;
    const hasEve = async () => { const m = await (await import("../server/features/storage.js")).get(`backups/database/${id}/manifest.json`).then((r) => r!.json());
      const zlib = await import("node:zlib");
      for (const [, t] of Object.entries<any>(m.tables)) for (const k of t.files) {
        if (k.includes(`.${eid}.`)) return true;
        if (k.includes("/app_state.")) continue;   // keeps the deleted id itself, so a restore never brings the account back
        const body = h.fake.s3.get(k)?.body; if (body && zlib.gunzipSync(Buffer.from(body)).toString().includes(eid)) return true;
      }
      return false; };
    expect(await hasEve()).toBe(true);
    // deleted 10 days ago: still inside the grace period
    await stateSet("deleted_users_at", { [eid]: Math.floor(Date.now() / 1000) - 10 * 86400 });
    expect((await archive.scrubDeleted()).scrubbed).toEqual([]);
    expect(await hasEve()).toBe(true);
    // 31 days ago: scrubbed from every file, once
    await stateSet("deleted_users_at", { [eid]: Math.floor(Date.now() / 1000) - 31 * 86400 });
    expect((await archive.scrubDeleted()).scrubbed).toEqual([eid]);
    expect(await hasEve()).toBe(false);
    expect((await archive.scrubDeleted()).scrubbed).toEqual([]);
    // the weekly clean-up: safe items only, at most once a week
    const w = await audit.weekly();
    expect(Object.keys(w.removed).sort()).toEqual([...audit.SAFE].sort());
    expect((await audit.weekly()).removed).toBeUndefined();
  });

  it("U a member who makes their page private disappears from search; a visitor never sees members' places or lists", async () => {
    await owner();
    const { db: d, sql } = await db();
    const me = (await h.client.json("/api/v1/session")).user;
    await d().execute(sql`update "user" set is_public = true, handle = coalesce(handle, 'owner') where id = ${me.id}`);
    const name = encodeURIComponent(me.name as string);
    const found = await h.newClient().json(`/api/v1/search?q=${name}`);
    expect(found.hits.explorer.length).toBeGreaterThan(0);
    await d().execute(sql`update "user" set is_public = false where id = ${me.id}`);
    expect((await h.newClient().json(`/api/v1/search?q=${name}`)).hits.explorer).toEqual([]);
    const anon = await h.newClient().json("/api/v1/search?q=venue");
    expect(anon.hits.place).toEqual([]); expect(anon.hits.list).toEqual([]);
    // abusive search is rate limited like any other read
    const rs = await Promise.all(Array.from({ length: 5 }, () => h.newClient().get("/api/v1/search?q=%25%25%25")));
    for (const r of rs) expect([200, 429]).toContain(r.status);
  });

  it("A analytics count pages and flows anonymously, skip Do Not Track, and record server errors by route", async () => {
    await owner();
    const analytics = await import("../server/features/analytics.js");
    const v = h.newClient();
    for (const [path, from] of [["/features", "/"], ["/use-cases", "/features"], ["/users/someone", "/use-cases"], ["/lists/abc123", "/users/someone"]])
      expect((await v.post("/api/v1/public/beacon", { path, from })).status).toBe(204);
    await v.req("/api/v1/public/beacon", { method: "POST", json: { path: "/secret-dnt" }, headers: { dnt: "1" } });
    await v.req("/api/v1/public/beacon", { method: "POST", json: { path: "/gpc-page" }, headers: { "sec-gpc": "1" } });
    await v.post("/api/v1/public/beacon", { path: "https://evil.example/x" });
    analytics.request("/api/v1/places/123456789/thing", 500, 10);
    analytics.request("/api/v1/slow", 200, 2500);
    const r = await h.client.json("/api/v1/admin/analytics?days=7");
    const pages = r.pages.map((p: any) => p.page);
    expect(pages).toEqual(expect.arrayContaining(["/features", "/use-cases", "/users/:handle", "/lists/:id"]));
    expect(pages.join(" ")).not.toMatch(/someone|abc123|dnt|gpc|evil/);           // no identifiers, no opted-out views
    expect(r.flows).toEqual(expect.arrayContaining([expect.objectContaining({ from: "/features", to: "/use-cases" })]));
    expect(r.pages.find((p: any) => p.page === "/features")).toMatchObject({ visitors: 1, members: 0 });
    expect(r.errors.last_24h).toEqual(expect.arrayContaining([expect.objectContaining({ route: "/api/v1/places/:id/thing", status: "500" })]));
    expect(r.slow.map((s: any) => s.route)).toContain("/api/v1/slow");
    expect(r.members.total).toBeGreaterThan(0);
    const { db: d, sql } = await db();
    const cols = (await d().execute(sql`select column_name from information_schema.columns where table_name = 'ui_daily'`)).rows.map((x: any) => x.column_name).sort();
    expect(cols).toEqual(["a", "b", "day", "kind", "n"]);                                 // nothing about people is even stored
    expect((await h.newClient().get("/api/v1/admin/analytics")).status).toBe(401);
    // Vercel operations without a token say what to set, never fail
    const vc = await h.client.json("/api/v1/admin/vercel");
    expect(vc).toMatchObject({ configured: false });
    expect(vc.missing).toContain("VERCEL_API_TOKEN");
  });

  it("X every export Best of has also works on Atlas (world and country), Your story (all lists) and Tastes (best in your cities)", async () => {
    await owner();
    const world = await h.client.get("/atlas/export.csv");
    expect(world.status).toBe(200);
    expect(await world.text()).toMatch(/^Country,Code,Been/);
    for (const f of ["json", "geojson", "kml"]) expect((await h.client.get(`/atlas/export.${f}`)).status).toBe(200);
    const left = await (await h.client.get("/atlas/export.json?only=unvisited")).json();
    expect(left.every((r: any) => r.Been === "No")).toBe(true);
    const story = await (await h.client.get("/story/export.json?list=all")).json();
    expect(story).toMatchObject({ title: "Your story - every list" });
    const all = story.places as any[];
    if (all.length) { expect(all[0]).toHaveProperty("Lists"); expect(new Set(all.map((r: any) => r.fsq_id)).size).toBe(all.length); }
    for (const f of ["csv", "kml", "json", "geojson"]) expect((await h.client.get(`/tastes/export.${f}?taste=eat`)).status).toBe(200);
    expect((await h.client.get("/tastes/export.csv?taste=nope")).status).toBe(404);
    expect((await h.newClient().get("/tastes/export.csv?taste=eat")).status).toBe(401);
  });

});
