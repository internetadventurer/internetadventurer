/** Location, part 2: the map's aggregates (fog of war cells, countries and cities from points) with privacy zones,
 * named areas and their visits, late offline batches, Google saved lists, Strava (link, sync, refresh, unlink), and
 * trust: held-out check-ins and points kept in your history but out of community counts. */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { sql } from "drizzle-orm";
import { FAKE_PORT } from "./setup.js";
import { harness } from "./harness.js";
import { FakeStrava } from "./fake-strava.js";

const fake = `http://127.0.0.1:${FAKE_PORT}`;
// Strava's provider is registered when Better Auth loads (the first harness), so its keys are set first
Object.assign(process.env, { STRAVA_CLIENT_ID: "strava-id", STRAVA_CLIENT_SECRET: "strava-secret" });
const strava = new FakeStrava();
let stravaServer: any;
beforeAll(async () => {
  Object.assign(process.env, { S3_ENDPOINT: `${fake}/s3`, S3_BUCKET: "ia", S3_ACCESS_KEY_ID: "k", S3_SECRET_ACCESS_KEY: "s", CRON_SECRET: "cron" });
  const { serve } = await import("@hono/node-server");
  await new Promise<void>((r) => { stravaServer = serve({ fetch: strava.app().fetch, port: 0 }, () => r()); });
  const base = `http://127.0.0.1:${(stravaServer.address() as AddressInfo).port}`;
  const { override } = await import("../server/config.js");
  override("services.strava_oauth", `${base}/oauth`);
  override("services.strava_api", `${base}/api/v3`);
});
afterAll(async () => {
  for (const k of ["S3_ENDPOINT", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "CRON_SECRET", "STRAVA_CLIENT_ID", "STRAVA_CLIENT_SECRET"]) delete process.env[k];
  await new Promise((r) => stravaServer.close(r));
});
let h: Awaited<ReturnType<typeof harness>>;
beforeEach(async () => { h = await harness({ points: true }); });
afterEach(async () => { await h.close(); });

