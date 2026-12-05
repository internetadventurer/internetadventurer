/** The place reference: loading countries, regions and cities from open data as sourced claims, superseding changed
 * statements, pages with every fact's sources, superlatives with guardrails, ranking facts, source levels and purge,
 * members' suggestions, venue facts as claims, and contributors (linked accounts, badges, leaderboard). */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
beforeEach(async () => { h = await harness(); });
afterEach(async () => { await h.close(); });

async function load() {
  const ref = await import("../server/features/reference.js");
  const r = await ref.tick(120_000);
  return r.ran.join("\n");
}

describe("place reference", () => {
  it("loads countries, regions and cities with sourced claims, and pages show where every fact came from", async () => {
    const ran = await load();
    expect(ran).toMatch(/countries: 8/);
    expect(ran).toMatch(/factbook: \{"countries":2,"revision":"f4c7b00c"\}/);
    const world = await h.client.json("/api/v1/public/places/world");
    expect(world.counts).toMatchObject({ countries: 8, regions: 2, cities: 5 });
    const es = await h.client.json("/api/v1/public/place/spain-q29");
    expect(es.place).toMatchObject({ id: "Q29", kind: "country", cc: "ES" });
    // population: the World Bank wins over Wikidata, and both are cited
    expect(es.facts.population.value).toBe(48600000);
    expect(es.facts.population.claims.map((c: any) => c.source)).toEqual(["worldbank", "wikidata"]);
    expect(es.facts.population.claims[0]).toMatchObject({ as_of: "2025", license: "CC-BY-4.0", url: "https://data.worldbank.org/indicator/SP.POP.TOTL", revision: "2026-10-28" });
    expect(es.facts.population.claims[1]).toMatchObject({ as_of: "2024", url: "https://www.wikidata.org/w/index.php?oldid=929" });
    // geography from the final Factbook edition, pinned to the archive's commit
    expect(es.facts.coastline_km).toMatchObject({ value: 4964, unit: "km" });
    expect(es.facts.coastline_km.claims[0]).toMatchObject({ source: "factbook", revision: "f4c7b00c", as_of: "2025 edition",
      url: "https://github.com/factbook/factbook.json/blob/f4c7b00c/europe/sp.json" });
    expect(es.facts.background.value).toBe("Spain background.");
    // children, link-outs built from identifiers, and the sources list with licences
    expect(es.children.map((c: any) => c.name)).toEqual(["Catalonia", "Community of Madrid", "Valencia", "Seville", "Zaragoza"]);
    const link = (id: string) => es.links.find((l: any) => l.source === id);
    expect(link("wikipedia").url).toBe("https://en.wikipedia.org/wiki/Spain");
    expect(link("openstreetmap").url).toBe("https://www.openstreetmap.org/relation/1311341");
    expect(link("worldbank").url).toBe("https://data.worldbank.org/country/esp");
    expect(es.sources.map((s: any) => s.id)).toEqual(expect.arrayContaining(["wikidata", "worldbank", "factbook"]));
    // a city sits in its region, and the region in its country
    const mad = await h.client.json("/api/v1/public/place/madrid-q2807");
    expect(mad.chain.map((c: any) => c.name)).toEqual(["Spain", "Community of Madrid"]);
    expect(mad.links.find((l: any) => l.source === "reddit").url).toBe("https://www.reddit.com/r/madrid/");
    expect(mad.links.find((l: any) => l.source === "hoodmaps").url).toBe("https://hoodmaps.com/madrid-neighborhood-map");
    const bcn = await h.client.json("/api/v1/public/place/barcelona-q1492");
    expect(bcn.links.find((l: any) => l.source === "atlas_obscura").url).toBe("https://www.atlasobscura.com/places/sagrada-familia");
    expect((await h.client.req("/api/v1/public/place/nowhere-q0")).status).toBe(404);
  });

  it("supersedes a changed statement and keeps the old one as history", async () => {
    await load();
    const ref = await import("../server/features/reference.js");
    await ref.assert("Q29", [{ property: "area_km2", value: 505990, sourceId: "wikidata", sourceRef: "Q29", revision: "1000" }]);   // unchanged: re-confirmed
    await ref.assert("Q29", [{ property: "area_km2", value: 506030, sourceId: "wikidata", sourceRef: "Q29", revision: "1001" }]);   // changed
    const es = await h.client.json("/api/v1/public/place/Q29");
    expect(es.facts.area_km2.value).toBe(506030);
    expect(es.facts.area_km2.history[0]).toMatchObject({ value: 505990, revision: "1000" });
  });

  it("states superlatives only with enough peers, a clear lead and a rank in the top three", async () => {
    await load();
    const it_ = await h.client.json("/api/v1/public/place/italy-q38");
    const texts = it_.superlatives.map((s: any) => s.text);
    expect(texts).toContain("The country with the most World Heritage sites in Europe");
    expect(texts).toContain("Home to 60 of the world's 279 World Heritage sites (21.5%)");
    const de = await h.client.json("/api/v1/public/place/germany-q183");
    expect(de.superlatives.find((s: any) => s.property === "world_heritage_sites" && s.scope === "in Europe")).toMatchObject({ rank: 2, of: 7 });
    // cities compare within their country: Madrid is the most populous of five
    const mad = await h.client.json("/api/v1/public/place/madrid-q2807");
    expect(mad.superlatives[0]).toMatchObject({ text: "The most populous city in Spain", rank: 1, of: 5, runner_up: { name: "Barcelona" } });
    // regions: only two in Spain, too few to compare
    const md = await h.client.json("/api/v1/public/place/community-of-madrid-q5756");
    expect(md.superlatives).toEqual([]);
  });

  it("attaches ranking facts only to the place they name, with their citation", async () => {
    await load();
    const fi = await h.client.json("/api/v1/public/place/finland-q33");
    expect(fi.facts["rank.world_happiness"]).toMatchObject({ value: { rank: 1, score: 7.764 }, as_of: "2026" });
    expect(fi.facts["rank.world_happiness"].claims[0].url).toBe("https://www.happierlivesinstitute.org/?p=36225");
    const es = await h.client.json("/api/v1/public/place/spain-q29");
    expect(es.facts["rank.world_happiness"]).toBeUndefined();
  });

  it("source levels: restricted sources start at link, changes need a reason, purge needs link and PURGE", async () => {
    await h.signIn("owner");
    await load();
    const src = await h.client.json("/api/v1/admin/sources");
    const ws = src.sources.find((s: any) => s.id === "walkscore");
    expect(ws).toMatchObject({ level: "link", levels: ["link", "live", "store"] });
    expect((await h.client.post("/api/v1/admin/sources/walkscore/level", { level: "store" })).status).toBe(400);   // no reason
    expect((await h.client.post("/api/v1/admin/sources/atlas_obscura/level", { level: "store", reason: "x" })).status).toBe(400);   // not allowed
    const up = await h.client.post("/api/v1/admin/sources/walkscore/level", { level: "store", reason: "written exemption, 2026-11-20" });
    expect(await up.json()).toEqual({ level: "store" });
    const ref = await import("../server/features/reference.js");
    await ref.assert("Q2807", [{ property: "walk_score", value: 88, sourceId: "walkscore", sourceRef: "madrid" }]);
    expect((await h.client.json("/api/v1/public/place/Q2807")).facts.walk_score.value).toBe(88);
    expect((await h.client.post("/api/v1/admin/sources/walkscore/purge", { confirm: "PURGE" })).status).toBe(400);   // still at store
    await h.client.post("/api/v1/admin/sources/walkscore/level", { level: "link", reason: "exemption ended" });
    expect((await h.client.json("/api/v1/public/place/Q2807")).facts.walk_score).toBeUndefined();   // hidden, not deleted
    expect((await h.client.post("/api/v1/admin/sources/walkscore/purge", { confirm: "nope" })).status).toBe(400);
    expect(await (await h.client.post("/api/v1/admin/sources/walkscore/purge", { confirm: "PURGE", reason: "tidy up" })).json()).toEqual({ claims: 1, identifiers: 0 });
    const log = (await h.client.json("/api/v1/admin/sources")).log.map((l: any) => `${l.action}:${l.level ?? ""}:${l.reason}`);
    expect(log).toEqual(["purge::tidy up", "level:link:exemption ended", "level:store:written exemption, 2026-11-20"]);
    expect((await h.client.post("/api/v1/admin/sources/wikidata/purge", { confirm: "PURGE" })).status).toBe(400);
  });

  it("members suggest facts; they show once an administrator approves them", async () => {
    await h.signIn("owner");
    await load();
    const r = await h.client.post("/api/v1/places/Q2807/suggest", { property: "local_tip", value: "Dinner starts after nine.", source_url: "https://example.com/tip" });
    expect(r.status).toBe(201);
    expect((await h.client.post("/api/v1/places/Q2807/suggest", { property: "population", value: "1" })).status).toBe(400);
    expect((await h.client.post("/api/v1/places/Q2807/suggest", { property: "local_tip", value: "x", source_url: "http://no" })).status).toBe(400);
    expect((await h.client.json("/api/v1/public/place/Q2807")).facts.local_tip).toBeUndefined();
    const pending = (await h.client.json("/api/v1/admin/claims/pending")).claims;
    expect(pending[0]).toMatchObject({ place: "Madrid", property: "local_tip", value: "Dinner starts after nine." });
    await h.client.post(`/api/v1/admin/claims/${pending[0].id}/review`, { approve: true });
    const mad = await h.client.json("/api/v1/public/place/Q2807");
    expect(mad.facts.local_tip.claims[0]).toMatchObject({ source: "community", license: "CC0-1.0", qualifiers: { reference_url: "https://example.com/tip" } });
  });

  it("venue facts are claims from each source; the display row prefers sources by field and keeps every list", async () => {
    const places = await import("../server/features/places.js");
    await places.save([{ venue_id: "v1", source: "nominatim", neighborhood: "Sol", locality: "Madrid", aliases: ["Puerta del Sol"] }]);
    await places.save([{ venue_id: "v1", source: "overture", neighborhood: "Centro", landmark: "Square", aliases: ["Sol"] }]);
    const { db } = await import("../server/db/client.js");
    const { sql } = await import("drizzle-orm");
    const [row] = (await db().execute(sql`select neighborhood, landmark, aliases, sources from place_facts where venue_id = 'v1'`)).rows as any[];
    expect(row).toMatchObject({ neighborhood: "Sol", landmark: "Square", sources: expect.arrayContaining(["nominatim", "overture"]) });
    expect(row.aliases.sort()).toEqual(["Puerta del Sol", "Sol"]);
    const claims = (await db().execute(sql`select source_id, property, license from claims where place_id = 'fsq:v1' order by source_id, property`)).rows;
    expect(claims).toContainEqual({ source_id: "overture", property: "neighborhood", license: "CDLA-Permissive-2.0" });
    expect(claims).toContainEqual({ source_id: "nominatim", property: "neighborhood", license: "ODbL-1.0" });
  });

  it("contributors: a linked account sets a baseline; edits since joining earn badges and a place on the leaderboard", async () => {
    await h.signIn("owner");
    const me = (await h.client.json("/api/v1/session")).user;
    const ctb = await import("../server/features/contributors.js");
    await ctb.linked(me.id, "openstreetmap", "4242", "osm-token");
    const { db } = await import("../server/db/client.js");
    const { sql } = await import("drizzle-orm");
    await db().execute(sql`insert into account(id, account_id, provider_id, user_id, created_at, updated_at) values ('acc-osm', '4242', 'openstreetmap', ${me.id}, now(), now())`);
    let mine = await ctb.forMember(me.id);
    expect(mine).toMatchObject({ tier: "contributor", since: 0, osm: { username: "mapper_dana", total: 120, profile: "https://www.openstreetmap.org/user/mapper_dana" } });
    expect(mine.badges.map((b) => b.id)).toEqual(["contributor", "mapper"]);
    h.fake.osmChangesets = 235;   // they map 115 changesets
    expect(await ctb.refresh()).toBe(1);
    mine = await ctb.forMember(me.id);
    expect(mine.since).toBe(115);
    expect(mine.badges.map((b) => b.name)).toEqual(["Contributor", "Mapper", "First edit", "Regular", "Cartographer"]);
    const impact = await h.client.json("/api/v1/public/impact");
    expect(impact.totals).toMatchObject({ contributors: 1, osm_since: 115, osm_linked: 1 });
    expect(impact.leaderboard[0]).toMatchObject({ since: 115, osm: 115, wikidata: null });
    expect(impact.providers).toEqual([{ id: "openstreetmap", name: "OpenStreetMap", ready: false }, { id: "wikimedia", name: "Wikidata", ready: false }]);
    const conn = await h.client.json("/api/v1/account/connections");
    expect(conn.contribute.accounts[0]).toMatchObject({ id: "openstreetmap", connected: true, username: "mapper_dana", since: 115, unit: "changesets" });
  });

  it("the mapping table: display names, continents (unmapped ones flagged), and ranking ids that differ from ours", async () => {
    await h.signIn("owner");
    await load();
    const nl = await h.client.json("/api/v1/public/place/kingdom-of-the-netherlands-q29999");   // the old slug still finds it
    expect(nl.place).toMatchObject({ name: "Netherlands", slug: "netherlands-q29999" });
    expect(nl.facts.official_name.value).toBe("Kingdom of the Netherlands");
    expect(nl.facts["rank.world_happiness"]).toMatchObject({ value: { rank: 7 } });   // the report's Q55 maps to our Q29999
    const jp = await h.client.json("/api/v1/public/place/japan-q17");
    expect(jp.facts.continent.value).toEqual(["Asia"]);
    expect(jp.facts.continent.claims[0].qualifiers.raw).toEqual(["Asia", "East Asia"]);
    let maps = (await h.client.json("/api/v1/admin/mappings")).mappings;
    expect(maps.find((m: any) => m.raw === "East Asia")).toMatchObject({ domain: "continent", canonical: null, origin: "seen" });
    expect(maps[0].canonical).toBeNull();   // needs-mapping rows come first
    // optional overrides (a better display name, another ranking id or alias) are never flagged as needing one
    expect(maps.filter((m: any) => m.canonical == null && ["display_name", "place_id", "name_alias"].includes(m.domain))).toEqual([]);
    expect((await h.client.post("/api/v1/admin/mappings", { domain: "nope", source_id: "wikidata", raw: "x", canonical: "y" })).status).toBe(400);
    await h.client.post("/api/v1/admin/mappings", { domain: "continent", source_id: "wikidata", raw: "East Asia", canonical: ["Asia"], note: "a region of Asia" });
    maps = (await h.client.json("/api/v1/admin/mappings")).mappings;
    expect(maps.find((m: any) => m.raw === "East Asia")).toMatchObject({ canonical: ["Asia"], origin: "admin", note: "a region of Asia" });
    // the reviewed defaults never overwrite an administrator's row
    await h.client.post("/api/v1/admin/mappings", { domain: "continent", source_id: "wikidata", raw: "Eurasia", canonical: ["Europe"] });
    const m = await import("../server/features/mapping.js");
    await m.seed();
    expect((await m.list()).find((r: any) => r.raw === "Eurasia")).toMatchObject({ canonical: ["Europe"], origin: "admin" });
  });

  it("neighbourhoods and notable places load inside cities, with like-for-like fun facts", async () => {
    await load();
    const mad = await h.client.json("/api/v1/public/place/madrid-q2807");
    expect(mad.children.filter((c: any) => c.kind === "place").map((c: any) => c.name)).toEqual(["Museo del Prado", "Museo Reina Sofía", "Museo Thyssen", "Torre Espacio", "Torre Picasso", "Torre de Cristal",
      "Coque", "DiverXO", "Monumento a Daoíz y Velarde"]);
    expect(mad.children.find((c: any) => c.name === "Malasaña")).toMatchObject({ kind: "neighbourhood", type: "neighbourhood" });
    const prado = await h.client.json("/api/v1/public/place/museo-del-prado-q90001");
    expect(prado.chain.map((c: any) => c.name)).toEqual(["Spain", "Community of Madrid", "Madrid"]);
    expect(prado.facts.type.value).toBe("museum");
    expect(prado.facts.heritage.value).toBe("Bien de Interés Cultural");
    expect(prado.facts.website.value).toBe("https://www.museodelprado.es");
    expect(prado.superlatives).toEqual([expect.objectContaining({ text: "2nd most visited museum in Madrid", rank: 2, of: 3, runner_up: expect.objectContaining({ name: "Museo Reina Sofía" }) })]);
    const tower = await h.client.json("/api/v1/public/place/torre-de-cristal-q90004");
    expect(tower.superlatives[0].text).toBe("The tallest skyscraper in Madrid");
  });
});
