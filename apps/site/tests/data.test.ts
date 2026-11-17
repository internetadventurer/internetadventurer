/** The sync engine and the data API: a full import with writes on, best-of lists, boundaries, incremental runs,
 * and every dashboard endpoint and download. */
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
let uid: string;
const q = async (text: string) => {
  const { withMember } = await import("../server/db/client.js");
  return withMember(uid, async (tx) => (await tx.execute(sql.raw(text))).rows as any[]);
};

beforeAll(async () => {
  h = await harness();
  await h.signIn("owner");
  uid = (await h.client.json("/api/v1/session")).user.id;
  await h.client.post("/api/authentication/update-user", { allowWrites: true });
  await h.client.post("/api/v1/sync/restart");
  await h.drain();
  expect((await h.client.post("/api/v1/lists/publish", { scopes: "all" })).status).toBe(200);
  await h.drain();
});
afterAll(async () => { await h.close(); });

describe("full sync with writes on", () => {
  it("saves liked and followed places, never the private home", async () => {
    expect((await q("select count(*) n from checkins"))[0].n).toBe(600);
    const saved = new Set((await q("select venue_id from list_items where list_id = 'self/todos'")).map((r) => r.venue_id));
    for (const v of ["v320", "v555", "v590"]) expect(saved.has(v)).toBe(true);
    expect(saved.has("vhome")).toBe(false);
    expect(h.fake.lists["self/todos"]).not.toContain("vhome");
  });

  it("publishes every qualifying place on exactly one best-of list", async () => {
    const { BEST_SQL } = await import("../server/sync/tasks.js");
    const best = (await q(`select v.id from venues v where ${BEST_SQL}`)).map((r) => r.id).sort();
    expect(best.length).toBeGreaterThan(0);
    const sc = new Map((await q(`select id, score from venues`)).map((r) => [r.id, r.score]));
    for (const v of best) expect(h.fake.venues[v].rating >= 8.8 || sc.get(v) >= 5).toBe(true);
    const ml = await q("select * from managed_lists where kind = 'best_of'");
    const on = ml.flatMap((m) => h.fake.lists[m.list_id]).sort();
    expect(on).toEqual(best);
    for (const m of ml) { expect(h.fake.lists[m.list_id].length).toBeLessThanOrEqual(200); expect(h.fake.meta[m.list_id][1]).toMatch(/^Best of /); }
    const [{ list_id: world }] = await q("select list_id from managed_lists where key = 'world'");
    const ranked = (await q(`select v.id from venues v where ${BEST_SQL} order by v.score desc, v.rating_signals desc, v.id limit 200`)).map((r) => r.id);
    expect(h.fake.meta[world][1]).toBe("Best of the World");
    expect(h.fake.lists[world]).toEqual(ranked);
    const [{ v: topRaw }] = await q("select v from kv where k = 'top_list_id'");
    const top = JSON.parse(topRaw);
    expect(h.fake.meta[top][1]).toBe("Best of My Saved Places");
    const savedSet = new Set([...h.fake.lists["self/todos"], ...h.fake.lists["self/venuelikes"]]);
    for (const v of h.fake.lists[top]) {
      expect(h.fake.venues[v].rating >= 9 && h.fake.venues[v].ratingSignals > 10 || (sc.get(v) ?? 0) >= 7).toBe(true);
      expect(savedSet.has(v)).toBe(true);
    }
  });

  it("builds Spain's boundaries once, for everyone, and assigns every Spanish place", async () => {
    const { db } = await import("../server/db/client.js");
    const st = (await db().execute(sql`select cc, status, info from atlas_countries order by cc`)).rows as any[];
    const es = st.find((r) => r.cc === "ES");
    expect(es.status).toBe("ok");
    expect(es.info.counts.province).toBe(4);
    expect(st.find((r) => r.cc === "US").status).toBe("none");
    const it = st.find((r) => r.cc === "IT");   // no geoBoundaries for Italy in the fake: regions come from OpenStreetMap
    expect(it.status).toBe("ok");
    expect(it.info.source).toBe("OpenStreetMap (Nominatim)");
    expect((await q("select count(*) n from venue_areas where cc = 'ES' and province is null"))[0].n).toBe(0);
  });

  it("runs incrementally afterwards and writes nothing new", async () => {
    const before = h.fake.writes.length;
    h.fake.checkins.push({ id: "knew", createdAt: 1999999999, venue: h.fake.venues.v1 });
    await h.client.post("/api/v1/sync/restart");
    await h.drain();
    expect((await q("select count(*) n from checkins"))[0].n).toBe(601);
    expect(h.fake.writes.length).toBe(before);
  });
});

