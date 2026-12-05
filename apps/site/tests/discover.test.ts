/** Discover: neighbourhoods and famous streets from open data (with boundaries where the licence allows), fun facts for
 * them, Michelin stars and awards from open records, city-scoped rankings, the world and continent views, best-of lists
 * (links only), comparing two neighbourhoods, the community's favourites above a minimum group, your progress, and
 * "This weekend, for you". */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
beforeEach(async () => { h = await harness(); });
afterEach(async () => { await h.close(); });

const sqlMod = () => import("drizzle-orm").then((m) => m.sql);
async function exec(q: (sql: any) => any) {
  const { db } = await import("../server/db/client.js");
  return (await db().execute(q(await sqlMod()))).rows as any[];
}
async function load() {
  const ref = await import("../server/features/reference.js");
  return (await ref.longTick(120_000)).ran.join("\n");
}
/** Approved members who aren't signed in here, each with published favourites (community_votes). */
async function votes(rows: { user: string; venue: string; name: string; lat: number; lng: number; category?: string; cc?: string }[]) {
  for (const u of [...new Set(rows.map((r) => r.user))])
    await exec((sql) => sql`insert into "user"(id, name, email, role) values (${u}, ${u}, ${`${u}@example.com`}, 'member') on conflict do nothing`);
  for (const r of rows) await exec((sql) => sql`insert into community_votes(user_id, venue_id, name, cc, city, category, lat, lng, score, saved)
    values (${r.user}, ${r.venue}, ${r.name}, ${r.cc ?? "ES"}, 'Madrid', ${r.category ?? "Café"}, ${r.lat}, ${r.lng}, 4, 1)`);
}

