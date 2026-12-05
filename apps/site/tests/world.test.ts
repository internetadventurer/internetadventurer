/** The world's designated places: UNESCO in full (categories from the selection criteria, sites in danger, the
 * Tentative List, Biosphere Reserves, Global Geoparks), park systems by country, trails and scenic routes (lengths from
 * Wikidata or an OpenStreetMap relation's tag, never its geometry), landing pages, place pages, fun-fact counts,
 * members' progress, and "This weekend" with members like you, seasons and holidays. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
beforeEach(async () => { h = await harness(); });
afterEach(async () => { await h.close(); });

async function exec(q: (sql: any) => any) {
  const { sql } = await import("drizzle-orm");
  const { db } = await import("../server/db/client.js");
  return (await db().execute(q(sql))).rows as any[];
}
async function load() {
  const ref = await import("../server/features/reference.js");
  return (await ref.longTick(120_000)).ran.join("\n");
}

describe("the world's designated places", () => {
  it("loads UNESCO in full, park systems and trails as pages and an index, step by step", async () => {
    const ran = await load();
    expect(ran).toMatch(/world classes: \{"designations":5,"national":3,"equivalent":1,"trails":3/);
    expect(ran).toMatch(/world heritage_whs: \{"places":5,"new":5,"removed":0\}/);   // a serial site's two parts are one site
    expect(ran).toMatch(/world heritage_danger: \{"in_danger":1/);
    expect(ran).toMatch(/world trails: \{"places":3/);
    expect(ran).toMatch(/world trail_lengths: \{"checked":1,"lengths":1\}/);
    expect(ran).toMatch(/world counts: \d+/);
    expect(ran).toMatch(/world heritage_history: \{"ended":3,"with_reason":1,"unesco":2,"danger":0,"tentative":0,"biosphere":1,"geopark":0\}/);

    // the archive: a delisted site with why, a withdrawn reserve, and an ended statement on a site listed again
    const former = await h.client.json("/api/v1/public/world/former");
    expect(former.sites.map((s: any) => [s.id, s.kind, s.ended, s.cause, s.how, s.again])).toEqual([
      ["Q91042", "biosphere", "2017", null, "dissolved", false], ["Q91040", "unesco", "2009-06-25", "Valley Bridge", "ended", false],
      ["Q91001", "unesco", "2008", null, "ended", true]]);
    expect(former.sites[1]).toMatchObject({ country: "Germany", started: 2004, lat: 51.05, source: "https://www.wikidata.org/wiki/Q91040" });
    expect((await h.client.json("/api/v1/public/world/former?kind=biosphere")).sites.map((s: any) => s.id)).toEqual(["Q91042"]);
    expect((await h.client.req("/api/v1/public/world/former?kind=nope")).status).toBe(400);
    // the archive never counts as a current designation, and a place's page carries its own history
    expect(await exec((sql) => sql`select place_id from designations where place_id in ('Q91040', 'Q91042')`)).toEqual([]);
    expect((await h.client.json("/api/v1/public/world/place/Q91001")).former.map((f: any) => f.ended)).toEqual(["2008"]);

    // categories come from the selection criteria; the danger list flags its site
    const rows = await exec((sql) => sql`select kind, place_id, category, ref, danger, points, cc, ccs from designations order by kind, place_id`);
    const by = (id: string, kind = "unesco") => rows.find((r) => r.place_id === id && r.kind === kind);
    expect(by("Q91001")).toMatchObject({ category: "cultural", ref: "999", danger: false });
    expect(by("Q91002")).toMatchObject({ category: "mixed", ref: "998", danger: true });
    expect(by("Q91002").points).toEqual([[30.4, 35.5]]);
    expect(by("Q91004")).toMatchObject({ category: "natural" });
    expect(by("Q91005")).toMatchObject({ cc: "DE", ccs: ["DE", "FR"] });
    expect(by("Q91006")).toMatchObject({ ref: null, danger: false, cc: "IT" });   // no id: still flagged false, and v2's POINT read
    expect(rows.filter((r) => r.kind === "park").map((r) => [r.place_id, r.category])).toEqual([["Q91020", "q46169-es"], ["Q91022", "q95021-jp"], ["Q91024", "q95002-es"]]);

    // the hub and a category, with UNESCO linked (never copied)
    const hub = await h.client.json("/api/v1/public/world/heritage");
    expect(hub.categories.map((c: any) => [c.key, c.total])).toEqual([["cultural", 2], ["natural", 2], ["mixed", 1], ["danger", 1], ["tentative", 1], ["biosphere", 2], ["geopark", 2]]);
    // found by its other properties: a reserve by its UNESCO page, a geopark by its network id with no point (kept, no pin)
    const extra = await exec((sql) => sql`select d.kind, d.place_id, p.lat, c.qualifiers->>'method' method from designations d join places p on p.id = d.place_id
      left join claims c on c.place_id = d.place_id and c.property in ('biosphere_reserve', 'global_geopark') where d.place_id in ('Q91013', 'Q91014') order by d.place_id`);
    expect(extra).toMatchObject([{ kind: "biosphere", place_id: "Q91013", lat: 28, method: expect.stringMatching(/P2520/) },
      { kind: "geopark", place_id: "Q91014", lat: null, method: expect.stringMatching(/P2467/) }]);
    const nat = await h.client.json("/api/v1/public/world/heritage/natural");
    expect(nat.places.map((p: any) => p.name)).toEqual(["Sierra Natural", "Border Beechwoods"]);
    expect(nat.places[0].unesco).toBe("https://whc.unesco.org/en/list/997");
    expect(nat.countries.map((c: any) => c.cc)).toEqual(expect.arrayContaining(["ES", "DE", "FR"]));
    expect((await h.client.json("/api/v1/public/world/heritage/natural?cc=FR")).places.map((p: any) => p.name)).toEqual(["Border Beechwoods"]);
    expect((await h.client.req("/api/v1/public/world/heritage/nope")).status).toBe(404);
    expect((await h.client.req("/api/v1/public/world/heritage/natural?cc=France")).status).toBe(400);

    // park systems: by country, each system with its parks, and a country's page linking Protected Planet
    const parks = await h.client.json("/api/v1/public/world/parks");
    expect(parks.total).toMatchObject({ systems: 3, parks: 3, countries: 2 });
    const es = parks.countries.find((c: any) => c.cc === "ES");
    expect(es.systems.map((s: any) => s.name).sort()).toEqual(["National parks of Spain", "Natural parks of Spain"]);
    const jp = await h.client.json("/api/v1/public/world/parks/system/q95021-jp");
    expect(jp.system).toMatchObject({ name: "National parks of Japan", cc: "JP", parks: 1 });   // its own class wins over the generic one
    const esp = await h.client.json("/api/v1/public/world/parks/country/ES");
    expect(esp.protected_planet).toBe("https://www.protectedplanet.net/en/country/ESP");
    expect(esp.systems.flatMap((x: any) => x.parks).find((x: any) => x.name === "Parque Nacional Uno")).toMatchObject({ iucn: "category II", system: "National parks of Spain" });
    expect((await h.client.req("/api/v1/public/world/parks/system/q0-xx")).status).toBe(404);

    // trails: by type; a length from Wikidata, or from the relation's distance tag; no geometry anywhere
    const tr = await h.client.json("/api/v1/public/world/trails");
    expect(tr.types.map((t: any) => [t.slug, t.n])).toEqual([["long-distance", 1], ["pilgrimage", 1], ["scenic", 1]]);
    const camino = tr.trails.find((t: any) => t.name === "Camino Fixture");
    expect(camino).toMatchObject({ length_km: 800, length_source: "Wikidata", ccs: ["ES", "FR"] });
    expect(tr.trails.find((t: any) => t.name === "Great Fixture Trail")).toMatchObject({ length_km: 312, length_source: "OpenStreetMap" });
    expect((await h.client.json("/api/v1/public/world/trails?type=pilgrimage")).trails.map((t: any) => t.name)).toEqual(["Camino Fixture"]);
    expect((await h.client.req("/api/v1/public/world/trails?type=space")).status).toBe(400);
    const geo = await exec((sql) => sql`select count(*)::int n from place_shapes where place_id in ('Q91030', 'Q91031', 'Q91032')`);
    expect(geo[0].n).toBe(0);

    // every designated place has a page with its facts, sources and links out
    const old = await h.client.json("/api/v1/public/place/old-town-of-venue-one-q91001");
    expect(old.place).toMatchObject({ kind: "place", parent_id: null, cc: "ES" });
    expect(old.facts.unesco_world_heritage.value).toMatchObject({ id: "999", category: "cultural", criteria: ["ii", "iv"], year: 1985 });
    expect(old.links.find((l: any) => l.source === "unesco").url).toBe("https://whc.unesco.org/en/list/999");
    const pnu = await h.client.json("/api/v1/public/place/parque-nacional-uno-q91020");
    expect(pnu.links.find((l: any) => l.source === "protected_planet").url).toBe("https://www.protectedplanet.net/555");
    const gft = await h.client.json("/api/v1/public/place/great-fixture-trail-q91031");
    expect(gft.facts.length_km.claims[0]).toMatchObject({ source: "overpass", license: "ODbL-1.0" });
    expect(gft.links.find((l: any) => l.source === "waymarked_trails").url).toBe("https://hiking.waymarkedtrails.org/#route?id=5678");
    const w = await h.client.json("/api/v1/public/world/place/great-fixture-trail-q91031");
    expect(w.designations[0]).toMatchObject({ kind: "trail", category: "long-distance trail", osm: "https://www.openstreetmap.org/relation/5678" });
    expect(w.nearby.heritage.places.map((p: any) => p.name)).toContain("Old Town of Venue One");
    expect(w.nearby.parks.places.map((p: any) => p.name)).toContain("Parque Nacional Uno");
    // a country's page lists what's designated in it
    const spain = await h.client.json("/api/v1/public/world/place/spain-q29");
    expect(spain.nearby.heritage.total).toBe(4);   // cultural, natural, tentative, biosphere
    expect(spain.nearby.trails.places.map((t: any) => t.name)).toEqual(expect.arrayContaining(["Camino Fixture", "Great Fixture Trail"]));

    // the counts are claims on each country, for fun facts
    const counts = await exec((sql) => sql`select p.cc, c.property, (c.value #>> '{}')::int n from claims c join places p on p.id = c.place_id
      where c.source_ref like 'count:%' and c.property in ('unesco_natural_sites', 'unesco_cultural_sites', 'long_distance_trails') and c.superseded_at is null order by 1, 2`);
    expect(counts.map((r) => [r.cc, r.property, r.n])).toEqual([["DE", "unesco_natural_sites", 1], ["ES", "long_distance_trails", 1],
      ["ES", "unesco_cultural_sites", 1], ["ES", "unesco_natural_sites", 1], ["FR", "unesco_natural_sites", 1], ["IT", "unesco_cultural_sites", 1]]);
  });

  it("a failing step is reported and waits, and nothing is fetched again before it's due", async () => {
    await load();
    const calls = h.fake.refCalls;
    const world = await import("../server/features/world.js");
    const again = await world.tick(Date.now() + 60_000);
    expect(again.ran.filter((l) => !l.startsWith("counts"))).toEqual([]);
    expect(h.fake.refCalls).toBe(calls);
    // a designation whose item can't be found says so, and the other steps carry on
    const { stateGet, stateSet } = await import("../server/features/settings.js");
    const st = await stateGet<any>("world_progress", {});
    delete st.heritage_geopark; delete st.trails; st.class_map.designation.global_geopark = [];
    await stateSet("world_progress", st);
    const r = await world.tick(Date.now() + 60_000);
    expect(r.ran.join("\n")).toMatch(/heritage_geopark: error: no Wikidata item found for global_geopark.*\(after \d+ s\)/);
    expect(r.ran.join("\n")).toMatch(/trails: \{"places":3/);
    // it waits 3 hours, and says why rather than going quiet
    expect((await world.tick(Date.now() + 60_000)).ran.join("\n")).toMatch(/heritage_geopark: waiting after: no Wikidata item found/);
    expect((await world.status()).errors.heritage_geopark).toMatch(/no Wikidata item found/);
    // an administrator's refresh tries it again now
    expect((await world.tick(Date.now() + 60_000, { retry: true })).ran.join("\n")).toMatch(/heritage_geopark: error: no Wikidata item found/);
  });

  it("a default mapping added in a release reaches a table that has rows, and the classes rebuild when it does", async () => {
    await load();
    const world = await import("../server/features/world.js");
    const { stateSet } = await import("../server/features/settings.js");
    const seedRows = async () => (await exec((sql) => sql`select count(*)::int n from value_map where origin = 'seed' and domain = 'designation'`))[0].n;
    const before = await seedRows();
    // nothing changed: the classes stay cached
    expect((await world.tick(Date.now() + 60_000)).ran.join("\n")).not.toMatch(/classes:/);
    // a default goes missing (as one added after the table was first filled would be): the classes rebuild without it
    await exec((sql) => sql`delete from value_map where origin = 'seed' and domain = 'designation' and canonical = '"unesco_tentative"'::jsonb`);
    expect(await seedRows()).toBeLessThan(before);
    expect((await world.tick(Date.now() + 60_000)).ran.join("\n")).toMatch(/classes:/);
    // mappings.json differs from what was last written (a new release): the defaults go in again, and the classes follow
    await stateSet("mapping_seed", "an older release");
    expect((await world.tick(Date.now() + 60_000)).ran.join("\n")).toMatch(/classes:/);
    expect(await seedRows()).toBe(before);
  });

  it("members see their progress through every list", async () => {
    expect((await h.newClient().req("/api/v1/world/progress")).status).toBe(401);
    await h.signIn("owner");
    await h.client.post("/api/v1/sync/restart");
    await h.drain();
    await load();
    const p = await h.client.json("/api/v1/world/progress");
    expect(p.visited).toEqual(expect.arrayContaining(["Q91001", "Q91031", "Q91020"]));
    expect(p.visited).not.toContain("Q91004");
    expect(p.counts["heritage:cultural"]).toEqual({ visited: 1, total: 2 });
    expect(p.counts["heritage:natural"]).toEqual({ visited: 0, total: 2 });
    expect(p.counts["trail:long-distance trail"]).toEqual({ visited: 1, total: 1 });
    expect(p.counts["parks:ES"]).toMatchObject({ visited: 1, total: 2 });
  });
});

describe("this weekend: members like you, seasons, holidays and crowds", () => {
  async function owner() {
    await h.signIn("owner");
    await h.client.post("/api/v1/sync/restart");
    await h.drain();
    await load();
  }
  /** Public explorers with ten favourites far away and the given places nearby, all of the given kinds ("same": the
   * owner's own mix of kinds, so their tastes match). */
  async function explorers(n: number, kinds: string, extra: { venue: string; name: string; lat: number; lng: number }[]) {
    const mix = kinds === "same" ? (await exec((sql) => sql`select v.category from checkins k join venues v on v.id = k.venue_id group by 1 order by count(*) desc`)).map((r) => r.category) : [kinds];
    for (let i = 0; i < n; i++) {
      const u = `like${kinds.length}${i}`;
      await exec((sql) => sql`insert into "user"(id, name, email, role, is_public) values (${u}, ${u}, ${`${u}@example.com`}, 'member', true) on conflict do nothing`);
      for (let k = 0; k < 10; k++) await exec((sql) => sql`insert into community_votes(user_id, venue_id, name, cc, city, category, lat, lng, score)
        values (${u}, ${`far${k}`}, ${`Far ${k}`}, 'JP', 'Tokyo', ${mix[k % mix.length]}, 35, 139, 4) on conflict do nothing`);
      for (const e of extra) await exec((sql) => sql`insert into community_votes(user_id, venue_id, name, cc, city, category, lat, lng, score)
        values (${u}, ${e.venue}, ${e.name}, 'ES', 'Madrid', ${mix[0]}, ${e.lat}, ${e.lng}, 4) on conflict do nothing`);
    }
  }

  it("suggests what explorers with tastes like yours love, only above the minimums, and never says who", async () => {
    await owner();
    let w = await h.client.json("/api/v1/weekend");
    expect(w.like_you).toBeNull();
    await explorers(2, "same", [{ venue: "lk1", name: "Bar Gemelo", lat: 40.1, lng: -3.0 }]);
    w = await h.client.json("/api/v1/weekend");
    expect(w.like_you).toBeNull();   // two alike aren't enough
    await explorers(3, "Monastery", [{ venue: "lk2", name: "Quiet Cloister", lat: 40.1, lng: -3.0 }]);   // three not alike
    w = await h.client.json("/api/v1/weekend");
    expect(w.like_you).toBeNull();
    await exec((sql) => sql`insert into "user"(id, name, email, role, is_public) values ('like4x', 'x', 'like4x@example.com', 'member', true)`);
    await exec((sql) => sql`insert into community_votes(user_id, venue_id, name, cc, city, category, lat, lng, score)
      select 'like4x', venue_id, name, cc, city, category, lat, lng, score from community_votes where user_id = 'like40'`);
    w = await h.client.json("/api/v1/weekend");
    expect(w.like_you).toMatchObject({ explorers: 3, min_explorers: 3 });
    const pick = w.suggestions.find((s: any) => s.name === "Bar Gemelo");
    expect(pick.why).toContain("Loved by 3 explorers with tastes like yours");
    expect(w.suggestions.find((s: any) => s.name === "Quiet Cloister")?.why ?? []).not.toContain(expect.stringMatching(/tastes like yours/));
    expect(JSON.stringify(w)).not.toMatch(/like4x|like40/);
  });

  it("brings in the month's climate, the long weekend's holidays and the crowds", async () => {
    await owner();
    const weekend = await import("../server/features/weekend.js");
    const { withMember } = await import("../server/db/client.js");
    const { visitsFor } = await import("../server/routes/helpers.js");
    const uid = (await exec((sql) => sql`select id from "user" where role = 'admin' limit 1`))[0].id;
    // the Friday before the fake's National Day (Monday 12 October 2026): a long weekend
    const w: any = await withMember(uid, async (tx) => weekend.suggest(tx, uid, await visitsFor(uid, tx), { city: "madrid-q2807", reach: "near", today: new Date("2026-10-09T10:00:00Z") }));
    expect(w.seasons).toMatchObject({ month: "October", long_weekend: true, holiday: true, holidays: [{ date: "2026-10-12", name: "National Day", day: "Monday" }] });
    const famous = w.suggestions.find((s: any) => s.name === "Museo del Prado");
    expect(famous.why).toContain("Popular: National Day (Monday): expect crowds at the famous spots");
    // the climate normals for the month where the weekend starts
    expect(w.seasons.climate).toMatchObject({ source: "Open-Meteo climate normals (CC BY 4.0)" });
    expect(typeof w.seasons.climate.tmax).toBe("number");
  });
});
