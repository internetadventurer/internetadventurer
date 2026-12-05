/**
 * @purpose What apps see near home: places, check-ins, stats, haunts, the map and popular all leave out the privacy
 *   zones by default; a wider area when the member chooses it; raw only when the member allows it; and the member's
 *   own haunts can show either view.
 * @why A check-in history is a map of someone's home. The filter must hold on every endpoint, not just one.
 */
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
let key = "", home: { id: string; name: string; lat: number; lng: number }, uid = "";
const ext = async (path: string) => { const r = await h.newClient().req(`/api/external/v1${path}`, { headers: { authorization: `Bearer ${key}` } }); return { status: r.status, body: await r.json() }; };

beforeAll(async () => {
  h = await harness();
  await h.signIn("owner");
  uid = (await h.client.json("/api/v1/session")).user.id;
  await h.client.post("/api/v1/sync/restart");
  await h.drain();
  const app = (await (await h.client.post("/api/v1/developer/apps", { name: "Privacy test", website: "https://example.com" })).json()).id;
  key = (await (await h.client.post(`/api/v1/developer/apps/${app}/keys`, { name: "k", scopes: ["places", "checkins", "stats"] })).json()).key;
  // the most visited place becomes "home": a privacy zone around it
  const { withMember, queryRows } = await import("../server/db/client.js");
  [home] = await withMember(uid, (tx) => queryRows<any>(tx, sql`select v.id, v.name, v.lat, v.lng from venues v join checkins k on k.venue_id = v.id
    where v.lat is not null group by v.user_id, v.id order by count(*) desc limit 1`));
  expect((await h.client.post("/api/v1/privacy-zones", { name: "Home", lat: home.lat, lng: home.lng, radius_m: 200 })).status).toBeLessThan(300);
});
afterAll(async () => { await h.close(); });

describe("the privacy view near home", () => {
  it("leaves the zone out of places, stats and haunts by default, and refuses raw until allowed", async () => {
    const places = await ext(`/places?q=${encodeURIComponent(home.name)}`);
    expect(places.body.places.map((p: any) => p.id)).not.toContain(home.id);
    const stats = await ext("/stats");
    expect(stats.body).toMatchObject({ privacy: "filtered", filter: "zones", zones: 1 });
    const haunts = await ext("/haunts");
    expect(haunts.body.places.map((p: any) => p.id)).not.toContain(home.id);
    expect((await ext("/places?privacy=raw")).status).toBe(403);
    expect((await ext("/haunts?privacy=sideways")).status).toBe(400);

    expect(await h.client.json("/api/v1/account/api-privacy", { method: "PUT", json: { allow_raw: true } })).toMatchObject({ filter: "zones", allow_raw: true });
    const raw = await ext(`/places?privacy=raw&q=${encodeURIComponent(home.name)}`);
    expect(raw.body.places.map((p: any) => p.id)).toContain(home.id);
    const rawStats = await ext("/stats?privacy=raw");
    expect(rawStats.body.privacy).toBe("raw");
    expect((await ext("/haunts?privacy=raw")).body.places[0].id).toBe(home.id);
  });

  it("widens the filter to an area around home when chosen", async () => {
    const before = (await ext("/stats")).body.stats.checkins;
    await h.client.json("/api/v1/account/api-privacy", { method: "PUT", json: { filter: "area", area_km: 50 } });
    const after = await ext("/stats");
    expect(after.body).toMatchObject({ filter: "area", area_km: 50 });
    expect(after.body.stats.checkins).toBeLessThan(before);
    await h.client.json("/api/v1/account/api-privacy", { method: "PUT", json: { filter: "zones", area_km: 99 } });
    expect((await h.client.json("/api/v1/account/api-privacy")).area_km).toBe(50);   // clamped, kept from before
  });

  it("lets the member see their own haunts raw or filtered, with patterns in words", async () => {
    const mine = await h.client.json("/api/v1/haunts?privacy=raw");
    expect(mine.places[0]).toMatchObject({ id: home.id });
    expect(mine.week).toHaveLength(7);
    const filtered = await h.client.json("/api/v1/haunts");
    expect(filtered.places.map((p: any) => p.id)).not.toContain(home.id);
    const { pattern } = await import("../server/features/haunts.js");
    expect(pattern([0, 0, 0, 0, 0, 0, 6], { morning: 5, evening: 1 }, 6)).toBe("Usually Saturday mornings");
    expect(pattern([0, 3, 3, 3, 3, 3, 0], { evening: 12, morning: 3 }, 15)).toBe("Weekday evenings");
    expect(pattern([1, 1, 1, 1, 0, 0, 0], { morning: 2, evening: 2 }, 4)).toBeNull();
  });
});
