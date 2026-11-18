/** The location layer: device tokens, every tracker protocol, dedupe, impossible travel, privacy zones, compaction into
 * monthly Parquet on object storage (DuckDB), history across both, GPX and GeoJSON exports, and deletion. */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FAKE_PORT } from "./setup.js";
import { harness } from "./harness.js";

const fake = `http://127.0.0.1:${FAKE_PORT}`;
beforeAll(() => { Object.assign(process.env, { S3_ENDPOINT: `${fake}/s3`, S3_BUCKET: "ia", S3_ACCESS_KEY_ID: "k", S3_SECRET_ACCESS_KEY: "s", CRON_SECRET: "cron" }); });
afterAll(() => { for (const k of ["S3_ENDPOINT", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "CRON_SECRET"]) delete process.env[k]; });
let h: Awaited<ReturnType<typeof harness>>;
beforeEach(async () => { h = await harness({ points: true }); });
afterEach(async () => { await h.close(); });

const now = () => Math.floor(Date.now() / 1000);
async function device(kind: string, name = kind) {
  const r = await h.client.post("/api/v1/devices", { kind, name });
  expect(r.status).toBe(201);
  return (await r.json()) as { id: string; token: string };
}
const tracker = (path: string, init: RequestInit = {}) => h.newClient().req(path, init);