const now = () => Math.floor(Date.now() / 1000);
const DAY = 86400;
async function device() {
  const d = await h.client.json("/api/v1/devices", { method: "POST", json: { kind: "points", name: "Phone" } });
  return (ps: any[]) => h.newClient().req("/api/v1/ingest/points", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${d.token}` },
    body: JSON.stringify({ points: ps }) });
}
const compact = () => h.newClient().req("/api/v1/points/compact", { headers: { authorization: "Bearer cron" } });
const walk = (t: number, lat: number, lng: number, n = 6) => Array.from({ length: n }, (_, i) => ({ t: t + i * 300, lat: lat + i * 0.0004, lng }));
const me = async () => (await h.client.json("/api/v1/session")).user;

describe("location map", () => {
  it("fog of war cells and countries and cities come from points, from Parquet and the recent table, with privacy zones left out", async () => {
    await h.signIn("owner");
    const send = await device();
    const old = now() - 20 * DAY, fresh = now() - 3600;
    await send([...walk(old, 38.7223, -9.1393), ...walk(old + DAY, 41.1496, -8.6110)]);   // Lisbon, then Porto the next day
    await send(walk(fresh, 40.4168, -3.7038));                                              // Madrid, today: home
    await h.client.post("/api/v1/privacy-zones", { name: "Home", lat: 40.4170, lng: -3.7038, radius_m: 1000 });
    expect((await compact()).status).toBe(200);
    const from = now() - 365 * DAY, to = now();
    const cells = (await h.client.json(`/api/v1/points/cells?from=${from}&to=${to}`)).cells;
    expect(cells.length).toBeGreaterThanOrEqual(2);
    expect(cells.some((c: any) => Math.abs(c.lat - 38.72) < 0.02)).toBe(true);
    expect(cells.some((c: any) => Math.abs(c.lat - 40.42) < 0.05 && Math.abs(c.lng + 3.70) < 0.05)).toBe(false);   // inside the zone
    const heat = (await h.client.json(`/api/v1/points/heat?from=${from}&to=${to}`)).cells;
    expect(heat.some((c: any) => Math.abs(c.lat - 40.42) < 0.05)).toBe(false);
    const places = await h.client.json(`/api/v1/points/places?from=${from}&to=${to}`);
    expect(places.countries).toEqual([expect.objectContaining({ cc: "PT", name: "Portugal", days: 2 })]);
    expect(places.cities.map((c: any) => c.name).sort()).toEqual(["Lisbon", "Porto"]);
    expect(places.regions.length).toBe(2);
    // without the zone, Madrid counts
    const zone = (await h.client.json("/api/v1/privacy-zones")).zones[0];
    await h.client.req(`/api/v1/privacy-zones/${zone.id}`, { method: "DELETE" });
    const again = await h.client.json(`/api/v1/points/places?from=${from}&to=${to}`);
    expect(again.countries.map((c: any) => c.cc).sort()).toEqual(["ES", "PT"]);
    expect(again.cities.map((c: any) => c.name)).toContain("Madrid");
  });

  it("areas count the visits inside them; late offline batches older than the compacted months are kept", async () => {
    await h.signIn("owner");
    const a = await h.client.json("/api/v1/location/areas", { method: "POST", json: { name: "Gym", lat: 38.7223, lng: -9.1393, radius_m: 300 } });
    expect((await h.client.post("/api/v1/location/areas", { name: "", lat: 1, lng: 1 })).status).toBe(400);
    expect((await h.client.post("/api/v1/location/areas", { name: "Too big", lat: 1, lng: 1, radius_m: 50_000 })).status).toBe(400);
    for (const d of [3, 2]) await h.client.post("/api/v1/visits", { name: "Gym", start_t: now() - d * DAY, end_t: now() - d * DAY + 3600, lat: 38.7224, lng: -9.1392 });
    await h.client.post("/api/v1/visits", { name: "Elsewhere", start_t: now() - DAY, end_t: now() - DAY + 600, lat: 38.80, lng: -9.1 });
    const list = (await h.client.json("/api/v1/location/areas")).areas;
    expect(list).toEqual([expect.objectContaining({ id: a.id, name: "Gym", visits: 2, seconds: 7200 })]);
    expect((await h.client.req(`/api/v1/location/areas/${a.id}`, { method: "DELETE" })).status).toBe(200);
    expect((await h.client.json("/api/v1/location/areas")).areas).toEqual([]);

    // a tracker that was offline for weeks sends its old points after the month was compacted: they join it
    const send = await device();
    const t0 = now() - 40 * DAY;
    await send(walk(t0, 38.7223, -9.1393, 3));
    await compact();
    const late = await send(walk(t0 + 3 * 3600, 38.7300, -9.1400, 3));
    expect(late.headers.get("x-ia-points")).toBe("3 added, 0 flagged");
    await compact();
    const pts = (await h.client.json(`/api/v1/points/history?from=${t0 - 60}&to=${t0 + DAY}&every=1`)).points;
    expect(pts.length).toBe(6);
  });
});

describe("Google saved lists", () => {
  it("imports a list in parts into lists and places, replaces it on re-import, and removes it", async () => {
    await h.signIn("owner");
    const items = [
      { name: "Pastéis de Belém", lat: 38.6975, lng: -9.2032, address: "R. de Belém 84, Lisboa", cc: "PT", url: "https://maps.google.com/?cid=123456789" },
      { name: "Time Out Market", lat: 38.7069, lng: -9.1458, url: "https://www.google.com/maps/place/x/data=!4m2!3m1!1s0xd19347:0x8d3e" },
      { name: "A place with no coordinates", url: "https://www.google.com/maps/search/somewhere", note: "go in spring" },
    ];
    const r = await h.client.json("/api/v1/saved-lists", { method: "POST", json: { name: "Want to go", source: "csv", part: 0, last: false, items: items.slice(0, 2) } });
    expect(r).toMatchObject({ part: 0, received: 2, placed: 2 });
    await h.client.json("/api/v1/saved-lists", { method: "POST", json: { name: "Want to go", source: "csv", part: 1, last: true, items: items.slice(2) } });
    const lists = (await h.client.json("/api/v1/saved-lists")).lists;
    expect(lists).toEqual([expect.objectContaining({ id: r.id, name: "Want to go", item_count: 3, placed: 2 })]);
    const one = await h.client.json(`/api/v1/lists/${r.id}`);
    expect(one.list.kind).toBe("google");
    expect(one.items.map((i: any) => i.name).sort()).toEqual(items.map((i) => i.name).sort());
    expect(one.items.find((i: any) => i.name === "Time Out Market")).toMatchObject({ cc: "PT", city: "Lisbon" });
    expect((await h.client.json("/api/v1/lists")).lists.some((l: any) => l.id === r.id && l.kind === "google")).toBe(true);
    // part 1 before part 0 is refused; the same list again replaces it
    expect((await h.client.post("/api/v1/saved-lists", { name: "Never started", part: 1, items: [] })).status).toBe(409);
    await h.client.json("/api/v1/saved-lists", { method: "POST", json: { name: "Want to go", part: 0, items: items.slice(0, 1) } });
    expect((await h.client.json(`/api/v1/lists/${r.id}`)).items.length).toBe(1);
    const { db } = await import("../server/db/client.js");
    expect((await db().execute(sql`select count(*)::int n from venues where id like 'g:%'`)).rows[0]).toEqual({ n: 1 });
    expect((await h.client.req(`/api/v1/saved-lists/${encodeURIComponent(r.id)}`, { method: "DELETE" })).status).toBe(200);
    expect((await h.client.json("/api/v1/saved-lists")).lists).toEqual([]);
    expect((await db().execute(sql`select count(*)::int n from venues where id like 'g:%'`)).rows[0]).toEqual({ n: 0 });
  });
});

describe("Strava", () => {
  it("links through Strava's sign-in, syncs activities with GPS as points, refreshes the token, and purges on unlink", async () => {
    await h.signIn("owner");
    expect(await h.client.json("/api/v1/strava")).toEqual({ configured: true, accounts: [] });
    expect((await h.client.post("/api/v1/strava/sync")).status).toBe(404);   // nothing linked yet
    const { url } = await h.client.json("/api/v1/strava/link", { method: "POST", json: {} });
    expect(url).toMatch(/\/oauth\/authorize\?/);
    expect(new URL(url).searchParams.get("scope")).toBe("read,activity:read_all");
    const approve = await fetch(url, { redirect: "manual" });
    const back = new URL(approve.headers.get("location")!);
    expect(back.pathname).toBe("/api/authentication/callback/strava");
    const done = await h.client.get(`${back.pathname}${back.search}`);
    expect(done.headers.get("location")).toContain("/account?connected=strava");
    const st = await h.client.json("/api/v1/strava");
    expect(st.accounts).toEqual([expect.objectContaining({ account_id: "4242", name: "Rita Runner", activities: 0 })]);

    const s1 = await h.client.json("/api/v1/strava/sync", { method: "POST", json: {} });
    expect(s1).toMatchObject({ activities: 3, points: 8, error: null });
    const imp = (await h.client.json("/api/v1/imports")).imports.find((i: any) => i.kind === "strava");
    expect(imp).toMatchObject({ state: "done", added: 8, cursor: 1 });   // one numbered batch per activity with GPS
    expect((await h.client.json("/api/v1/strava/sync", { method: "POST", json: {} })).activities).toBe(0);
    const pts = (await h.client.json(`/api/v1/points/history?from=${strava.start - 60}&to=${strava.start + 3 * DAY}&every=1`)).points;
    expect(pts.length).toBe(8);
    expect(pts[0]).toMatchObject({ t: strava.start, lat: 38.7223, lng: -9.1393, alt: 20, speed: 3 });

    // an expired token is refreshed (and kept encrypted) before the next sync
    const { db } = await import("../server/db/client.js");
    await db().execute(sql`update account set access_token_expires_at = now() - interval '1 hour' where provider_id = 'strava'`);
    await h.client.json("/api/v1/strava/sync", { method: "POST", json: {} });
    expect(strava.refreshes).toBe(1);
    const [row] = (await db().execute(sql`select access_token from account where provider_id = 'strava'`)).rows as any[];
    expect(row.access_token).not.toMatch(/^st-/);

    expect((await h.client.req("/api/v1/strava/4242", { method: "DELETE" })).status).toBe(200);
    expect((await h.client.json("/api/v1/strava")).accounts).toEqual([]);
    expect((await h.client.json(`/api/v1/points/history?from=${strava.start - 60}&to=${strava.start + 3 * DAY}&every=1`)).points).toEqual([]);
    expect((await h.client.json("/api/v1/imports")).imports.find((i: any) => i.kind === "strava").state).toBe("deleting");
    expect((await h.client.req("/api/v1/strava/4242", { method: "DELETE" })).status).toBe(404);

    // without the keys, the option is hidden
    delete process.env.STRAVA_CLIENT_ID;
    try { expect(await h.client.json("/api/v1/strava")).toEqual({ configured: false, accounts: [] }); }
    finally { process.env.STRAVA_CLIENT_ID = "strava-id"; }
  });
});

describe("trust", () => {
  it("holds impossible travel and mass check-ins out of community counts, never deletes them, and tells the member why", async () => {
    await h.signIn("owner");
    const uid = (await me()).id;
    const { withMember, db } = await import("../server/db/client.js");
    const t0 = Date.UTC(2023, 5, 1, 9) / 1000, t1 = Date.UTC(2023, 6, 1, 12) / 1000;
    const V: [string, string, number, number, string, string][] = [
      ["a0000000000000000000000a", "Café", 38.7101, -9.1400, "Lisbon", "PT"], ["b0000000000000000000000b", "Museum", 38.7200, -9.1500, "Lisbon", "PT"],
      ["c0000000000000000000000c", "Shibuya Crossing", 35.6595, 139.7005, "Tokyo", "JP"], ["d0000000000000000000000d", "Bar", 38.7150, -9.1450, "Lisbon", "PT"],
      ...[0, 1, 2, 3, 4].map((i) => [`e000000000000000000000${i}e`, `Shop ${i}`, 41.15 + i * 0.001, -8.61, "Porto", "PT"] as [string, string, number, number, string, string]),
    ];
    const at = [t0, t0 + 3600, t0 + 4000, t0 + 7200, t1, t1 + 10, t1 + 20, t1 + 30, t1 + 40];
    await withMember(uid, async (tx) => {
      for (const [id, name, lat, lng, city, cc] of V) await tx.execute(sql`insert into venues(id, name, lat, lng, city, cc, country, category) values (${id}, ${name}, ${lat}, ${lng}, ${city}, ${cc}, ${cc}, 'Café')`);
      for (const [i, v] of V.entries()) await tx.execute(sql`insert into checkins(id, created_at, venue_id, tz_offset) values (${`k${i}`}, ${at[i]}, ${v[0]}, 0)`);
    });
    const snap = await import("../server/features/snapshots.js");
    await withMember(uid, (tx) => snap.cachedOverview(tx));
    await snap.publishStats(uid);
    const [stats] = (await db().execute(sql`select checkins from user_stats where user_id = ${uid}`)).rows as any[];
    expect(stats.checkins).toBe(3);                                                    // the spike and the burst are held
    const ccs = ((await db().execute(sql`select cc from user_countries where user_id = ${uid}`)).rows as any[]).map((r) => r.cc);
    expect(ccs).toEqual(["PT"]);                                                       // Tokyo never counted
    expect((await withMember(uid, (tx) => tx.execute(sql`select count(*)::int n from checkins`))).rows[0]).toEqual({ n: 9 });   // nothing deleted
    expect((await withMember(uid, (tx) => tx.execute(sql`select to_regclass('pg_temp.checkins')::text v`))).rows[0]).toEqual({ v: null });   // no view left over
    expect((await withMember(uid, (tx) => snap.cachedOverview(tx))).stats).toBeTruthy();

    // a point that would need a faster-than-flight trip is flagged at ingest and listed too
    const send = await device();
    const p0 = now() - 7200;
    await send([{ t: p0, lat: 38.72, lng: -9.14 }, { t: p0 + 600, lat: 35.66, lng: 139.70 }]);
    const held = await h.client.json("/api/v1/account/held");
    expect(held.checkins.map((c: any) => [c.id, c.reason])).toEqual([["k8", "mass_checkins"], ["k7", "mass_checkins"], ["k6", "mass_checkins"],
      ["k5", "mass_checkins"], ["k4", "mass_checkins"], ["k2", "impossible_travel"]]);
    expect(held.checkins.find((c: any) => c.id === "k2")).toMatchObject({ venue: "Shibuya Crossing", detail: expect.stringMatching(/km from the check-in before/) });
    expect(held.points).toEqual([expect.objectContaining({ src: "points", reason: "impossible_travel", n: 1 })]);
    expect(held.totals).toEqual(expect.arrayContaining([{ kind: "checkin", reason: "mass_checkins", n: 5 }, { kind: "point", reason: "impossible_travel", n: 1 }]));
  });

  it("finds bursts and spikes, and lets ordinary days and hard-to-tell cases through", async () => {
    const { heldCheckins } = await import("../server/features/trust.js");
    const c = (id: string, t: number, lat: number | null = 38.7, lng: number | null = -9.1) => ({ id, t, lat, lng });
    expect(heldCheckins([c("a", 0), c("b", 30), c("c", 59), c("d", 100), c("e", 3000)])).toEqual([]);           // four quick ones are fine
    expect(heldCheckins([c("a", 0), c("b", 50), c("c", 100), c("d", 150), c("e", 200)]).length).toBe(5);
    expect(heldCheckins([c("a", 0), c("b", 600, 35.66, 139.7)])).toEqual([]);                                  // which one is wrong? can't tell: lenient
    expect(heldCheckins([c("a", 0), c("b", 600, 35.66, 139.7), c("c", 1200)]).map((x) => x.id)).toEqual(["b"]);
    expect(heldCheckins([c("a", 0), c("b", 50000, 35.66, 139.7), c("c", 100000)])).toEqual([]);                // a real flight
  });
});

describe("backups", () => {
  it("back up members' points (a table with a column named t) and what's held out", async () => {
    await h.signIn("owner");
    const send = await device();
    const p0 = now() - 7200;
    await send([{ t: p0, lat: 38.72, lng: -9.14 }, { t: p0 + 600, lat: 35.66, lng: 139.70 }]);   // the second is held
    let s = await h.client.json("/api/v1/admin/archive/backup", { method: "POST", json: { scope: "data+app" } });
    for (let i = 0; i < 50 && s.job && !s.job.done && !s.job.error; i++) s = await h.client.json("/api/v1/admin/archive/step", { method: "POST" });
    expect(s.job.error).toBeNull();
    const man = await (await h.client.get(`/api/v1/admin/archive/backups/${s.backups[0].id}/manifest.json`)).json();
    expect(man.tables.points.rows).toBe(2);
    expect(man.tables.held_out.rows).toBe(1);
    // each line is the whole row (the restore reads them back as records), not its "t" column
    const { gunzipSync } = await import("node:zlib");
    const file = [...h.fake.s3.entries()].find(([k]) => /tables\/points\.(?:[0-9a-f-]{36}\.)?\d{4}\.jsonl\.gz$/.test(k))!;
    const rows = gunzipSync(Buffer.from(file[1].body)).toString("utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
    expect(rows.map((r) => [r.t, r.lat])).toEqual([[p0, 38.72], [p0 + 600, 35.66]]);
  });
});
