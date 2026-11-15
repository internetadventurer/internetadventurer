/** Trips inferred from checkins: homes over time, nearby cities as one area, trip boundaries, edits, journals,
 * photos, sharing, KML and public counts. */
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

const PLACES: Record<string, [string, number, number]> = {
  Madrid: ["ES", 40.4168, -3.7038], Toledo: ["ES", 39.8628, -4.0273], Kyoto: ["JP", 35.0116, 135.7681],
  Osaka: ["JP", 34.6937, 135.5023], Nara: ["JP", 34.6851, 135.8048], Paris: ["FR", 48.8566, 2.3522],
  London: ["GB", 51.5072, -0.1276], Tokyo: ["JP", 35.6762, 139.6503], "San Francisco": ["US", 37.7749, -122.4194],
  Oakland: ["US", 37.8044, -122.2712], "Los Angeles": ["US", 34.0522, -118.2437] };

const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const span = (start: string, n: number, city: string, k = 2) => Array.from({ length: n }, (_, i) => [addDays(start, i), city, k] as [string, string, number]);

function history() {
  let h = span("2020-01-01", 181, "Madrid").filter(([d]) => !((d >= "2020-03-05" && d <= "2020-03-09") || (d >= "2020-04-01" && d <= "2020-04-06")
    || (d >= "2020-05-01" && d <= "2020-05-12") || d === "2020-02-10"));
  h.push(["2020-02-10", "Toledo", 2]);                       // day trip, ~70 km: not a trip at 80 km
  h.push(...span("2020-03-05", 2, "Kyoto"), ...span("2020-03-07", 2, "Osaka"), ...span("2020-03-09", 1, "Nara"));
  h.push(...span("2020-04-01", 3, "Paris"), ...span("2020-04-04", 3, "London"));
  h.push(["2020-05-01", "Tokyo", 2], ["2020-05-08", "Tokyo", 2]);   // 7 days without checkins: two trips
  h.push(...span("2020-07-01", 120, "San Francisco"));               // moved
  h = h.filter(([d, c]) => !(c === "San Francisco" && d >= "2020-08-10" && d <= "2020-08-12"));
  h.push(...span("2020-08-10", 3, "Los Angeles"), ["2020-08-20", "Oakland", 2]);
  return h.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

let h: Awaited<ReturnType<typeof harness>>;
let withMember: typeof import("../server/db/client.js").withMember;
let trips: typeof import("../server/features/trips.js");
let upsertVenue: typeof import("../server/sync/venues.js").upsertVenue;

async function member(id: string) {
  const { db } = await import("../server/db/client.js");
  const { user } = await import("../server/db/schema.js");
  await db().insert(user).values({ id, name: id, email: `${id}@x.invalid`, role: "member" }).onConflictDoNothing();
}

async function build(uid: string, days: [string, string, number][]) {
  await withMember(uid, async (tx) => {
    let n = 0;
    for (const [day, city, k] of days) {
      const [cc, lat, lng] = PLACES[city];
      for (let j = 0; j < k; j++) {
        n++;
        const vid = `${city.slice(0, 3)}${j % 3}`;
        await upsertVenue(tx, { id: vid, name: `${city} spot ${j % 3}`, categories: [{ name: "Café" }],
          location: { lat: lat + 0.01 * (j % 3), lng, city, cc } });
        const ts = Date.parse(`${day}T${String(9 + 3 * j).padStart(2, "0")}:00:00Z`) / 1000;
        const id = `c${String(n).padStart(5, "0")}`;
        const raw: any = { id, createdAt: ts };
        if (city === "Kyoto" && j === 0) {
          raw.with = [{ id: "u1", firstName: "Ana", lastName: "Bravo" }];
          raw.photos = { count: 1, items: [{ id: `p${n}`, prefix: "https://fastly.4sqi.net/img/general/", suffix: `/k${n}.jpg`, width: 800, height: 600 }] };
        }
        await tx.execute(sql`insert into checkins(id, created_at, tz_offset, venue_id, shout, raw)
          values (${id}, ${ts}, 0, ${vid}, ${city === "Kyoto" && j === 1 ? "Temples!" : null}, ${JSON.stringify(raw)})`);
      }
    }
  });
}

beforeAll(async () => {
  h = await harness();
  ({ withMember } = await import("../server/db/client.js"));
  trips = await import("../server/features/trips.js");
  ({ upsertVenue } = await import("../server/sync/venues.js"));
});
afterAll(async () => { await h.close(); });

describe("trip inference", () => {
  it("finds homes, trips, edits, journals, photos and KML", async () => {
    await member("t1");
    await build("t1", history());
    await withMember("t1", async (tx) => {
      let data = await trips.compute(tx);
      expect(data.homes.map((x: any) => x.name)).toEqual(["Madrid", "San Francisco"]);
      expect(data.homes[1].from).toBe("2020-07");
      const ts = [...data.trips].sort((a, b) => a.start_ts - b.start_ts);
      expect(ts.map((t) => [t.start, t.end])).toEqual([["2020-03-05", "2020-03-09"], ["2020-04-01", "2020-04-06"],
        ["2020-05-01", "2020-05-01"], ["2020-05-08", "2020-05-08"], ["2020-08-10", "2020-08-12"]]);   // no Toledo, no Oakland
      const [kansai, euro] = ts;
      expect(new Set(kansai.stops.map((s: any) => s.area)).size).toBe(1);
      expect(kansai).toMatchObject({ name: "Kyoto, Japan", days: 5, countries: ["Japan"] });
      expect(new Set(euro.countries)).toEqual(new Set(["France", "United Kingdom"]));
      expect(euro.name).toContain("Paris");
      expect(euro.name).toContain("London");
      expect(ts[4].home).toBe("San Francisco");
      expect(ts[0].home).toBe("Madrid");
      expect(data.years[0]).toMatchObject({ year: 2020, trips: 5, days: 5 + 6 + 1 + 1 + 3 });
      // adjustable thresholds
      await trips.saveSettings(tx, { away_km: 50 });
      expect((await trips.compute(tx)).trips.some((t) => t.start === "2020-02-10")).toBe(true);
      expect((await trips.saveSettings(tx, { away_km: 5, gap_days: 99 })).gap_days).toBe(30);   // clamped
      expect(await trips.saveSettings(tx, {})).toEqual(trips.DEFAULTS);                         // reset
      await trips.saveSettings(tx, { gap_days: 8 });
      expect((await trips.compute(tx)).trips.filter((t) => t.start.startsWith("2020-05")).length).toBe(1);
      await trips.saveSettings(tx, {});
      // edits survive recomputes
      data = await trips.cached(tx);
      const [tok1, tok2] = [...data.trips].sort((a, b) => a.start_ts - b.start_ts).filter((t) => t.start.startsWith("2020-05"));
      await trips.applyEdit(tx, tok1.id, "merge_next", {}, data);
      await trips.applyEdit(tx, kansai.id, "rename", { name: "Kansai with Ana" }, data);
      await trips.applyEdit(tx, ts[4].id, "hide", { hidden: true }, data);
      data = await trips.cached(tx);
      const by = Object.fromEntries(data.trips.map((t) => [t.id, t]));
      expect(by[tok1.id]).toMatchObject({ end: "2020-05-08", merged: true });
      expect(by[tok2.id]).toBeUndefined();
      expect(by[kansai.id]).toMatchObject({ name: "Kansai with Ana", auto_name: "Kyoto, Japan" });
      expect(by[ts[4].id].hidden).toBe(true);
      expect(data.totals.trips).toBe(3);
      const osaka = (await trips.checkinsOf(tx, by[kansai.id])).find((c) => c.city === "Osaka")!;
      await trips.applyEdit(tx, kansai.id, "split", { checkin_id: osaka.id }, data);
      data = await trips.cached(tx);
      expect(data.trips.map((t) => t.start)).toEqual(expect.arrayContaining(["2020-03-05", "2020-03-07"]));
      await expect(trips.applyEdit(tx, kansai.id, "split", { checkin_id: kansai.id }, data)).rejects.toThrow(/after the first/);
      // journal: day-by-day text, shouts, who you were with, photos
      const k = data.trips.find((t) => t.id === kansai.id)!;
      const j = await trips.journal(tx, k);
      expect(j.intro).toMatch(/^From Madrid/);
      expect(j.people).toContain("Ana Bravo");
      expect(j.photos).toBe(2);
      expect(j.days[0].text).toMatch(/^Day 1, Thursday: Kyoto\./);
      expect(j.days[0].text).toContain("With Ana Bravo");
      expect(j.days.some((d: any) => d.entries.some((e: any) => e.shout === "Temples!"))).toBe(true);
      const pub = await trips.journal(tx, k, true);
      expect(pub.people).toEqual(["Ana"]);
      expect(pub.intro).not.toContain("Madrid");
      // photos: per year and per trip
      expect((await trips.photosFor(tx, { year: 2020 })).length).toBe(2);
      expect((await trips.photosFor(tx, { trip: k })).length).toBe(2);
      expect(await trips.photosFor(tx, { year: 2019 })).toEqual([]);
      expect((await trips.photosFor(tx, { trip: k }))[0].filename).toMatch(/^2020-03-06_Kyoto-spot-0_/);
      // KML: a folder per visible trip
      const x = await trips.kml(tx, data);
      expect(x.match(/<Folder>/g)!.length).toBe(data.totals.trips);
      expect(x).toContain("<LineString>");
      expect(x).not.toContain("Los Angeles");
      expect(trips.publicCounts(data)).toEqual({ total: data.totals.trips, days: data.totals.days,
        years: [{ year: 2020, trips: data.totals.trips, days: data.totals.days }] });
    });
  });

  it("ignores country and state checkins made in the same country", async () => {
    await member("t2");
    await build("t2", history());
    await withMember("t2", async (tx) => {
      const before = (await trips.compute(tx)).trips.map((t) => [t.start, t.end]);
      const add = async (id: string, day: string, hour: number, vid: string, name: string, cat: string, cc: string, lat: number, lng: number, state?: string) => {
        await upsertVenue(tx, { id: vid, name, categories: [{ name: cat }], location: { lat, lng, state, cc } });
        await tx.execute(sql`insert into checkins(id, created_at, tz_offset, venue_id, raw)
          values (${id}, ${Date.parse(`${day}T${String(hour).padStart(2, "0")}:00:00Z`) / 1000}, 0, ${vid}, ${JSON.stringify({ id })})`);
      };
      await add("x1", "2020-09-05", 20, "usa", "United States", "Country", "US", 39.83, -98.58);
      await add("x2", "2020-09-06", 20, "cal", "California", "State", "US", 37.18, -119.47, "California");
      await add("x3", "2020-08-11", 22, "fla", "Florida", "State", "US", 27.99, -81.76, "Florida");
      await add("x4", "2020-03-05", 1, "jpn", "Japan", "Country", "JP", 36.2, 138.25);
      const after = (await trips.compute(tx)).trips;
      expect(after.map((t) => [t.start, t.end])).toEqual(before);
      expect(after.find((t) => t.start === "2020-03-05")!.checkins).toBe(11);
      expect(trips.isRegion({ venue: "Japan", cc: "JP", category: null, city: null, state: null })).toBe(true);
      expect(trips.isRegion({ venue: "Japan House", cc: "JP", category: "Museum", city: "Tokyo", state: null })).toBe(false);
    });
  });
});

describe("trips API", () => {
  it("lists, edits, exports, shares journals and publishes counts only", async () => {
    const { db } = await import("../server/db/client.js");
    await db().execute(sql`delete from "user"`);   // the first account to sign in becomes the administrator
    await h.signIn("owner");
    await h.client.post("/api/v1/sync/restart");
    await h.drain();
    const c = h.client;
    const d = await c.json("/api/v1/trips");
    expect(d.settings).toEqual({ away_km: 80, merge_km: 150, gap_days: 4 });
    expect(d.homes.length).toBeGreaterThan(0);
    expect(d.trips.length).toBeGreaterThan(0);
    const t = d.trips[0];
    const detail = await c.json(`/api/v1/trips/${t.id}`);
    expect(detail.checkins.length).toBeGreaterThan(0);
    expect(detail.share).toBeNull();
    expect((await c.get("/api/v1/trips/nope")).status).toBe(404);
    expect((await c.post(`/api/v1/trips/${t.id}/fly`)).status).toBe(400);
    const r = await c.json(`/api/v1/trips/${t.id}/rename`, { method: "POST", json: { name: "Best week" } });
    expect(r.trips.find((x: any) => x.id === t.id).name).toBe("Best week");
    expect((await c.json("/api/v1/trips/settings", { method: "POST", json: { settings: { away_km: 300 } } })).settings.away_km).toBe(300);
    await c.post("/api/v1/trips/settings", { settings: null });
    const k = await c.get("/trips/export.kml");
    expect(k.headers.get("content-disposition")).toContain("attachment");
    expect(await k.text()).toContain("<Folder>");
    expect((await (await c.get(`/trips/export.kml?id=${t.id}`)).text()).match(/<Folder>/g)!.length).toBe(1);
    const years = await c.json("/api/v1/photos");
    expect(years.total).toBe(30);
    expect((await c.json(`/api/v1/photos?year=${years.years[0].year}`)).photos[0].filename).toMatch(/\.jpg$/);
    expect((await c.get("/api/v1/photos/nope")).status).toBe(404);
    // share one journal by unlisted link: anyone with it sees first names only
    let withPeople = t;
    for (const x of d.trips) if ((await c.json(`/api/v1/trips/${x.id}`)).journal.people.length) { withPeople = x; break; }
    const share = (await c.json(`/api/v1/trips/${withPeople.id}/share`, { method: "POST", json: { shared: true } })).share;
    expect(share).toMatch(/^\/j\//);
    const anon = h.newClient();
    const pub = await anon.json(`/api/v1/public/journals/${share.slice(3)}`);
    expect(pub.author.name).toBe("D");
    expect(pub.journal.people.every((n: string) => !n.includes(" "))).toBe(true);
    expect((await anon.get("/api/v1/trips")).status).toBe(401);
    await c.post(`/api/v1/trips/${withPeople.id}/share`, { shared: false });
    expect((await anon.get(`/api/v1/public/journals/${share.slice(3)}`)).status).toBe(404);
    // public profile: counts only
    const prof = await anon.json("/api/v1/community/explorers/d-owner");
    expect(prof.trips.total).toBeGreaterThanOrEqual(1);
    expect(Object.keys(prof.trips.years[0]).sort()).toEqual(["days", "trips", "year"]);
    expect(JSON.stringify(prof.trips)).not.toMatch(/stops|name/);
  });
});