describe("data API and downloads", () => {
  const c = () => h.client;
  it("top, best and leaderboard", async () => {
    const top = await c().json("/top/export.json");
    expect(top.length).toBeGreaterThan(0);
    expect(top.map((r: any) => r.Score)).toEqual([...top.map((r: any) => r.Score)].sort((a, b) => b - a));
    const t = await c().json("/api/v1/top");
    expect(t.total).toBe(top.length);
    expect(t.list.kind).toBe("top");
    const b = await c().json("/api/v1/best");
    expect(b.total.places).toBeGreaterThan(0);
    expect(b.regions.reduce((s: number, r: any) => s + r.places, 0)).toBe(b.total.places);
    expect(b.top.size).toBe(200);
    const cc0 = b.countries[0];
    const bp = await c().json(`/api/v1/best/places?cc=${cc0.cc}`);
    expect(bp.total).toBe(cc0.places);
    expect(bp.rows[0].Rank).toBe(1);
    expect(bp.states.reduce((s: number, x: any) => s + x.places, 0)).toBe(cc0.places);
    expect((await c().json(`/best/export.json?cc=${cc0.cc}`)).length).toBe(cc0.places);
    expect(await (await c().get("/best/export.csv?status=To+go")).text()).toMatch(/^Rank,World rank,Name/);
    expect(await (await c().get("/best/export.kml")).text()).toContain("<Placemark>");
    expect((await c().get("/best/export.xls")).status).toBe(404);
    const lb = await c().json("/api/v1/leaderboard");
    expect(lb.rows.map((r: any) => r.Score)).toEqual([...lb.rows.map((r: any) => r.Score)].sort((a, b) => b - a));
    expect((await c().json("/api/v1/leaderboard?unvisited=1")).rows.every((r: any) => r.Status !== "Visited")).toBe(true);
    expect((await c().json("/api/v1/leaderboard?scope=saved")).rows.every((r: any) => r.Saved === "Yes")).toBe(true);
    const es = await c().json("/api/v1/leaderboard?cc=ES");
    expect(es.facets.state.length).toBeGreaterThan(0);
    expect(es.rows.every((r: any) => r.cc === "ES")).toBe(true);
  });

  it("GeoJSON exports for places and lists, with Google Maps links resolved to exact places", async () => {
    // without a key: links search Google Maps by name near the place
    const g = await c().json("/best/export.geojson");
    expect(g.type).toBe("FeatureCollection");
    const f0 = g.features[0];
    expect(f0.geometry.type).toBe("Point");
    expect(f0.geometry.coordinates).toHaveLength(2);
    expect(f0.properties.Name).toBeTruthy();
    expect(f0.properties.Latitude).toBeUndefined();   // coordinates live in the geometry
    expect(f0.properties["Google Maps"]).toMatch(/^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=/);
    expect((await c().json("/top/export.geojson")).features.length).toBeGreaterThan(0);
    expect((await c().json("/checkins/export.geojson?cc=ES")).features[0].properties.venue).toBeTruthy();
    // one list as a file, every format
    const lists = (await c().json("/api/v1/lists")).lists;
    const lst = lists.find((l: any) => l.item_count > 0);
    const lg = await c().json(`/lists/export.geojson?id=${encodeURIComponent(lst.id)}`);
    expect(lg.name).toBe(lst.name);
    expect(lg.features.length).toBeGreaterThan(0);
    expect(await (await c().get(`/lists/export.csv?id=${encodeURIComponent(lst.id)}`)).text()).toMatch(/^Rank,Name/);
    expect((await c().get("/lists/export.geojson?id=nope")).status).toBe(404);
    // with a key: "open in Google Maps" resolves the venue once (IDs only, inside a box around it) and redirects there
    process.env.GOOGLE_PLACES_API_KEY = "G-KEY";
    try {
      expect((await c().json("/api/v1/public/config")).gmaps_exact).toBe(true);
      const vid = f0.properties.fsq_id;
      const r = await c().get(`/api/v1/gmaps/${vid}`);
      expect(r.status).toBe(302);
      expect(r.headers.get("location")).toMatch(/query_place_id=ChIJ-/);
      const call = h.fake.gplacesCalls.at(-1)!;
      expect(call.mask).toBe("places.id");   // the no-charge SKU
      await c().get(`/api/v1/gmaps/${vid}`);
      expect(h.fake.gplacesCalls.filter((x) => x === call || x.q === call.q)).toHaveLength(1);   // stored, not asked again
      // exports now carry the exact place
      const again = await c().json("/best/export.geojson");
      expect(again.features.find((x: any) => x.properties.fsq_id === vid).properties["Google Maps"]).toMatch(/query_place_id=ChIJ-/);
      expect((await c().get("/api/v1/gmaps/not%20a%20venue")).status).toBe(400);
    } finally { delete process.env.GOOGLE_PLACES_API_KEY; }
  });

  it("atlas", async () => {
    const es = (await c().json("/api/v1/atlas")).countries.find((x: any) => x.cc === "ES");
    expect(es.atlas).toBe("ok");
    expect(es.coverage.region.total).toBe(2);
    expect(es.coverage.province.total).toBe(4);
    const a = await c().json("/api/v1/atlas/ES");
    expect(a.status).toBe("ok");
    expect(a.areas.length).toBe(2);
    expect(a.scope.checkins).toBeGreaterThan(0);
    const ap = await c().json(`/api/v1/atlas/ES?region=${encodeURIComponent(a.areas[0].key)}`);
    expect(ap.level).toBe("province");
    expect(ap.areas.length).toBe(2);
    expect(ap.areas.reduce((s: number, x: any) => s + (x.best_total ?? 0), 0)).toBe(a.areas[0].best_total ?? 0);
    const shp = await c().json("/api/v1/atlas/ES/shapes?level=province");
    expect(shp.features.length).toBe(4);
    expect(Object.keys(shp.features[0].properties)).toEqual(expect.arrayContaining(["been", "best_total", "top"]));
    expect((await c().json("/api/v1/atlas/US")).status).toBe("none");
    for (const f of ["csv", "json", "geojson", "kml"]) expect((await c().get(`/atlas/export.${f}?cc=ES&level=province`)).status).toBe(200);
    expect(await (await c().get("/atlas/export.csv?cc=ES&level=province&only=unvisited")).text()).toMatch(/^Country,/);
  });

  it("overview, globe and the checkin explorer", async () => {
    const ov = await c().json("/api/v1/overview");
    const hl = ov.headline;
    expect(hl.reach.countries).toBe(4);
    expect(hl.reach.km).toBeGreaterThan(0);
    expect(hl.activity.checkins).toBe(601);
    expect(hl.records.first.name).toBeTruthy();
    const gl = (await c().json("/api/v1/globe")).countries;
    expect(gl.find((g: any) => g.cc === "ES").iso_n3).toBe("724");
    expect(ov.graphs.punchcard.length).toBe(7);
    expect(ov.graphs.cumulative.countries.at(-1)).toBe(4);
    for (const qs of ["", "region=Europe", "cc=ES", "cc=ES&state=%28none%29", "group=Food", "year=2011",
                      "region=Europe&year=2011&group=Bars+%26+Nightlife", "chain=Venue+1", "q=Venue+1", "venue=v1",
                      "category=Pizza+Place&year=2011"]) {
      const r = await c().json(`/api/v1/checkins?${qs}`);
      const g = await c().json(`/api/v1/checkins/geo?${qs}`);
      expect(g.format).toBe("places-v1");
      expect(g.rows.reduce((s: number, row: any[]) => s + row[2], 0), qs).toBe(r.agg.checkins);
    }
    const j = await c().json("/api/v1/checkins");
    expect(j.child_label).toBe("Region");
    expect(j.children.reduce((s: number, ch: any) => s + ch.n, 0)).toBe(601);
    const jc = await c().json("/api/v1/checkins?cc=ES&year=2011");
    expect(jc.child_label).toBe("State / province");
    expect(jc.months.length).toBeGreaterThan(0);
    const csv = await c().get("/checkins/export.csv?cc=ES&year=2011");
    expect(csv.headers.get("content-disposition")).toContain("attachment");
    const lines = (await csv.text()).trim().split(/\r?\n/);
    expect(lines[0]).toMatch(/^checkin_id,/);
    expect(lines.slice(1).every((l) => l.includes(",ES,") && l.includes(",2011,"))).toBe(true);
    const all = (await c().json("/checkins/export.json")).count;
    let byRegion = 0;
    for (const r of ["Europe", "Asia", "USA", "Unknown", "Americas (ex-USA)", "Middle East & Africa", "Oceania"])
      byRegion += (await c().json(`/checkins/export.json?region=${encodeURIComponent(r)}`)).count;
    expect(all).toBe(601);
    expect(byRegion).toBe(601);
    const kml = await (await c().get("/checkins/export.kml?cc=JP")).text();
    expect(kml).toMatch(/^<\?xml/);
    expect(kml).toContain("<TimeStamp>");
    for (const p of ["/api/v1/places", "/api/v1/places/geo", "/api/v1/explore/hotspots", "/api/v1/lists", "/api/v1/lists/self/todos", "/api/v1/status"])
      expect((await c().get(p)).status, p).toBe(200);
  });
});