describe("location layer", () => {
  it("takes points from every tracker protocol with a per-device token, and refuses bad or revoked tokens", async () => {
    await h.signIn("owner");
    const t0 = now() - 3600;
    const ot = await device("owntracks", "Phone");
    const r1 = await tracker("/api/v1/ingest/owntracks", { method: "POST", headers: { "content-type": "application/json", authorization: `Basic ${Buffer.from(`me:${ot.token}`).toString("base64")}` },
      body: JSON.stringify({ _type: "location", lat: 40.7128, lon: -74.006, tst: t0, acc: 10, vel: 36 }) });
    expect(r1.status).toBe(200);
    expect(await r1.json()).toEqual([]);
    const ov = await device("overland");
    const r2 = await tracker("/api/v1/ingest/overland", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${ov.token}` },
      body: JSON.stringify({ locations: [{ type: "Feature", geometry: { type: "Point", coordinates: [-74.0, 40.72] }, properties: { timestamp: new Date((t0 + 60) * 1000).toISOString(), horizontal_accuracy: 5 } }] }) });
    expect(await r2.json()).toEqual({ result: "ok" });
    const gl = await device("gpslogger");
    expect((await tracker(`/api/v1/ingest/gpslogger?token=${gl.token}&lat=40.73&lon=-73.99&timestamp=${t0 + 120}&acc=8`)).status).toBe(200);
    const tc = await device("traccar");
    expect((await tracker(`/api/v1/ingest/traccar?id=${tc.token}&lat=40.74&lon=-73.98&timestamp=${t0 + 180}&speed=10`)).status).toBe(200);
    const ha = await device("homeassistant");
    expect((await tracker("/api/v1/ingest/homeassistant", { method: "POST", headers: { "content-type": "application/json", "x-api-key": ha.token },
      body: JSON.stringify({ latitude: 40.75, longitude: -73.97, gps_accuracy: 12, timestamp: t0 + 240 }) })).status).toBe(200);
    // the same point twice is kept once
    await tracker(`/api/v1/ingest/gpslogger?token=${gl.token}&lat=40.73&lon=-73.99&timestamp=${t0 + 120}`);
    const recent = await h.client.json(`/api/v1/points/recent?from=${t0 - 10}&to=${now()}`);
    expect(recent.points.map((p: any) => p.t)).toEqual([t0, t0 + 60, t0 + 120, t0 + 180, t0 + 240]);
    expect(recent.points[0].speed).toBeCloseTo(10, 1);   // OwnTracks km/h → m/s
    const devs = (await h.client.json("/api/v1/devices")).devices;
    expect(devs.find((d: any) => d.id === gl.id).points).toBe(1);
    expect(JSON.stringify(devs)).not.toContain("iad_");   // tokens are never shown again
    expect((await tracker("/api/v1/ingest/owntracks", { method: "POST", headers: { authorization: "Bearer iad_nope" } })).status).toBe(401);
    expect((await h.client.req(`/api/v1/devices/${gl.id}`, { method: "DELETE" })).status).toBe(200);
    expect((await tracker(`/api/v1/ingest/gpslogger?token=${gl.token}&lat=1&lon=1`)).status).toBe(401);
    expect((await tracker(`/api/v1/ingest/nope?token=${ot.token}`)).status).toBe(404);
  });

  it("flags impossible travel, keeps late offline batches, and hides privacy zones", async () => {
    await h.signIn("owner");
    const d = await device("points");
    const t0 = now() - 7200;
    const send = (ps: any[]) => tracker("/api/v1/ingest/points", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${d.token}` }, body: JSON.stringify({ points: ps }) });
    await send([{ t: t0, lat: 51.5074, lng: -0.1278 }, { t: t0 + 600, lat: 35.6762, lng: 139.6503 }]);   // London then Tokyo ten minutes later
    await send([{ t: t0 - 3600, lat: 51.5, lng: -0.12 }, { t: t0 - 1800, lat: 51.51, lng: -0.13 }]);       // a late offline batch: possible
    const r = await h.client.json(`/api/v1/points/recent?from=${t0 - 7200}&to=${now()}`);
    expect(r.points.map((p: any) => p.t)).toEqual([t0 - 3600, t0 - 1800, t0]);   // Tokyo held out, the late batch kept
    const z = await (await h.client.post("/api/v1/privacy-zones", { name: "Home", lat: 51.5, lng: -0.12 })).json();
    expect(z.radius_m).toBe(500);
    const hidden = await h.client.json(`/api/v1/points/recent?from=${t0 - 7200}&to=${now()}`);
    expect(hidden.points.map((p: any) => p.t)).toEqual([t0 - 1800, t0]);
    expect((await h.client.post("/api/v1/privacy-zones", { name: "x", lat: 200, lng: 0 })).status).toBe(400);
  });

  it("finds visits in points, matches them to a check-in, and keeps the member's corrections", async () => {
    const { detectStays } = await import("../server/features/visits.js");
    // 20 minutes at one spot, a walk, 5 minutes elsewhere (too short), then 15 minutes back at the first spot within the hour
    const at = (t: number, lat: number, lng: number) => ({ t, lat, lng });
    const base = 1_700_000_000;
    const ps = [...Array.from({ length: 21 }, (_, i) => at(base + i * 60, 40.4168 + (i % 2) * 0.0002, -3.7038)),
      ...Array.from({ length: 6 }, (_, i) => at(base + 1300 + i * 60, 40.43, -3.69)),
      ...Array.from({ length: 16 }, (_, i) => at(base + 2000 + i * 60, 40.4169, -3.7037))];
    const stays = detectStays(ps);
    expect(stays).toHaveLength(1);   // the return visit merges into the first stay
    expect(stays[0]).toMatchObject({ start: base, end: base + 2000 + 15 * 60 });

    await h.signIn("owner");
    const d = await device("points");
    const t0 = now() - 3 * 3600;
    const send = (pts: any[]) => tracker("/api/v1/ingest/points", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${d.token}` }, body: JSON.stringify({ points: pts }) });
    // a stay with no known place, then one where the member checks in
    await send(Array.from({ length: 15 }, (_, i) => ({ t: t0 + i * 60, lat: 41.3851, lng: 2.1734 })));
    const t1 = now() - 1200;   // ends 6 minutes before the check-in below
    await send(Array.from({ length: 15 }, (_, i) => ({ t: t1 + i * 60, lat: 41.4036, lng: 2.1744 })));
    await h.client.json("/api/v1/checkin", { method: "POST", json: { name: "Sagrada Família", lat: 41.4036, lng: 2.1744 } });
    const found = await h.client.json(`/api/v1/points/visits?from=${t0 - 60}&to=${now()}`, { method: "POST" });
    expect(found).toMatchObject({ stays: 2, added: 2, kept: 0 });
    let vs = (await h.client.json(`/api/v1/visits?from=${t0 - 60}&to=${now()}`)).visits;
    expect(vs.map((v: any) => [v.name, v.confidence])).toEqual([[null, 0.1], ["Sagrada Família", 0.95]]);
    expect(vs[1].reason).toBe("You checked in here during this stay.");
    // the member names the first; a rebuild keeps it
    await h.client.req(`/api/v1/visits/${vs[0].id}`, { method: "PATCH", json: { name: "Barceloneta beach" } });
    expect(await h.client.json(`/api/v1/points/visits?from=${t0 - 60}&to=${now()}`, { method: "POST" })).toMatchObject({ added: 1, kept: 1 });
    vs = (await h.client.json(`/api/v1/visits?from=${t0 - 60}&to=${now()}`)).visits;
    expect(vs[0]).toMatchObject({ name: "Barceloneta beach", corrected: true, confidence: 1, reason: "You set this." });
    // add one by hand; the month view counts visits and check-ins per day
    expect((await h.client.post("/api/v1/visits", { start_t: t0 - 7200, end_t: t0 - 6000, lat: 41.38, lng: 2.17, name: "Breakfast" })).status).toBe(201);
    expect((await h.client.post("/api/v1/visits", { start_t: t0, end_t: t0 - 10, name: "x", lat: 1, lng: 1 })).status).toBe(400);
    const ym = new Date(now() * 1000).toISOString().slice(0, 7);
    const m = await h.client.json(`/api/v1/timeline?month=${ym}`);
    expect(m.days.reduce((a: number, d: any) => a + d.visits, 0)).toBe(3);
    expect(m.days.reduce((a: number, d: any) => a + d.checkins, 0)).toBe(1);
    expect((await h.client.get("/api/v1/timeline?month=2024-13")).status).toBe(400);
  });

  it("a removed import disappears from history at once, and compaction rewrites its months without it", async () => {
    await h.signIn("owner");
    const d = await device("points");
    const old = Date.UTC(2024, 4, 10) / 1000;
    await tracker("/api/v1/ingest/points", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${d.token}` },
      body: JSON.stringify({ points: [{ t: old, lat: 48.85, lng: 2.35 }] }) });
    const imp = await h.client.json("/api/v1/imports", { method: "POST", json: { kind: "gpx", name: "may.gpx", bytes: 1 } });
    await h.client.json(`/api/v1/imports/${imp.id}/batch`, { method: "POST", json: { seq: 0, points: [[old + 60, 48.86, 2.36], [old + 120, 48.87, 2.37]] } });
    await h.client.json(`/api/v1/imports/${imp.id}/done`, { method: "POST", json: {} });
    const cron = () => h.newClient().req("/api/v1/points/compact", { headers: { authorization: "Bearer cron" } }).then((r) => r.json());
    expect(await cron()).toMatchObject({ points: 3 });
    const hist = async () => (await h.client.json(`/api/v1/points/history?from=${old - 10}&to=${old + 600}&every=1`)).points.length;
    expect(await hist()).toBe(3);
    await h.client.req(`/api/v1/imports/${imp.id}`, { method: "DELETE" });
    expect(await hist()).toBe(1);   // hidden at once
    expect(await cron()).toMatchObject({ purged: 1 });
    expect(await hist()).toBe(1);
    expect((await h.client.json("/api/v1/imports")).imports).toEqual([]);   // deleted
  });

  it("compacts old points into monthly Parquet on object storage and reads history across both", async () => {
    await h.signIn("owner");
    const d = await device("points");
    const old = Date.UTC(2024, 4, 10) / 1000;   // May 2024
    const send = (ps: any[]) => tracker("/api/v1/ingest/points", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${d.token}` }, body: JSON.stringify({ points: ps }) });
    await send(Array.from({ length: 50 }, (_, i) => ({ t: old + i * 60, lat: 48.85 + i * 0.0001, lng: 2.35, alt: 35 })));
    await send([{ t: Date.UTC(2024, 5, 2) / 1000, lat: 48.86, lng: 2.34 }, { t: now() - 600, lat: 48.87, lng: 2.33 }]);
    const cron = await h.newClient().req("/api/v1/points/compact", { headers: { authorization: "Bearer cron" } });
    expect(await cron.json()).toMatchObject({ members: 1, points: 51, purged: 0 });
    const me = await h.client.json("/api/v1/session");
    expect(h.fake.s3.has(`points/${me.user.id}/2024-05.parquet`)).toBe(true);
    expect(h.fake.s3.has(`points/${me.user.id}/2024-06.parquet`)).toBe(true);
    // a second, late batch for May merges into the same file
    await send([{ t: old + 3600 * 5, lat: 48.9, lng: 2.3 }]);
    await h.newClient().req("/api/v1/points/compact", { headers: { authorization: "Bearer cron" } });
    const all = await h.client.json(`/api/v1/points/history?from=${old - 10}&to=${now()}&every=1`);
    expect(all.points.length).toBe(53);
    expect(all.points.at(-1).lat).toBeCloseTo(48.87);   // the recent, not-yet-compacted point is included
    const thin = await h.client.json(`/api/v1/points/history?from=${old - 10}&to=${old + 3000}&every=600`);
    expect(thin.points.length).toBe(5);
    const days = await h.client.json(`/api/v1/points/days?from=${old - 10}&to=${now()}`);
    expect(days.days[0]).toMatchObject({ day: "2024-05-10", n: 51 });
    const heat = await h.client.json(`/api/v1/points/heat?from=${old - 10}&to=${old + 86400}`);
    expect(heat.cells[0].n).toBeGreaterThan(1);
    const gpx = await h.client.req(`/api/v1/points/export.gpx?from=${old - 10}&to=${old + 86400}`);
    expect(gpx.headers.get("content-type")).toContain("gpx");
    expect((await gpx.text()).match(/<trkpt /g)!.length).toBe(51);
    const gj = await h.client.json(`/api/v1/points/export.geojson?from=${old - 10}&to=${old + 86400}`);
    expect(gj.features[0].geometry.coordinates[0]).toEqual([2.35, 48.85, 35]);
    expect((await h.newClient().req("/api/v1/points/compact", { headers: { authorization: "Bearer wrong" } })).status).toBe(401);
    expect((await h.newClient().req(`/api/v1/points/history`)).status).toBe(401);
  });
});