describe("neighbourhoods and streets", () => {
  it("loads neighbourhoods and famous streets with claims, keeps a boundary only where its licence allows, and states fun facts", async () => {
    const ran = await load();
    expect(ran).toMatch(/local Q29: \{"cities":5,"local":12,"michelin":2,"awards":2\}/);   // Calle Menor has too few articles to count
    expect(ran).toMatch(/shapes: \{"kept":1,"refused":1,"failed":1\}/);
    const mad = await h.client.json("/api/v1/public/place/madrid-q2807");
    expect(mad.children.filter((c: any) => c.kind === "street").map((c: any) => c.name)).toContain("Gran Vía");
    expect(mad.local.streets.map((s: any) => s.name)).toEqual(["Plaza Mayor", "Gran Vía", "Paseo del Prado", "Paseo de la Castellana", "Calle de Alcalá", "Calle Mayor"]);
    expect(mad.local.streets[2].why).toEqual(["Written about in 15 Wikipedias", "Bien de Interés Cultural", "1.1 km long"]);
    expect(mad.local.neighbourhoods[0]).toMatchObject({ name: "Salamanca", rank: 1, why: ["Written about in 20 Wikipedias"] });
    expect(mad.local.neighbourhoods.map((n: any) => n.name)).toHaveLength(6);
    // what's there, grouped: parks, landmarks, culture, Michelin stars
    expect(mad.local.groups.map((g: any) => g.key)).toEqual(["landmarks", "culture", "food"]);
    expect(mad.local.michelin).toEqual([expect.objectContaining({ name: "DiverXO", stars: 3, year: "2024" }), expect.objectContaining({ name: "Coque", stars: 2 })]);
    expect(mad.facts.awards.value).toEqual([{ name: "European Capital of Culture", wikidata: "Q90100", year: "1992" }]);

    // a street page: facts with sources, and a like-for-like fun fact
    const gv = await h.client.json("/api/v1/public/place/gran-via-q90020");
    expect(gv.place).toMatchObject({ kind: "street", parent_id: "Q2807" });
    expect(gv.facts.length_m).toMatchObject({ value: 1316, unit: "m" });
    expect(gv.facts.length_m.claims[0]).toMatchObject({ source: "wikidata", license: "CC0-1.0" });
    expect(gv.facts.inception.value).toBe("1910-04-04");
    expect(gv.superlatives).toEqual([expect.objectContaining({ text: "3rd longest street in Madrid", rank: 3, of: 5 })]);
    const alc = await h.client.json("/api/v1/public/place/calle-de-alcala-q90021");
    expect(alc.superlatives[0]).toMatchObject({ text: "The longest street in Madrid", runner_up: { name: "Paseo de la Castellana" } });
    expect(alc.facts.named_after.value).toEqual({ name: "Alcalá de Henares", wikidata: "Q90090" });
    expect(gv.local.inside.how).toBe("within 200 m");

    // neighbourhoods: compared within their city, with an outline where Who's On First's source allows it
    const sal = await h.client.json("/api/v1/public/place/salamanca-q90012");
    expect(sal.superlatives.map((s: any) => s.text)).toEqual(["The most populous neighbourhood in Madrid", "2nd largest neighbourhood by area in Madrid"]);
    const mal = await h.client.json("/api/v1/public/place/malasana-q90007");
    expect(mal.local.shape).toMatchObject({ source: "whosonfirst", license: "CC-BY (Quattroshapes)", record: "https://spelunker.whosonfirst.org/id/85922583/" });
    expect(mal.local.shape.geometry.type).toBe("Polygon");
    expect(mal.local.inside.how).toBe("outline");
    expect(mal.local.inside.places).toEqual(expect.arrayContaining([expect.objectContaining({ name: "Monumento a Daoíz y Velarde", group: "landmarks" }),
      expect.objectContaining({ name: "Gran Vía", kind: "street" })]));
    expect(mal.local.inside.places.map((x: any) => x.name)).not.toContain("Museo del Prado");
    expect(mal.local.compare.map((x: any) => x.name)).toContain("Chueca");
    expect(mal.links.find((l: any) => l.source === "whosonfirst").url).toBe("https://spelunker.whosonfirst.org/id/85922583/");
    expect(mal.sources.map((s: any) => s.id)).toContain("wikidata");
    // Chueca's outline is OpenStreetMap's (share-alike): not kept, the reason noted; Lavapiés's file failed and waits a week
    const chu = await h.client.json("/api/v1/public/place/chueca-q90010");
    expect(chu.local.shape).toBeNull();
    expect(chu.local.inside.how).toBe("within 800 m");
    const shapes = await exec((sql) => sql`select place_id, geometry is not null kept, note, retrieved_at from place_shapes order by place_id`);
    expect(shapes.map((s) => [s.place_id, s.kept])).toEqual([["Q90007", true], ["Q90010", false], ["Q90011", false]]);
    expect(shapes[1].note).toMatch(/osm: its licence doesn't let us keep it/);
    expect(shapes[2].note).toMatch(/^fetch failed/);
    expect(Number(shapes[2].retrieved_at)).toBeLessThan(Date.now() / 1000 - 170 * 86400);
    // nothing is fetched again before it's due
    const calls = h.fake.wofCalls;
    await (await import("../server/features/settings.js")).stateSet("reference_progress", { ...(await (await import("../server/features/settings.js")).stateGet<any>("reference_progress", {})), failed: {} });
    await (await import("../server/features/reference.js")).tick(30_000);
    expect(h.fake.wofCalls).toBe(calls);
    // Michelin stars and awards: the latest record wins; the star never shows up again as an award
    const dx = await h.client.json("/api/v1/public/place/diverxo-q90030");
    expect(dx.facts.michelin_stars).toMatchObject({ value: { stars: 3, year: "2024" }, as_of: "2024" });
    expect(dx.facts.awards).toBeUndefined();
    const prado = await h.client.json("/api/v1/public/place/museo-del-prado-q90001");
    expect(prado.facts.awards.value[0]).toMatchObject({ name: "Princess of Asturias Award for Communication and Humanities", year: "2019" });
    // the sitemap lists neighbourhoods and streets (once the administrator lets search engines in)
    await h.signIn("owner");
    await h.client.req("/api/v1/admin/settings/indexing", { method: "PUT", json: { site: true } });
    const xml = await (await h.client.get("/sitemap.xml")).text();
    expect(xml).toContain("/place/gran-via-q90020</loc>");
    expect(xml).toContain("/places/streets</loc>");
  });

  it("ranks a city's neighbourhoods by lists, the community and notability; rankings named by city attach to the right neighbourhood", async () => {
    // Tokyo and two of its neighbourhoods (the fake has no Japanese cities): the Time Out entry is named by city
    await exec((sql) => sql`insert into places(id, kind, name, slug, parent_id, cc, lat, lng, updated_at) values
      ('Q1490', 'city', 'Tokyo', 'tokyo-q1490', null, 'JP', 35.68, 139.76, 0), ('Q999001', 'neighbourhood', 'Jimbocho', 'jimbocho-q999001', 'Q1490', 'JP', 35.696, 139.758, 0),
      ('Q999002', 'neighbourhood', 'Ginza', 'ginza-q999002', 'Q1490', 'JP', 35.672, 139.765, 0), ('Q999003', 'neighbourhood', 'Shimokitazawa', 'shimokitazawa-q999003', 'Q1490', 'JP', 35.661, 139.668, 0)`);
    const ref = await import("../server/features/reference.js");
    await ref.assert("Q999002", [{ property: "notability", value: 40, sourceId: "wikidata", sourceRef: "Q999002" }]);
    await ref.assert("Q999003", [{ property: "notability", value: 9, sourceId: "wikidata", sourceRef: "Q999003" }]);
    await load();
    const j = await h.client.json("/api/v1/public/place/jimbocho-q999001");
    expect(j.facts["rank.timeout_coolest"]).toMatchObject({ value: { rank: 1, of: "neighbourhoods" }, as_of: "2025" });
    expect(j.facts["rank.timeout_coolest"].claims[0].url).toBe("https://www.timeout.com/travel/coolest-neighbourhoods-in-the-world-2025");
    // the community: three explorers love places in Shimokitazawa
    await votes([{ user: "u1", venue: "s1", name: "Record shop", lat: 35.661, lng: 139.668, cc: "JP" }, { user: "u2", venue: "s1", name: "Record shop", lat: 35.661, lng: 139.668, cc: "JP" },
      { user: "u3", venue: "s2", name: "Vintage", lat: 35.6612, lng: 139.6682, cc: "JP" }]);
    const tokyo = await h.client.json("/api/v1/public/place/tokyo-q1490");
    expect(tokyo.local.neighbourhoods.map((n: any) => [n.name, n.why])).toEqual([
      ["Shimokitazawa", ["Favourite places of 3 explorers", "Written about in 9 Wikipedias"]],
      ["Jimbocho", ["#1 in Time Out: the coolest neighbourhoods in the world 2025"]],
      ["Ginza", ["Written about in 40 Wikipedias"]],
    ]);
    // the community's favourites on the neighbourhood page: only places at least two explorers chose
    const shimo = await h.client.json("/api/v1/public/place/shimokitazawa-q999003");
    expect(shimo.local.community).toEqual({ explorers: 3, min_members: 2, places: [expect.objectContaining({ name: "Record shop", members: 2 })] });
    // one explorer alone is never shown
    const ginza = await h.client.json("/api/v1/public/place/ginza-q999002");
    expect(ginza.local.community).toBeNull();
  });
});

describe("the world, best-of lists and comparing", () => {
  it("shows the world and each continent with leaders, the community and the lists covering them", async () => {
    await load();
    const g = await h.client.json("/api/v1/public/places/global");
    expect(g.counts).toMatchObject({ countries: 8, cities: 5, neighbourhoods: 6, streets: 6 });
    expect(g.continents.find((c: any) => c.slug === "europe")).toMatchObject({ countries: 7 });
    expect(g.continents.find((c: any) => c.slug === "asia")).toMatchObject({ countries: 1 });
    const pop = g.leaders.find((l: any) => l.property === "population");
    expect(pop).toMatchObject({ what: "most populous country", top: [expect.objectContaining({ name: "Japan", rank: 1, source: "worldbank" }), expect.anything(), expect.anything()] });
    expect(g.leaders.find((l: any) => l.property === "world_heritage_sites").top[0].name).toBe("Italy");
    expect(g.lists.map((l: any) => l.id)).toContain("michelin_guide");
    expect(g.streets[0]).toMatchObject({ name: "Plaza Mayor", city: "Madrid" });
    const eu = await h.client.json("/api/v1/public/places/continent/europe");
    expect(eu.countries.map((c: any) => c.name)).toContain("Spain");
    expect(eu.countries.map((c: any) => c.name)).not.toContain("Japan");
    expect(eu.leaders.find((l: any) => l.property === "population").top[0].name).toBe("Germany");
    expect(eu.cities[0]).toMatchObject({ name: "Madrid" });
    expect((await h.client.req("/api/v1/public/places/continent/atlantis")).status).toBe(404);
    expect((await h.client.json("/api/v1/public/places/search?q=mad")).places[0]).toMatchObject({ name: "Madrid", kind: "city" });
    expect((await h.client.json("/api/v1/public/places/search?q=gran&kind=street")).places.map((p: any) => p.name)).toEqual(["Gran Vía"]);
  });

  it("best-of lists: ranking facts, guides as links only, Michelin stars and awards from open records", async () => {
    await load();
    const l = await h.client.json("/api/v1/public/places/lists");
    const wh = l.rankings.find((r: any) => r.source === "world_happiness");
    expect(wh).toMatchObject({ name: "World Happiness Report", edition: "2026", citation: "https://www.happierlivesinstitute.org/?p=36225" });
    expect(wh.entries[0]).toMatchObject({ rank: 1, name: "Finland", slug: "finland-q33" });
    expect(l.guides.find((x: any) => x.id === "infatuation")).toMatchObject({ url: "https://www.theinfatuation.com", covers: expect.arrayContaining(["Q60", "Q84"]) });
    // a guide is a link: nothing from it is stored
    for (const x of l.guides) expect(Object.keys(x).sort()).toEqual(["covers", "edition", "id", "publisher", "title", "topic", "url", "what"]);
    expect(l.michelin[0]).toMatchObject({ name: "DiverXO", stars: 3, city: "Madrid" });
    expect(l.awards.map((a: any) => a.award)).toEqual(expect.arrayContaining(["European Capital of Culture", "Princess of Asturias Award for Communication and Humanities"]));
    // a city page lists the worldwide guides on its topics; a city with its own guide gets that guide's page for it
    const mad = await h.client.json("/api/v1/public/place/madrid-q2807");
    expect(mad.local.lists.map((x: any) => x.id)).toEqual(expect.arrayContaining(["michelin_guide", "timeout_coolest_neighbourhoods"]));
    const discover = await import("../server/features/discover.js");
    expect(discover.listsFor("neighbourhood", ["Q999", "Q60"]).find((x) => x.id === "eater")).toMatchObject({ url: "https://ny.eater.com", scope: "guide" });
  });

  it("compares two neighbourhoods side by side", async () => {
    await load();
    await votes([{ user: "u1", venue: "x1", name: "Café Comercial", lat: 40.425, lng: -3.705 }, { user: "u2", venue: "x1", name: "Café Comercial", lat: 40.425, lng: -3.705 }]);
    const c = await h.client.json("/api/v1/public/places/compare?a=malasana-q90007&b=chueca-q90010");
    expect(c.a).toMatchObject({ place: { name: "Malasaña", kind: "neighbourhood" }, parent: { name: "Madrid" }, outline: true, inside_how: "outline",
      counts: expect.objectContaining({ landmarks: 1 }), community: { explorers: 2, places: 1 } });
    expect(c.a.facts.population).toMatchObject({ value: 45000, source: "Wikidata" });
    expect(c.b).toMatchObject({ place: { name: "Chueca" }, outline: false, community: null });
    expect(c.groups.map((g: any) => g.key)).toContain("streets");
    expect((await h.client.req("/api/v1/public/places/compare?a=spain-q29&b=chueca-q90010")).status).toBe(404);
    expect((await h.client.req("/api/v1/public/places/compare?a=malasana-q90007")).status).toBe(400);
  });
});

describe("your progress and this weekend", () => {
  async function owner() {
    await h.signIn("owner");
    await h.client.post("/api/v1/sync/restart");
    await h.drain();
    await load();
  }

  it("shows your progress in a place and the famous streets you've walked", async () => {
    expect((await h.newClient().req("/api/v1/discover/progress/madrid-q2807")).status).toBe(401);
    await owner();
    const street = await h.client.json("/api/v1/discover/progress/calle-mayor-q90024");
    expect(street).toMatchObject({ visited: true, places: 1 });
    expect(street.checkins).toBeGreaterThan(0);
    const mad = await h.client.json("/api/v1/discover/progress/madrid-q2807");
    expect(mad.children.street).toEqual({ visited: 1, total: 6 });
    expect(mad.visited_ids).toContain("Q90024");
    const es = await h.client.json("/api/v1/discover/progress/spain-q29");
    expect(es.visited).toBe(true);
    expect(es.places).toBeGreaterThan(10);
    expect((await h.client.json("/api/v1/discover/streets")).visited).toEqual(["Q90024"]);
    expect((await h.client.req("/api/v1/discover/progress/nowhere-q0")).status).toBe(404);
  });

  it("suggests places for the coming weekend from home, saying why, and follows the weather", async () => {
    await owner();
    // two other explorers love a place a short drive from the owner's home
    await votes([{ user: "u1", venue: "cv1", name: "Mirador del Valle", lat: 41.5, lng: -2.5, category: "Scenic Lookout" },
      { user: "u2", venue: "cv1", name: "Mirador del Valle", lat: 41.5, lng: -2.5, category: "Scenic Lookout" }]);
    const w = await h.client.json("/api/v1/weekend");
    expect(w).toMatchObject({ ask: false, reach: "drive", origin: { from: "home" }, thin: false });
    expect(w.weekend.saturday).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(new Date(`${w.weekend.saturday}T00:00:00Z`).getUTCDay()).toBe(6);
    expect(w.suggestions.length).toBeGreaterThan(5);
    for (const s of w.suggestions) { expect(s.why.length).toBeGreaterThan(0); expect(s.distance_km).toBeLessThanOrEqual(300); }
    const names = w.suggestions.map((s: any) => s.name);
    expect(names).not.toContain("Calle Mayor");   // you've been
    const lookout = w.suggestions.find((s: any) => s.name === "Mirador del Valle");
    expect(lookout.why).toEqual(expect.arrayContaining(["A favourite of 2 explorers", "Dry and 24° on Saturday"]));
    expect(w.suggestions.find((s: any) => s.source === "saved").why).toContain("On your saved list");
    expect(w.suggestions.some((s: any) => s.why.some((x: string) => /^You often go to /.test(x)))).toBe(true);
    expect(w.weather).toMatchObject({ sunny: true, rainy: false, source: "Open-Meteo (forecast, not stored)" });
    // the whole place reference is in play from a chosen city: a famous street there, with its page
    const m = await h.client.json("/api/v1/weekend?city=madrid-q2807&reach=near");
    expect(m.origin).toMatchObject({ name: "Madrid", from: "chosen" });
    const gv = m.suggestions.find((s: any) => s.name === "Gran Vía");
    expect(gv).toMatchObject({ slug: "gran-via-q90020", source: "reference" });
    expect(gv.why).toContain("A famous street you haven't walked yet");
    // a rainy weekend favours indoor places, and says so
    h.fake.rainyWeekend = true;
    const wet = await h.client.json("/api/v1/weekend?city=madrid-q2807&reach=near");
    expect(wet.weather.rainy).toBe(true);
    const museum = wet.suggestions.find((s: any) => s.name === "Museo del Prado");
    expect(museum.why).toContain("Rain is likely on Saturday and Sunday (85%): an indoor pick");
    expect(wet.suggestions.findIndex((s: any) => s.name === "Museo del Prado")).toBeLessThan(wet.suggestions.findIndex((s: any) => s.name === "Gran Vía"));
    expect((await h.client.req("/api/v1/weekend?reach=space")).status).toBe(400);
  });

  it("asks once for a city when there's no home, and leans on open data for a thin history", async () => {
    await load();
    await h.signIn("eve");
    await exec((sql) => sql`update "user" set role = 'member' where email = 'eve@example.com'`);
    const w = await h.client.json("/api/v1/weekend");
    expect(w).toMatchObject({ origin: null, ask: true, suggestions: [] });
    expect((await h.client.req("/api/v1/weekend/origin", { method: "PUT", json: { city: "atlantis-q1" } })).status).toBe(404);
    expect(await (await h.client.req("/api/v1/weekend/origin", { method: "PUT", json: { city: "madrid-q2807" } })).json()).toEqual({ city: "madrid-q2807" });
    const after = await h.client.json("/api/v1/weekend");
    expect(after).toMatchObject({ ask: false, thin: true, origin: { name: "Madrid", from: "saved" } });
    expect(after.suggestions.length).toBeGreaterThan(0);
    expect(after.suggestions.every((s: any) => !s.why.some((x: string) => x.startsWith("You often go to")))).toBe(true);
  });
});
