/**
 * A fake Foursquare (v2 API + OAuth) and geoBoundaries, served over real HTTP so the unit tests and the browser
 * tests drive the app exactly as production does. Accounts: "owner" (600 checkins, lists, saves, photos, friends),
 * "eve" and "max" (new, empty histories). Point FOURSQUARE_API_BASE / _AUTH_URL / _TOKEN_URL at it, and the open-data
 * services with fakeServices().
 */
import CENSUS_VERO from "./fixtures/live/census-geocoder.json" with { type: "json" };
import { serve, type ServerType } from "@hono/node-server";
import { Hono } from "hono";
import type { AddressInfo } from "node:net";

// deterministic pseudo-random numbers (mulberry32)
function rng(seed: number) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function mkVenue(i: number, cc = "ES", rating?: number, signals = 50, cat = "Cocktail Bar", priv = false): any {
  const v: any = { id: `v${i}`, name: `Venue ${i}`, location: { lat: 40 + (i % 100) / 50, lng: -3 + (i % 37) / 10 + (cc === "JP" ? 100 : 0),
    cc, city: `City${i % 5}`, country: cc, address: `${i} Calle` },
    categories: [{ id: cat === "Cocktail Bar" ? "c1" : "c2", name: cat, primary: true }],
    stats: { checkinsCount: i, usersCount: i, tipCount: 1 } };
  if (priv) { v.location.isFuzzed = true; v.categories = [{ id: "home", name: "Home (private)" }]; }
  if (rating != null) { v.rating = rating; v.ratingSignals = signals; }
  return v;
}

const rect = (x0: number, y0: number, x1: number, y1: number) => ({ type: "Polygon", coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]] });

/** Two 'regions' (west/east of -1.2°) over the mock venues' box, each split into two 'provinces' at 41°N. */
function espBoundaries(level: number) {
  const feats = level === 1 ? [["W", rect(-4, 39.5, -1.2, 42.5)], ["E", rect(-1.2, 39.5, 1, 42.5)]]
    : [["Prov West-South", rect(-4, 39.5, -1.2, 41)], ["Prov West-North", rect(-4, 41, -1.2, 42.5)],
       ["Prov East-South", rect(-1.2, 39.5, 1, 41)], ["Prov East-North", rect(-1.2, 41, 1, 42.5)]];
  return { type: "FeatureCollection", features: feats.map(([n, g]) => ({ type: "Feature", properties: { shapeName: n, shapeID: n }, geometry: g })) };
}

export const PEOPLE: Record<string, any> = {
  eve: { id: "2", firstName: "Eve", contact: { email: "eve@example.com" } },
  max: { id: "3", firstName: "Max", contact: { email: "max@example.com" } },
};

export class FakeFoursquare {
  venues: Record<string, any> = {};
  checkins: any[] = [];
  firecrawlCalls: string[] = [];
  castleLookups = 0;
  climateCalls = 0; holidayCalls = 0; schoolCalls = 0; aiCalls = 0; aiPrompts: string[] = []; aiSystems: string[] = [];
  /** Set to "refusal" or "max_tokens" to answer the next AI call that way. */
  aiStop: string | null = null;
  gplacesCalls: { q: string; mask?: string; key?: string }[] = [];
  osmCalls: string[] = [];
  lists: Record<string, string[]>;
  meta: Record<string, [string, string]> = { L1: ["followed", "Great bars"], L2: ["followed", "Best beaches"] };
  calls = 0; failEvery = 0; rateLimit = 100000; nextList = 0;
  writes: [string, string, string?][] = []; deleted: string[] = []; renames: [string, string][] = [];
  saved402 = false; savedCalls = 0; geoCalls = 0;
  /** collections */
  friends = [{ id: "u9", firstName: "Ana", lastName: "Bravo", homeCity: "Madrid" }, { id: "u8", firstName: "Ben", lastName: "Cole" },
    { id: "u7", firstName: "Cai", lastName: "Dee" }];
  tips: any[] = []; libraryPhotos: any[] = [];
  /** place details: the member token is out of premium quota (402) → the app falls back to the Places API key */
  venue402 = false; venueCalls = 0; placesCalls = 0; searchCalls = 0; refCalls = 0; placesKey = "PLACES-KEY";
  osmChangesets = 120; wikidataEdits = 30;   // linked contributor accounts (the counts rise as tests "edit")
  /** the weekend forecast: rain on Saturday when true; wofCalls counts boundary files fetched */
  rainyWeekend = false; wofCalls = 0; meteoCalls = 0;
  /** the owner's Foursquare profile */
  owner: any = { id: "1", firstName: "D", lastName: "Owner", homeCity: "Madrid, Spain", contact: { email: "owner@example.com" } };
  /** who the next authorization code signs in as */
  nextWho = "owner";
  /** Accounts Foursquare won't issue a token for (like a real app not yet open to them): 400 access_denied. */
  refused = new Set<string>();
  /** redirect_uri sent to /authenticate, per code (the token exchange must repeat it) */
  redirects = new Map<string, string>();
  url = "";
  private server?: ServerType;

  constructor(nCheckins = 600) {
    const r = rng(1), pick = <T>(xs: T[]) => xs[Math.floor(r() * xs.length)];
    for (let i = 0; i < 1000; i++)
      this.venues[`v${i}`] = mkVenue(i, pick(["ES", "US", "JP", "IT"]), Math.round((7 + r() * 2.8) * 10) / 10, pick([3, 50, 400]),
        pick(["Cocktail Bar", "Pizza Place", "Art Museum", "Beach", "Hotel"]));
    this.venues.vhome = { ...mkVenue(9999, "ES", undefined, 50, "Cocktail Bar", true), id: "vhome" };
    for (let i = 0; i < nCheckins; i++)
      this.checkins.push({ id: `k${i}`, createdAt: 1300000000 + i * 3600, venue: this.venues[i % 10 === 0 ? "vhome" : `v${i % 700}`] });
    this.lists = { "self/todos": range(0, 300), "self/venuelikes": range(250, 330), L1: range(500, 560), L2: range(540, 600) };
    for (let i = 0; i < 30; i++) {   // photos on checkins 1..30
      const ck = this.checkins[i + 1];
      ck.photos = { count: 1, items: [{ id: `ph${String(i).padStart(4, "0")}`, createdAt: ck.createdAt, prefix: "https://fastly.4sqi.net/img/general/",
        suffix: `/abc${i}.jpg`, width: 1440, height: 1920 }] };
    }
    this.checkins[6].shout = "Café con leche ☕";
    const sticker = (id: string, name: string) => ({ id, name, stickerType: "unlockable", group: { name: "collectible", index: 1 },
      image: { prefix: "https://fastly.4sqi.net/img/sticker/", sizes: [60, 94], name: `/${id}.png` }, teaseText: `Unlock ${name}` });
    for (let i = 0; i < 40; i++) this.checkins[i].sticker = sticker(i % 4 ? "st_sunny" : "st_outdoors", i % 4 ? "Sunny" : "The Great Outdoors");
    this.checkins[45].sticker = sticker("st_rare", "Couch Surfer");
    for (let i = 2; i < 30; i += 4)   // friends tagged on some checkins ("with")
      this.checkins[i].with = [{ id: "u9", firstName: "Ana", lastName: "Bravo" }, ...(i % 8 === 2 ? [{ id: "u8", firstName: "Ben", lastName: "Cole" }] : [])];
    for (let i = 3; i < 60; i += 5) {   // friends liking and commenting on checkins
      this.checkins[i].likes = { count: 2, groups: [{ type: "friends", items: [{ id: "u9", firstName: "Ana", lastName: "Bravo" }, { id: "u7", firstName: "Cai", lastName: "Dee" }] }] };
      this.checkins[i].comments = { count: 1, items: [{ id: `cm${i}`, text: "Nice!", user: { id: "u8", firstName: "Ben", lastName: "Cole" } }] };
    }
    this.tips = range(0, 4).map((v, i) => ({ id: `t${i}`, createdAt: 1400000000 + i * 86400, text: `Try the special at ${v}`,
      agreeCount: i, venue: this.venues[v] }));
    this.libraryPhotos = [{ id: "lib1", createdAt: 1500000000, prefix: "https://fastly.4sqi.net/img/general/", suffix: "/lib1.jpg",
      width: 800, height: 600, venue: this.venues.v3 }];
  }

  /** Object storage: the "ia" bucket the tests use, and any other bucket by name (e.g. an archive bucket). */
  s3 = new Map<string, { body: Uint8Array; type: string; class?: string; at?: number }>();
  /** Multipart uploads in progress (id -> key and when started, ms), for the clean-up's unfinished-upload rule. */
  s3uploads = new Map<string, { key: string; bucket: string; at: number; parts: Map<number, Uint8Array>; cls?: string; type: string }>();
  /** "<bucket> <access key id>" for every storage request, to prove each bucket signs with its own keys. */
  s3auth: string[] = [];
  /** Damage every write to a bucket other than "ia" (to test that the move checks its copies). */
  corruptCopies = false;
  private buckets = new Map<string, Map<string, { body: Uint8Array; type: string; class?: string; at?: number }>>();
  bucket(name: string) { if (name === "ia") return this.s3; if (!this.buckets.has(name)) this.buckets.set(name, new Map()); return this.buckets.get(name)!; }
  app() {
    const app = new Hono();
    const h = () => ({ "X-RateLimit-Limit": String(this.rateLimit), "X-RateLimit-Remaining": String(Math.max(0, this.rateLimit - this.calls)) });
    const ok = (c: any, response: object) => c.json({ meta: { code: 200 }, response }, 200, h());
    const err = (c: any, status: number, errorType: string, errorDetail: string) => c.json({ meta: { code: status, errorType, errorDetail } }, status);
    const who = (c: any) => String(c.req.query("oauth_token") ?? "").replace(/^tok-/, "");

    // OAuth
    app.get("/oauth2/authenticate", (c) => {
      const u = new URL(c.req.query("redirect_uri")!);
      this.redirects.set(`code-${this.nextWho}`, c.req.query("redirect_uri")!);
      u.searchParams.set("code", `code-${this.nextWho}`);
      u.searchParams.set("state", c.req.query("state") ?? "");
      return c.redirect(u.toString());
    });
    app.on(["GET", "POST"], "/oauth2/access_token", async (c) => {
      const code = c.req.query("code") ?? (await c.req.parseBody().catch(() => ({} as any))).code ?? "";
      // like Foursquare: the redirect_uri must be exactly the one sent to /authenticate for this code
      const sent = this.redirects.get(String(code));
      if (!sent || c.req.query("redirect_uri") !== sent) return c.json({ error: "redirect_uri_mismatch" }, 400);
      if (c.req.query("client_secret") !== process.env.FOURSQUARE_CLIENT_SECRET) return c.json({ error: "invalid_client" }, 400);
      if (this.refused.has(String(code).replace(/^code-/, ""))) return c.json({ error: "access_denied" }, 400);
      return c.json({ access_token: `tok-${String(code).replace(/^code-/, "")}` });
    });
    // geoBoundaries
    app.get("/gb/:iso3/ALL/", (c) => c.req.param("iso3") !== "ESP" ? c.json({}, 404) : c.json([
      { boundaryType: "ADM1", admUnitCount: "19", simplifiedGeometryGeoJSON: `${this.url}/gbfiles/ESP-ADM1.geojson`, boundarySource: "mock", boundaryLicense: "CC BY 4.0" },
      { boundaryType: "ADM2", admUnitCount: "50", simplifiedGeometryGeoJSON: `${this.url}/gbfiles/ESP-ADM2.geojson` }]));
    // OpenStreetMap Nominatim: a box over Italy for any Italian division, nothing elsewhere
    // …and as a place search (jsonv2), for adding a place: one café named after the query, near the viewbox; nothing for "Nowhere"
    // US Census Geocoder: one known address in Vero Beach, Florida; anything else has no match
    app.get("/census/geocoder", (c) => {
      const a = (c.req.query("address") ?? "").toLowerCase();
      // a third point, 27.80 N: two EPA-estimated water systems and no electric utility (made up for the test)
      if (a.includes("estimated")) {
        const b = structuredClone(CENSUS_VERO.body);
        Object.assign(b.result.addressMatches[0], { matchedAddress: "1 ESTIMATED WAY, FELLSMERE, FL, 32948", coordinates: { x: -80.6, y: 27.8 } });
        return c.json(b);
      }
      // a rural point west of Fellsmere: the same answer moved to 27.70 N, 80.75 W (outside every water system)
      if (a.includes("fellsmere")) {
        const b = structuredClone(CENSUS_VERO.body);
        const m = b.result.addressMatches[0];
        m.matchedAddress = "9000 RURAL RD, FELLSMERE, FL, 32948";
        m.coordinates = { x: -80.75, y: 27.7 };
        return c.json(b);
      }
      if (!a.includes("vero beach")) return c.json({ result: { input: {}, addressMatches: [] } });
      // a real answer, recorded 2026-12-03 and trimmed to the fields we read (tests/fixtures/live/census-geocoder.json)
      return c.json(CENSUS_VERO.body);
    });
    // utilities at the Vero Beach point (HIFLD electric and gas, EPA water); nothing elsewhere
    const vero = (c: any) => Math.abs(Number((c.req.query("geometry") ?? "0,0").split(",")[1]) - 27.6386) < 0.01;
    const rural = (c: any) => Math.abs(Number((c.req.query("geometry") ?? "0,0").split(",")[1]) - 27.7) < 0.01;
    const fpl = { ID: "6452", NAME: "FLORIDA POWER & LIGHT CO", TYPE: "INVESTOR OWNED", WEBSITE: "www.fpl.com", TELEPHONE: "800-226-3545" };
    // the rural point sits where two territories overlap (made up for the test: a co-op beside FPL)
    // at Vero Beach the layer lists FPL twice, as split polygons do: that's one utility, not an overlap
    app.get("/hifld/electric/query", (c) => c.json({ features: vero(c) ? [{ attributes: fpl }, { attributes: fpl }]
      : rural(c) ? [{ attributes: fpl }, { attributes: { ID: "14610", NAME: "EXAMPLE RURAL ELECTRIC COOP", TYPE: "COOPERATIVE", WEBSITE: "NOT AVAILABLE", TELEPHONE: "NOT AVAILABLE" } }] : [] }));
    app.get("/hifld/gas/query", (c) => c.json({ features: [] }));
    app.get("/fbi/agency/byStateAbbr/:st", (c) => c.json(c.req.param("st") !== "FL" || !c.req.query("API_KEY") ? [] : [
      { ori: "FL0310100", agency_name: "Vero Beach Police Department", agency_type_name: "City", county_name: "INDIAN RIVER" },
      { ori: "FL0310000", agency_name: "Indian River County Sheriff's Office", agency_type_name: "County", county_name: "INDIAN RIVER" },
      { ori: "FL0130600", agency_name: "Miami Police Department", agency_type_name: "City", county_name: "MIAMI-DADE" }]));
    // EPA's real answer at the Vero Beach point, recorded 2026-12-03 (trimmed); Symbology_Field read live for FL3310206 on 2026-12-04.
    // At 27.80 N, two made-up systems: one EPA estimated, one with a value we don't know.
    const estimated = (c: any) => Math.abs(Number((c.req.query("geometry") ?? "0,0").split(",")[1]) - 27.8) < 0.01;
    app.get("/epa/water/query", (c) => c.json({ features: estimated(c) ? [
      { attributes: { PWSID: "FL0000001", PWS_Name: "EXAMPLE ESTATES WATER", Population_Served_Count: 250, Symbology_Field: "Modeled" } },
      { attributes: { PWSID: "FL0000002", PWS_Name: "EXAMPLE PARK UTILITY", Symbology_Field: "Something new" } }]
      : vero(c) ? [{ attributes: { PWSID: "FL3310206", PWS_Name: "VERO BEACH, CITY OF", Population_Served_Count: 37308,
      Service_Area_Type: "Municipality", Symbology_Field: "System Sourced", Detailed_Facility_Report: "https://echo.epa.gov/detailed-facility-report?fid=FL3310206&sys=SDWIS" } }] : [] }));
    // FEMA's real answer at the Vero Beach point, recorded 2026-12-03: zone X; nothing elsewhere
    app.get("/fema/nfhl/query", (c) => c.json({ features: vero(c)
      ? [{ attributes: { FLD_ZONE: "X", ZONE_SUBTY: "AREA OF MINIMAL FLOOD HAZARD", SFHA_TF: "F" } }] : [] }));
    app.get("/osm/search", (c, next) => {
      if (c.req.query("format") !== "jsonv2") return next();
      this.osmCalls.push(String(c.req.query("q")));
      return c.json(/Nowhere/.test(String(c.req.query("q"))) ? [] : [{ osm_type: "node", osm_id: 4242, lat: "40.0200", lon: "-2.9800", type: "cafe",
        name: String(c.req.query("q")), display_name: `${c.req.query("q")}, Main St, Testville`,
        address: { house_number: "1", road: "Main St", city: "Testville", postcode: "12345", country_code: "es" } }]);
    });
    app.get("/osm/reverse", (c) => c.json({ address: { house_number: "9", road: "Pin Lane", town: "Pinville", postcode: "54321", country_code: "es" } }));
    app.get("/osm/search", (c) => c.req.query("countrycodes") !== "it" ? c.json({ type: "FeatureCollection", features: [] })
      : c.json({ type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "Polygon",
        coordinates: [[[6.5, 36.5], [18.6, 36.5], [18.6, 47.1], [6.5, 47.1], [6.5, 36.5]]] } }] }));
    // Wikidata SPARQL: two UNESCO sites (one a serial site with a component at Venue 1), one national park at Venue 2
    // the place reference: World Bank indicators, the Factbook archive (index and raw files), OSM and Wikidata user APIs
    app.get("/worldbank/country/all/indicator/:code", (c) => {
      const code = c.req.param("code"), v = WB[code] ?? {};
      return c.json([{ page: 1, pages: 1, lastupdated: "2026-10-28" }, Object.entries(v).map(([iso3, value]) => ({ countryiso3code: iso3, date: "2025", value, indicator: { id: code } }))]);
    });
    app.get("/factbook-api/commits/master", (c) => c.json({ sha: "f4c7b00c" }));
    app.get("/factbook-api/git/trees/:sha", (c) => c.json({ tree: [{ path: "europe/sp.json" }, { path: "europe/fr.json" }, { path: "README.md" }] }));
    app.get("/factbook/:sha/:region/:file", (c) => {
      const f = c.req.param("file");
      const doc = (name: string, coast: string, high: string) => ({ Introduction: { Background: { text: `<p>${name} background.</p>` } },
        Geography: { "Area - comparative": { text: `slightly larger than an example for ${name}` }, Coastline: { text: coast }, Climate: { text: "temperate" },
          Elevation: { "highest point": { text: high }, "lowest point": { text: "Atlantic Ocean 0 m" } } },
        "People and Society": { Languages: { text: "Example language" } }, Government: { "National symbol(s)": { text: "an example symbol" } } });
      if (f === "sp.json") return c.json(doc("Spain", "4,964 km", "Pico del Teide 3,718 m"));
      if (f === "fr.json") return c.json(doc("France", "4,853 km", "Mont Blanc 4,810"));
      return c.json({}, 404);
    });
    app.get("/osmapi/user/details.json", (c) => (c.req.header("authorization") === "Bearer osm-token"
      ? c.json({ user: { id: 4242, display_name: "mapper_dana", changesets: { count: this.osmChangesets } } }) : c.json({}, 401)));
    app.get("/osmapi/user/:id", (c) => c.json({ user: { id: 4242, display_name: "mapper_dana", changesets: { count: this.osmChangesets } } }));
    app.get("/wikidataapi", (c) => c.json({ query: { users: [{ name: c.req.query("ususers"), editcount: this.wikidataEdits }] } }));
    app.get("/wikidata/sparql", (c) => {
      this.refCalls++;
      const q = String(c.req.query("query"));
      const b = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { value: v }]));
      if (q.startsWith("#ia:")) return c.json({ results: { bindings: reference(q).map(b) } });
      // open-data sets: class labels (castle's id has "moved", so it's looked up by name), lookups, and two sets
      // game photos (Wikimedia Commons via P18): only the tallest tower has one
      if (/wdt:P18 \?img/.test(q)) return c.json({ results: { bindings: /wd:Q501\b/.test(q)
        ? [b({ item: "http://www.wikidata.org/entity/Q501", img: "http://commons.wikimedia.org/wiki/Special:FilePath/Venue%20One%20Tower.jpg" })] : [] } });
      if (/rdfs:label \?l\. FILTER/.test(q)) return c.json({ results: { bindings: [
        b({ c: "http://www.wikidata.org/entity/Q11303", l: "skyscraper" }), b({ c: "http://www.wikidata.org/entity/Q23413", l: "something else" }),
        b({ c: "http://www.wikidata.org/entity/Q16560", l: "palace" }), b({ c: "http://www.wikidata.org/entity/Q39715", l: "lighthouse" })] } });
      if (/wdt:P279 \?sup/.test(q)) return c.json({ results: { bindings: /"castle"@en/.test(q) ? [b({ c: "http://www.wikidata.org/entity/Q9999", s: "120" })] : [] } });
      if (/wd:Q11303/.test(q)) return c.json({ results: { bindings: [
        b({ item: "http://www.wikidata.org/entity/Q501", itemLabel: "Venue One Tower", coord: "Point(-2.9 40.02)", iso: "ES", links: "40", v: "828" }),
        b({ item: "http://www.wikidata.org/entity/Q502", itemLabel: "Far Tower", coord: "Point(55.27 25.19)", iso: "AE", links: "90", v: "600" })] } });
      if (/wd:Q9999/.test(q)) this.castleLookups++;
      if (/wdt:P36/.test(q)) return c.json({ results: { bindings: [
        b({ item: "http://www.wikidata.org/entity/Q2807", itemLabel: "Madrid", coord: "Point(-3.7 40.42)", iso: "ES", links: "300" })] } });
      if (/sitelinks/.test(q)) return c.json({ results: { bindings: /Q207694/.test(q)
        ? [b({ item: "http://www.wikidata.org/entity/Q20", itemLabel: "Museo Uno", coord: "Point(-2.9 40.02)", iso: "ES", links: "60" })] : [] } });
      return c.json({ results: { bindings: /P757/.test(q) ? [
        b({ item: "http://www.wikidata.org/entity/Q1", itemLabel: "Old Town of Venue One", whs: "999", coord: "Point(-2.9 40.02)", iso: "ES" }),
        b({ item: "http://www.wikidata.org/entity/Q2", itemLabel: "Far Temple", whs: "998", coord: "Point(35.44 30.33)", iso: "JO" }),
        b({ item: "http://www.wikidata.org/entity/Q3", itemLabel: "Far Temple, part 2", whs: "998", coord: "Point(35.50 30.40)", iso: "JO" }),
      ] : [b({ item: "http://www.wikidata.org/entity/Q10", itemLabel: "Parque Nacional Uno", coord: "Point(-2.8 40.04)", iso: "ES", area: "50000000" })] } });
    });
    // Open-Meteo archive: synthetic daily weather with seasons (warm, dry, sunny summers), by hemisphere
    app.get("/openmeteo/archive", (c) => {
      this.climateCalls++;
      const lat = Number(c.req.query("latitude")), sign = lat < 0 ? -1 : 1;
      const time: string[] = [], hi: number[] = [], lo: number[] = [], rain: number[] = [], sun: number[] = [];
      let i = 0;
      for (let t = Date.parse(`${c.req.query("start_date")}T00:00:00Z`); t <= Date.parse(`${c.req.query("end_date")}T00:00:00Z`); t += 86400_000, i++) {
        const d = new Date(t), doy = (t - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400_000;
        const season = sign * Math.cos((2 * Math.PI * (doy - 200)) / 365);
        time.push(d.toISOString().slice(0, 10)); hi.push(21 + 12 * season); lo.push(10 + 10 * season);
        rain.push(((i * 37) % 100) / 100 < 0.35 - 0.25 * season ? 6 : 0); sun.push((8 + 4 * season) * 3600);
      }
      return c.json({ latitude: lat, daily: { time, temperature_2m_max: hi, temperature_2m_min: lo, precipitation_sum: rain, sunshine_duration: sun } });
    });
    // Nager.Date: two public holidays a year anywhere
    app.get("/nager/PublicHolidays/:year/:cc", (c) => { this.holidayCalls++; const y = c.req.param("year");
      return c.json([{ date: `${y}-01-01`, localName: "Año Nuevo", name: "New Year's Day", global: true }, { date: `${y}-10-12`, name: "National Day", global: true },
        { date: `${y}-07-25`, name: "A regional day", global: false }]); });
    // Who's On First: Malasaña's outline (an attribution-licensed source), Chueca's (OpenStreetMap: share-alike), nothing else
    app.get("/wof/:a/:b/:c/:file", (c) => {
      this.wofCalls++;
      const id = c.req.param("file").replace(".geojson", "");
      if (id === "85922583") return c.json({ type: "Feature", properties: { "wof:id": 85922583, "src:geom": "quattroshapes" }, geometry: rect(-3.71, 40.42, -3.70, 40.43) });
      if (id === "85922584") return c.json({ type: "Feature", properties: { "wof:id": 85922584, "src:geom": "osm" }, geometry: rect(-3.70, 40.42, -3.69, 40.43) });
      return c.json({}, 404);
    });
    // Open-Meteo: the coming weekend's forecast (dry by default)
    app.get("/open-meteo", (c) => {
      this.meteoCalls++;
      const days = [c.req.query("start_date"), c.req.query("end_date")];
      return c.json({ daily: { time: days, precipitation_probability_max: this.rainyWeekend ? [85, 70] : [5, 10], temperature_2m_max: this.rainyWeekend ? [12, 13] : [24, 26] } });
    });
    // Overpass: one state park in California, none elsewhere
    app.get("/overpass", (c) => { this.refCalls++; const data = String(c.req.query("data"));
      if (/relation\(id:/.test(data)) return c.json({ elements: worldRelations(data) });
      // a route relation (a themed tour): ways along a line north from Springer Mountain, ~11 km apart, out of order
      if (/ia:tour:/.test(data)) return c.json({ elements: /appalachian-trail/.test(data)
        ? [3, 0, 7, 1, 5, 2, 8, 4, 6, 9].map((i) => ({ type: "way", id: 100 + i, center: { lat: 34.63 + i * 0.1, lon: -84.19 } })) : [] });
      return c.json({ elements: /US-CA/.test(data)
      ? [{ type: "way", id: 1, center: { lat: 37.8, lon: -122.4 }, tags: { name: "Example State Park" } }] : [] }); });
    // OpenHolidays: one school holiday a year (late July to early September) in Spain's Madrid region, none elsewhere
    app.get("/openholidays/SchoolHolidays", (c) => { this.schoolCalls++; const y = String(c.req.query("validFrom")).slice(0, 4);
      return c.json(c.req.query("countryIsoCode") === "ES" ? [{ id: "x", startDate: `${y}-07-25`, endDate: `${y}-09-07`, type: "SchoolHolidays",
        name: [{ language: "EN", text: "Summer holidays" }], nationwide: false, subdivisions: [{ code: "ES-MD", shortName: "MD" }] }] : []); });
    // Wikivoyage: the wikitext of one article with listings (a description we must never copy)
    app.get("/wikivoyage", (c) => { const page = String(c.req.query("page"));
      if (!/Madrid|City1/.test(page)) return c.json({ error: { code: "missingtitle" } });
      return c.json({ parse: { title: page, wikitext: "==See==\n* {{see\n| name=Museo Uno | alt= | url= | lat=40.02 | long=-2.91\n| content=A SECRET DESCRIPTION we never copy.\n}}\n"
        + "* {{eat | name=[[Casa Comida]] | lat=40.03 | long=-2.92 | content=Another description.}}\n* {{listing | type=do | name=Paseo sin mapa | content=No place given.}}\n" } }); });
    // Anthropic Messages: arranges the stops it's given into day 1 and day 2, and reports its usage
    app.post("/anthropic/v1/messages", async (c) => {
      this.aiCalls++;
      if (!c.req.header("x-api-key")) return c.json({ error: { type: "authentication_error" } }, 401);
      const b: any = await c.req.json(); this.aiPrompts.push(b.messages[0].content); this.aiSystems.push(String(b.system ?? ""));
      if (this.aiStop) { const stop_reason = this.aiStop; this.aiStop = null;
        return c.json({ content: [{ type: "text", text: "{\"days\": [" }], stop_reason, usage: { input_tokens: 1000, output_tokens: 500 } }); }
      const prompt = String(b.messages[0].content);
      if (/travel story/.test(prompt)) {   // a story draft: names the first place it was given, invents nothing
        const place = /"places":\[\{"name":"([^"]+)"/.exec(prompt)?.[1] ?? "the first stop";
        const story = { title: "A few days away", summary: `We started at ${place}.`, body: `We set off early.\n\n### Day 1\n\nWe started at ${place}.`, check: ["How you got there"] };
        return c.json({ content: [{ type: "text", text: JSON.stringify(story) }], usage: { input_tokens: 1200, output_tokens: 400 } });
      }
      const refs = [...String(b.messages[0].content).matchAll(/"ref":"(s\d+)"/g)].map((m) => m[1]);
      const days = [{ day: 1, items: refs.slice(0, 1).map((ref) => ({ ref, time: "09:30", why: "Start early here" })) },
        { day: 2, items: refs.slice(1).map((ref, i) => ({ ref, time: `1${i}:00`, why: "Close to the first" })) }];
      return c.json({ content: [{ type: "text", text: `Here you go: ${JSON.stringify({ days })}` }], usage: { input_tokens: 1000, output_tokens: 500 } });
    });
    app.get("/gbfiles/:file", (c) => { this.geoCalls++; return c.json(espBoundaries(Number(c.req.param("file").at(-9)))); });

    // API
    app.get("/places/search", (c) => {   // rating-sorted search; refuses Premium fields like a free-tier key
      this.searchCalls++;
      if (c.req.header("authorization") !== `Bearer ${this.placesKey}`) return c.json({ message: "unauthorized" }, 401);
      const fields = String(c.req.query("fields") ?? "");
      if (/rating|stats|price|popularity|tips|photos/.test(fields)) return c.json({ message: "premium field" }, 402);
      const [la, lo] = String(c.req.query("ll")).split(",").map(Number);
      const near = Object.values(this.venues).filter((v: any) => Math.abs(v.location.lat - la) < 0.5 && Math.abs(v.location.lng - lo) < 0.5)
        .sort((a: any, b: any) => (b.rating ?? 0) - (a.rating ?? 0)).slice(0, Number(c.req.query("limit") ?? 10));
      return c.json({ results: near.map((v: any) => ({ fsq_place_id: v.id, name: v.name, latitude: v.location.lat, longitude: v.location.lng,
        location: { locality: v.location.city, country: v.location.cc }, categories: v.categories.map((x: any) => ({ fsq_category_id: x.id, name: x.name })) })) });
    });
    app.get("/places/:id", (c) => {   // Places API (service key, new schema)
      this.placesCalls++;
      if (c.req.header("authorization") !== `Bearer ${this.placesKey}` || !c.req.header("x-places-api-version")) return c.json({ message: "unauthorized" }, 401);
      const v = this.venues[c.req.param("id")];
      if (!v) return c.json({ message: "not found" }, 404);
      return c.json({ fsq_place_id: v.id, name: v.name, latitude: v.location.lat, longitude: v.location.lng,
        location: { address: v.location.address, locality: v.location.city, country: v.location.cc },
        categories: v.categories.map((x: any) => ({ fsq_category_id: x.id, name: x.name })),
        rating: v.rating, stats: { total_ratings: v.ratingSignals, total_tips: 3 }, price: 2, website: "https://example.com" });
    });
    app.use("/v2/*", async (c, next) => {
      this.calls++;
      if (this.failEvery && this.calls % this.failEvery === 0) return c.json({ meta: { code: 500, errorType: "server_error" } }, 500);
      const path = c.req.path.slice(c.req.path.indexOf("/v2/"));   // also when mounted under a prefix
      if (PEOPLE[who(c)]) {   // a brand-new member: profile only, empty history
        if (path === "/v2/users/self") return ok(c, { user: PEOPLE[who(c)] });
        if (path === "/v2/users/self/checkins") return ok(c, { checkins: { count: 0, items: [] } });
        if (path === "/v2/users/self/lists") return ok(c, { lists: { count: 0, items: [] } });
        if (path === "/v2/venues/categories") return ok(c, { categories: [] });
        if (path === "/v2/users/self/friends") return ok(c, { friends: { count: 0, items: [] } });
        if (path === "/v2/users/self/tips") return ok(c, { tips: { count: 0, items: [] } });
        if (path === "/v2/users/self/mayorships") return ok(c, { mayorships: { count: 0, items: [] } });
        if (path === "/v2/users/self/photos") return ok(c, { photos: { count: 0, items: [] } });
        if (path === "/v2/users/self/trips") return err(c, 404, "endpoint_error", "not found");
        if (path === "/v2/users/self/stickers") return err(c, 404, "endpoint_error", "not found");
        if (/^\/v2\/lists\/self\//.test(path)) return ok(c, { list: { listItems: { count: 0, items: [] } } });
        return err(c, 401, "invalid_auth", "not in the fake");
      }
      if (who(c) !== "owner") return err(c, 401, "invalid_auth", "OAuth token invalid or revoked.");
      await next();
    });
    app.get("/v2/venues/:id{v[0-9]+}", (c) => {
      this.venueCalls++;
      if (this.venue402) return err(c, 402, "quota_exceeded", "Premium quota exceeded");
      const v = this.venues[c.req.param("id")];
      return v ? ok(c, { venue: v }) : err(c, 404, "not_found", "no venue");
    });
    // collections: friends, tips, mayorships, photo library; Swarm trips aren't offered (404)
    const page = (c: any, all: any[]) => all.slice(Number(c.req.query("offset") ?? 0), Number(c.req.query("offset") ?? 0) + Number(c.req.query("limit") ?? 100));
    app.get("/v2/users/self/friends", (c) => ok(c, { friends: { count: this.friends.length, items: page(c, this.friends) } }));
    app.get("/v2/users/self/tips", (c) => ok(c, { tips: { count: this.tips.length, items: page(c, this.tips) } }));
    app.get("/v2/users/self/mayorships", (c) => ok(c, { mayorships: { count: 2, items: [{ venue: this.venues.v1 }, { venue: this.venues.v7 }] } }));
    app.get("/v2/users/self/photos", (c) => ok(c, { photos: { count: this.libraryPhotos.length, items: page(c, this.libraryPhotos) } }));
    app.get("/v2/users/self/trips", (c) => err(c, 404, "endpoint_error", "not found"));
    // unlocked stickers (the owner's account offers the list): two used, one unlocked but never used, one still locked
    const st = (id: string, name: string, extra: any = {}) => ({ id, name, stickerType: "unlockable", group: { name: "collectible", index: 1 },
      image: { prefix: "https://fastly.4sqi.net/img/sticker/", sizes: [60, 94], name: `/${id}.png` }, teaseText: `Unlock ${name}`, ...extra });
    app.get("/v2/users/self/stickers", (c) => ok(c, { stickers: { count: 4, items: [st("st_sunny", "Sunny"), st("st_outdoors", "The Great Outdoors"),
      st("st_shelf", "Shelf Life"), st("st_locked", "Mile High", { locked: true })] } }));
    // Google Places API (New) Text Search, IDs only: finds a place when the query names a venue we know
    app.post("/gplaces/v1/*", async (c) => {
      const b = await c.req.json(), key = c.req.header("x-goog-api-key"), mask = c.req.header("x-goog-fieldmask");
      this.gplacesCalls.push({ q: b.textQuery, mask, key });
      if (key !== "G-KEY") return c.json({ error: { code: 403 } }, 403);
      const id = `ChIJ-${String(b.textQuery).split(",")[0].replace(/\W+/g, "")}`;
      // names and places only when the field mask asks for them (the paid Pro fields)
      const pro = /displayName/.test(mask ?? "") ? { displayName: { text: String(b.textQuery) }, formattedAddress: "1 Google Way, Testville", location: { latitude: 40.03, longitude: -2.97 } } : {};
      return c.json(/Nowhere/.test(b.textQuery) ? {} : { places: [{ id, ...pro }] });
    });
    // Firecrawl (weekly research)
    app.post("/firecrawl/v2/search", async (c) => {
      const q = String((await c.req.json()).query);
      this.firecrawlCalls.push(`search:${q}`);
      const url = /sticker/i.test(q) ? `${this.url}/pages/stickers` : /state parks of/i.test(q) ? "https://en.wikipedia.org/wiki/List_of_state_parks"
        : `${this.url}/pages/list`;
      return c.json({ success: true, creditsUsed: 2, data: { web: [{ url, title: "A list", description: "" }] } });
    });
    app.post("/firecrawl/v2/scrape", async (c) => {
      const b = await c.req.json();
      this.firecrawlCalls.push(`scrape:${b.url}`);
      const json = /stickers/.test(b.url) ? { stickers: [{ name: "Sunny", unlock: "Check in when it's sunny" }, { name: "Mile High", unlock: "Fly" },
        { name: "Night Owl", unlock: "Check in after 3am", image: "https://fastly.4sqi.net/img/sticker/owl.png" }] }
        : /wikipedia/.test(b.url) ? { parks: [{ name: "Big Basin Redwoods State Park", latitude: 37.17, longitude: -122.22 }, { name: "Nowhere Park" }] }
        : { places: [{ name: "Kew Gardens", country: "UK", rank: 1 }, { name: "Keukenhof", rank: 2 }, { name: "Butchart Gardens", rank: 3 },
          { name: "Gardens by the Bay", rank: 4 }, { name: "Imaginary Garden of Tests", rank: 5 }] };
      return c.json({ success: true, data: { json, metadata: { creditsUsed: 5 } } });
    });
    app.get("/v2/users/self", (c) => ok(c, { user: { ...this.owner, checkins: { count: this.checkins.length } } }));
    app.get("/v2/venues/categories", (c) => ok(c, { categories: [{ id: "food", name: "Food", categories: [{ id: "c2", name: "Pizza Place" }] },
      { id: "night", name: "Nightlife Spot", categories: [{ id: "c1", name: "Cocktail Bar" }] }] }));
    app.get("/v2/users/self/checkins", (c) => {
      const after = Number(c.req.query("afterTimestamp") ?? 0), before = Number(c.req.query("beforeTimestamp") ?? 1e12);
      const items = this.checkins.filter((k) => after < k.createdAt && k.createdAt < before).sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, Number(c.req.query("limit")));
      return ok(c, { checkins: { count: this.checkins.length, items } });
    });
    app.get("/v2/users/self/lists", (c) => {
      const items = Object.entries(this.meta).filter(([, [kind]]) => kind === c.req.query("group"))
        .map(([id, [, name]]) => ({ id, name, user: { firstName: "X" }, listItems: { count: this.lists[id]?.length ?? 0 } }));
      return ok(c, { lists: { count: items.length, items } });
    });
    app.post("/v2/lists/add", async (c) => {
      const f = await c.req.parseBody() as any, id = `B${++this.nextList}`;
      this.lists[id] = []; this.meta[id] = ["created", f.name];
      return ok(c, { list: { id, name: f.name, canonicalUrl: `https://foursquare.com/u/1/list/${id}` } });
    });
    app.post("/v2/lists/:id{.+}/additem", async (c) => {
      const lid = c.req.param("id"), vid = String((await c.req.parseBody()).venueId);
      if (lid === "self/todos") { this.savedCalls++; if (this.saved402) return err(c, 402, "credits_exhausted", "Credits exhausted"); }
      const lst = (this.lists[lid] ??= []);
      if (lid !== "self/todos" && lst.length >= 200) return err(c, 400, "param_error", "List is full (maximum 200)");
      if (lst.includes(vid) && lid !== "self/todos") return err(c, 400, "param_error", "Venue already on list");
      if (!lst.includes(vid)) lst.push(vid);
      this.writes.push([lid, vid]);
      return ok(c, { item: { id: `it-${lid}-${vid}` } });
    });
    app.post("/v2/lists/:id{.+}/deleteitem", async (c) => {
      const lid = c.req.param("id"), f = await c.req.parseBody() as any, item = String(f.itemId ?? "");
      const vid = f.venueId ?? (item.startsWith("it-") ? item.split("-").at(-1) : item.slice(1));
      this.lists[lid] = (this.lists[lid] ?? []).filter((x) => x !== vid);
      this.writes.push(["delete", lid, vid]);
      return ok(c, {});
    });
    app.post("/v2/lists/:id{.+}/update", async (c) => {
      const lid = c.req.param("id"), name = String((await c.req.parseBody()).name);
      this.meta[lid] = [this.meta[lid]?.[0] ?? "created", name]; this.renames.push([lid, name]);
      return ok(c, { list: { id: lid, name } });
    });
    app.post("/v2/lists/:id{.+}/delete", (c) => {
      const lid = c.req.param("id");
      if (!this.lists[lid]) return err(c, 404, "not_found", "No list");
      delete this.lists[lid]; delete this.meta[lid]; this.deleted.push(lid);
      return ok(c, {});
    });
    app.get("/v2/lists/:id{.+}", (c) => {
      const lid = c.req.param("id"), off = Number(c.req.query("offset") ?? 0), lim = Number(c.req.query("limit") ?? 30);
      const ids = this.lists[lid] ?? [];
      return ok(c, { list: { id: lid, listItems: { count: ids.length, items: ids.slice(off, off + lim).map((x) => ({ id: `i${x}`, venue: this.venues[x] })) } } });
    });
    app.all("/v2/*", (c) => err(c, 404, "not_found", c.req.path));
    // S3-compatible object storage (path style: /s3/<bucket>/<key>), enough for backups and the media archive
    app.get("/img/:name", (c) => new Response(new Uint8Array([137, 80, 78, 71, 1, 2, 3]), { headers: { "Content-Type": "image/png" } }));
    app.use("/s3/*", async (c, next) => {
      const id = (c.req.header("authorization") ?? "").match(/Credential=([^/]+)\//)?.[1] ?? "-";
      this.s3auth.push(`${c.req.path.split("/")[2]} ${id}`);
      await next();
    });
    app.get("/s3/:bucket", (c) => {
      const s3 = this.bucket(c.req.param("bucket")), prefix = c.req.query("prefix") ?? "", cut = 0;
      const xe = (x: string) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;");
      if (c.req.query("uploads") !== undefined)
        return c.text(`<ListMultipartUploadsResult><IsTruncated>false</IsTruncated>${[...this.s3uploads].filter(([, u]) => u.bucket === c.req.param("bucket"))
          .map(([id, u]) => `<Upload><Key>${xe(u.key)}</Key><UploadId>${id}</UploadId><Initiated>${new Date(u.at).toISOString()}</Initiated></Upload>`).join("")}</ListMultipartUploadsResult>`, 200, { "Content-Type": "application/xml" });
      const keys = [...s3.keys()].filter((k) => k.startsWith(prefix)).sort();
      return c.text(`<?xml version="1.0"?><ListBucketResult><IsTruncated>false</IsTruncated>${keys.map((k) => `<Contents><Key>${xe(k.slice(cut))}</Key><Size>${s3.get(k)!.body.length}</Size><StorageClass>${s3.get(k)!.class ?? "STANDARD"}</StorageClass><LastModified>${new Date(s3.get(k)!.at ?? Date.now()).toISOString()}</LastModified></Contents>`).join("")}</ListBucketResult>`,
        200, { "Content-Type": "application/xml" });
    });
    // multipart copies (files over 5 GB): start, copy byte ranges as parts, finish
    const uploads = this.s3uploads;
    app.post("/s3/:bucket/*", async (c) => {
      const s3 = this.bucket(c.req.param("bucket")), key = decodeURIComponent(c.req.path.replace(/^\/s3\/[^/]+\//, ""));
      if (c.req.query("uploads") !== undefined) {
        const id = `up${uploads.size + 1}-${Date.now()}`;
        uploads.set(id, { key, bucket: c.req.param("bucket"), at: Date.now(), parts: new Map(), cls: c.req.header("x-amz-storage-class") ?? undefined, type: c.req.header("content-type") ?? "application/octet-stream" });
        return c.text(`<InitiateMultipartUploadResult><UploadId>${id}</UploadId></InitiateMultipartUploadResult>`);
      }
      const u = uploads.get(c.req.query("uploadId") ?? "");
      if (!u) return c.text("NoSuchUpload", 404);
      const nums = [...(await c.req.text()).matchAll(/<PartNumber>(\d+)<\/PartNumber>/g)].map((m) => Number(m[1]));
      const body = new Uint8Array(nums.reduce((a, n) => a + u.parts.get(n)!.length, 0));
      let at = 0; for (const n of nums) { body.set(u.parts.get(n)!, at); at += u.parts.get(n)!.length; }
      s3.set(key, { body, type: u.type, class: u.cls });
      return c.text("<CompleteMultipartUploadResult/>");
    });
    app.on(["PUT", "GET", "HEAD", "DELETE"], "/s3/:bucket/*", async (c) => {
      const s3 = this.bucket(c.req.param("bucket")), key = decodeURIComponent(c.req.path.replace(/^\/s3\/[^/]+\//, ""));
      if (c.req.method === "PUT" && c.req.query("partNumber")) {
        const u = uploads.get(c.req.query("uploadId") ?? ""), [, from, ...rest] = decodeURIComponent(c.req.header("x-amz-copy-source") ?? "").split("/");
        const o = this.bucket(from).get(rest.join("/")), r = (c.req.header("x-amz-copy-source-range") ?? "").match(/^bytes=(\d+)-(\d+)$/);
        if (!u || !o || !r) return c.text("InvalidRequest", 400);
        u.parts.set(Number(c.req.query("partNumber")), o.body.slice(Number(r[1]), Number(r[2]) + 1));
        return c.text(`<CopyPartResult><ETag>"p${c.req.query("partNumber")}"</ETag></CopyPartResult>`);
      }
      if (c.req.method === "PUT") {
        const src = c.req.header("x-amz-copy-source"), cls = c.req.header("x-amz-storage-class") ?? undefined;
        if (src) {   // "/<bucket>/<key>": a copy within or across buckets
          const [, from, ...rest] = decodeURIComponent(src).split("/"), o = this.bucket(from).get(rest.join("/"));
          if (!o) return c.text("NoSuchKey", 404);
          s3.set(key, { ...o, body: this.corruptCopies && s3 !== this.s3 ? o.body.slice(1) : o.body, class: cls }); return c.text("<CopyObjectResult/>");
        }
        const raw = new Uint8Array(await c.req.arrayBuffer());
        s3.set(key, { body: this.corruptCopies && s3 !== this.s3 && !key.startsWith(".ia-check/") ? raw.slice(1) : raw, type: c.req.header("content-type") ?? "application/octet-stream", class: cls });
        return c.body(null, 200);
      }
      const o = s3.get(key);
      if (c.req.method === "DELETE" && c.req.query("uploadId")) { uploads.delete(c.req.query("uploadId")!); return c.body(null, 204); }
      if (c.req.method === "DELETE") { s3.delete(key); return c.body(null, 204); }
      if (!o) return c.text("NoSuchKey", 404);
      const etag = `"${o.body.length}-${o.body[0] ?? 0}"`;
      const m = (c.req.header("range") ?? "").match(/^bytes=(\d+)-(\d*)$/);   // byte ranges, as R2 answers them
      if (m) {
        const start = Number(m[1]), end = Math.min(m[2] ? Number(m[2]) : o.body.length - 1, o.body.length - 1);
        if (start >= o.body.length) return c.body(null, 416, { "Content-Range": `bytes */${o.body.length}` });
        const part = o.body.slice(start, end + 1);
        return new Response(part as BodyInit, { status: 206, headers: { "Content-Type": o.type, "Content-Range": `bytes ${start}-${end}/${o.body.length}`,
          "Content-Length": String(part.length), "Accept-Ranges": "bytes", ETag: etag } });
      }
      return c.req.method === "HEAD" ? c.body(null, 200, { "Content-Length": String(o.body.length), ETag: etag })
        : new Response(o.body as BodyInit, { headers: { "Content-Type": o.type, ETag: etag } });
    });
    return app;
  }

  async start(): Promise<string> {
    await new Promise<void>((resolve) => { this.server = serve({ fetch: this.app().fetch, port: 0 }, () => resolve()); });
    this.url = `http://127.0.0.1:${(this.server!.address() as AddressInfo).port}`;
    return this.url;
  }

  async stop() { await new Promise((r) => this.server?.close(r)); }

}

/** The settings that point the app's open-data services at a fake (set per process with config.override, never saved). */
export const fakeServices = (url: string): Record<string, string> => ({
  "services.worldbank": `${url}/worldbank`, "services.factbook": `${url}/factbook`, "services.factbook_api": `${url}/factbook-api`,
  "services.osm_api": `${url}/osmapi`, "services.wikidata_api": `${url}/wikidataapi`,
  "services.census_geocoder": `${url}/census/geocoder`, "services.fema_nfhl": `${url}/fema/nfhl`,
  "services.fbi_cde": `${url}/fbi`, "services.hifld_electric": `${url}/hifld/electric`, "services.hifld_gas": `${url}/hifld/gas`, "services.epa_water": `${url}/epa/water`,
  "services.geoboundaries": `${url}/gb/{iso3}/ALL/`, "services.nominatim": `${url}/osm/search`, "services.wikidata": `${url}/wikidata/sparql`,
  "services.overpass": `${url}/overpass`, "services.firecrawl": `${url}/firecrawl`,
  "services.openmeteo": `${url}/openmeteo/archive`, "services.nager": `${url}/nager`, "services.whosonfirst": `${url}/wof`, "services.open_meteo": `${url}/open-meteo`,
  "services.openholidays": `${url}/openholidays`, "services.wikivoyage": `${url}/wikivoyage`, "services.anthropic": `${url}/anthropic`,
});

const range = (a: number, b: number) => Array.from({ length: b - a }, (_, i) => `v${a + i}`);

// ------------------------------------------------------------------------------------- the place reference (fake)
const E = (q: string) => `http://www.wikidata.org/entity/${q}`;
const COUNTRIES = [
  { q: "Q29", name: "Spain", iso2: "ES", iso3: "ESP", fips: "SP", cont: "Europe", pop: "48000000", area: "505990", wh: 50, np: 16 },
  { q: "Q142", name: "France", iso2: "FR", iso3: "FRA", fips: "FR", cont: "Europe", pop: "68000000", area: "643801", wh: 52, np: 11 },
  { q: "Q38", name: "Italy", iso2: "IT", iso3: "ITA", fips: "IT", cont: "Europe", pop: "59000000", area: "301340", wh: 60, np: 25 },
  { q: "Q45", name: "Portugal", iso2: "PT", iso3: "PRT", fips: "PO", cont: "Europe", pop: "10400000", area: "92212", wh: 17, np: 1 },
  { q: "Q183", name: "Germany", iso2: "DE", iso3: "DEU", fips: "GM", cont: "Europe", pop: "84000000", area: "357588", wh: 54, np: 16 },
  { q: "Q33", name: "Finland", iso2: "FI", iso3: "FIN", fips: "FI", cont: "Europe", pop: "5600000", area: "338455", wh: 7, np: 41 },
  { q: "Q17", name: "Japan", iso2: "JP", iso3: "JPN", fips: "JA", cont: "Asia", pop: "124000000", area: "377975", wh: 26, np: 34 },
  { q: "Q29999", name: "Kingdom of the Netherlands", iso2: "NL", iso3: "NLD", fips: "NL", cont: "Europe", pop: "17900000", area: "41850", wh: 13, np: 21 },
];
const REGIONS = [{ q: "Q5756", name: "Community of Madrid", code: "ES-MD", pop: "7000000" }, { q: "Q5705", name: "Catalonia", code: "ES-CT", pop: "8000000" }];
const CITIES = [
  { q: "Q2807", name: "Madrid", r: "Q5756", pop: "3300000", sub: "madrid" }, { q: "Q1492", name: "Barcelona", r: "Q5705", pop: "1600000", ao: "sagrada-familia" },
  { q: "Q8818", name: "Valencia", r: "", pop: "800000" }, { q: "Q8717", name: "Seville", r: "", pop: "680000" }, { q: "Q10305", name: "Zaragoza", r: "", pop: "675000" },
];
const WITHIN = [
  { q: "Q90001", name: "Museo del Prado", t: "Q33506", sl: 90, visitors: 3200000, web: "https://www.museodelprado.es", h: "Bien de Interés Cultural", coord: "Point(-3.6921 40.4138)" },
  { q: "Q90002", name: "Museo Reina Sofía", t: "Q33506", sl: 60, visitors: 4400000 }, { q: "Q90003", name: "Museo Thyssen", t: "Q33506", sl: 40, visitors: 1000000 },
  { q: "Q90004", name: "Torre de Cristal", t: "Q11303", sl: 20, height: 249 }, { q: "Q90005", name: "Torre Espacio", t: "Q11303", sl: 25, height: 236 },
  { q: "Q90006", name: "Torre Picasso", t: "Q11303", sl: 22, height: 157 }, { q: "Q90007", name: "Malasaña", t: "Q123705", sl: 12 },
  { q: "Q90008", name: "Monumento a Daoíz y Velarde", t: "Q4989906", sl: 5, coord: "Point(-3.7045 40.4268)" },
];
/** Neighbourhoods and streets of Madrid (#ia:local): six neighbourhoods and districts, five famous streets, a famous square,
 * and a street with too few articles to count. Calle Mayor sits on Venue 1, which the owner has checked in at. */
const LOCAL = [
  { q: "Q90007", name: "Malasaña", t: "Q123705", sl: 12, pop: 45000, area: 1200000, wof: "85922583", coord: "Point(-3.705 40.425)" },
  { q: "Q90010", name: "Chueca", t: "Q123705", sl: 8, pop: 25000, area: 600000, wof: "85922584", coord: "Point(-3.695 40.423)" },
  { q: "Q90011", name: "Lavapiés", t: "Q123705", sl: 9, pop: 50000, area: 1000000, wof: "85922585", coord: "Point(-3.701 40.408)" },
  { q: "Q90012", name: "Salamanca", t: "Q4286337", sl: 20, pop: 145000, area: 5400000, coord: "Point(-3.677 40.43)" },
  { q: "Q90013", name: "Retiro", t: "Q4286337", sl: 15, pop: 118000, area: 6100000, coord: "Point(-3.676 40.411)" },
  { q: "Q90014", name: "Chamberí", t: "Q4286337", sl: 14, pop: 137000, area: 4700000, coord: "Point(-3.704 40.436)" },
  { q: "Q90020", name: "Gran Vía", t: "Q79007", sl: 30, len: 1316, inception: "1910-04-04T00:00:00Z", coord: "Point(-3.7038 40.4203)" },
  { q: "Q90021", name: "Calle de Alcalá", t: "Q79007", sl: 12, len: 10500, named: "Q90090", namedLabel: "Alcalá de Henares", coord: "Point(-3.69 40.42)" },
  { q: "Q90022", name: "Paseo de la Castellana", t: "Q54114", sl: 18, len: 6700, coord: "Point(-3.69 40.44)" },
  { q: "Q90023", name: "Paseo del Prado", t: "Q54114", sl: 15, len: 1100, h: "Bien de Interés Cultural", coord: "Point(-3.692 40.413)" },
  { q: "Q90024", name: "Calle Mayor", t: "Q79007", sl: 7, len: 800, coord: "Point(-2.9 40.02)" },
  { q: "Q90025", name: "Plaza Mayor", t: "Q174782", sl: 40, coord: "Point(-3.7074 40.4155)" },
  { q: "Q90026", name: "Calle Menor", t: "Q79007", sl: 4, len: 300, coord: "Point(-3.70 40.41)" },
];
const MICHELIN = [
  { q: "Q90030", name: "DiverXO", stars: "3", when: "2024-01-01T00:00:00Z", coord: "Point(-3.69 40.45)" }, { q: "Q90030", name: "DiverXO", stars: "2", when: "2012-01-01T00:00:00Z", coord: "Point(-3.69 40.45)" },
  { q: "Q90031", name: "Coque", stars: "2", when: "2024-01-01T00:00:00Z", coord: "Point(-3.68 40.43)" },
];
const WB: Record<string, Record<string, number>> = {
  "SP.POP.TOTL": { ESP: 48600000, FRA: 68300000, ITA: 58900000, PRT: 10500000, DEU: 83500000, FIN: 5600000, JPN: 124000000 },
  "SP.DYN.LE00.IN": { ESP: 83.8, FRA: 83.0, ITA: 83.5, PRT: 82.0, DEU: 81.2, FIN: 82.1, JPN: 84.7 },
  "ST.INT.ARVL": { ESP: 85000000, FRA: 100000000, ITA: 57000000, PRT: 18000000, DEU: 35000000, FIN: 3000000, JPN: 25000000 },
};
function reference(q: string): Record<string, string>[] {
  const kind = q.slice(4, q.indexOf("\n") < 0 ? undefined : q.indexOf("\n")).trim();
  if (kind === "countries") return COUNTRIES.map((c) => ({ p: E(c.q), name: c.name, iso2: c.iso2, iso3: c.iso3, fips: c.fips, cont: E("Q46"), contLabel: c.cont,
    pop: c.pop, popAt: "2024-01-01T00:00:00Z", area: c.area, coord: "Point(-3.7 40.4)", rev: `9${c.q.slice(1)}`, enwiki: c.name, voy: c.name, osm: "1311341", gn: "2510769" }));
  if (kind === "continents") return [...COUNTRIES.map((c) => ({ p: E(c.q), contLabel: c.cont })), { p: E("Q17"), contLabel: "East Asia" }];
  if (kind === "within") return /wd:Q2807\b/.test(q) ? WITHIN.map((w) => ({ x: E(w.q), name: w.name, city: E("Q2807"), t: E(w.t), sl: String(w.sl), rev: "11",
    ...(w.visitors ? { visitors: String(w.visitors) } : {}), ...(w.height ? { height: String(w.height) } : {}), ...(w.web ? { web: w.web } : {}), ...(w.h ? { heritageLabel: w.h } : {}),
    ...(w.coord ? { coord: w.coord } : {}) })) : [];
  if (kind === "local") return /wd:Q2807\b/.test(q) ? LOCAL.map((l) => ({ x: E(l.q), name: l.name, city: E("Q2807"), t: E(l.t), sl: String(l.sl), rev: "12", coord: l.coord,
    ...(l.pop ? { pop: String(l.pop) } : {}), ...(l.area ? { area: String(l.area) } : {}), ...(l.len ? { len: String(l.len) } : {}), ...(l.wof ? { wof: l.wof } : {}),
    ...(l.inception ? { inception: l.inception } : {}), ...(l.named ? { named: E(l.named), namedLabel: l.namedLabel! } : {}), ...(l.h ? { heritageLabel: l.h } : {}), enwiki: l.name })) : [];
  if (kind === "michelin") return /wd:Q2807\b/.test(q) ? MICHELIN.map((m) => ({ x: E(m.q), name: m.name, city: E("Q2807"), stars: m.stars, when: m.when, coord: m.coord, rev: "13", sl: "6" })) : [];
  if (kind === "awards") return [
    ...(/wd:Q2807\b/.test(q) ? [{ x: E("Q2807"), award: E("Q90100"), awardLabel: "European Capital of Culture", when: "1992-01-01T00:00:00Z" }] : []),
    ...(/wd:Q90001\b/.test(q) ? [{ x: E("Q90001"), award: E("Q90101"), awardLabel: "Princess of Asturias Award for Communication and Humanities", when: "2019-01-01T00:00:00Z" }] : []),
    ...(/wd:Q90030\b/.test(q) ? [{ x: E("Q90030"), award: E("Q20824563"), awardLabel: "Michelin star", when: "2024-01-01T00:00:00Z" }] : [])];
  if (kind === "regions") return REGIONS.map((r) => ({ p: E(r.q), name: r.name, code: r.code, country: E("Q29"), pop: r.pop, rev: "77" }));
  if (kind === "cities") return /wd:Q29\b/.test(q) ? CITIES.map((c) => ({ p: E(c.q), name: c.name, ...(c.r ? { r: E(c.r) } : {}), pop: c.pop, popAt: "2023-01-01T00:00:00Z",
    coord: "Point(-3.7 40.4)", rev: "55", enwiki: c.name, ...(c.sub ? { sub: c.sub } : {}), ...(c.ao ? { ao: c.ao } : {}) })) : [];
  if (kind === "count:world_heritage_sites") return COUNTRIES.map((c) => ({ p: E(c.q), n: String(c.wh) }));
  if (kind === "count:national_parks") return COUNTRIES.map((c) => ({ p: E(c.q), n: String(c.np) }));
  // themed tours: two ballparks (one at Venue 1), and one stop in every other open-data tour
  if (kind === "tour:mlb-ballparks") return [{ item: E("Q7001"), itemLabel: "Venue One Ballpark", coord: "Point(-2.9 40.02)", iso: "ES", links: "30" },
    { item: E("Q7002"), itemLabel: "Far Ballpark", coord: "Point(-118.24 34.07)", iso: "US", links: "50" }];
  if (kind.startsWith("tour:nps-")) return [{ item: E(`Q9${kind.length}`), itemLabel: `${kind.slice(9)} unit`, coord: "Point(-77.23 39.81)", iso: "US", links: "9", designation: "national military park" }];
  if (kind.startsWith("tour:")) return [{ item: E(`Q8${kind.length}`), itemLabel: `${kind.slice(5)} stop`, coord: "Point(-100 40)", iso: "US", links: "5" }];
  return worldFixtures(kind, q);
}

// ------------------------------------------------------------------------------------ the world's designations (fake)
/** UNESCO, park systems and trails (#ia:world:*): classes found by label (a non-class with the same label loses), two
 * national-park classes, a cultural site at Venue 1 (the owner has been), a mixed serial site in danger, a natural site,
 * a transnational one, a Tentative List site, a Biosphere Reserve, a Geopark, parks in Spain and Japan, and three routes. */
const WORLD_CLASSES: Record<string, { q: string; cls: boolean; sl: number }[]> = {
  "World Heritage Site": [{ q: "Q9259", cls: true, sl: 100 }, { q: "Q9258", cls: false, sl: 300 }], "List of World Heritage in Danger": [{ q: "Q1065371", cls: false, sl: 40 }],
  "tentative World Heritage Site": [{ q: "Q1456286", cls: true, sl: 10 }], "biosphere reserve": [{ q: "Q158454", cls: true, sl: 50 }],
  "UNESCO Global Geopark": [{ q: "Q1531478", cls: true, sl: 30 }], "natural park": [{ q: "Q95002", cls: true, sl: 20 }],
  "long-distance trail": [{ q: "Q95010", cls: true, sl: 20 }], "pilgrimage route": [{ q: "Q95011", cls: true, sl: 20 }], "National Scenic Byway": [{ q: "Q95012", cls: true, sl: 5 }],
};
const H = (x: string, name: string, o: Record<string, string> = {}) => ({ x: E(x), xLabel: name, rev: "21", ...o });
function worldFixtures(kind: string, q: string): Record<string, string>[] {
  if (kind === "world:classes") return Object.entries(WORLD_CLASSES).filter(([l]) => q.includes(`"${l}"@en`))
    .flatMap(([label, xs]) => xs.map((x) => ({ label, c: E(x.q), sl: String(x.sl), isClass: String(x.cls) })));
  if (kind === "world:np_classes") return [{ cls: E("Q95021"), clsLabel: "national park of Japan", iso: "JP" }, { cls: E("Q34918903"), clsLabel: "national park of the United States", iso: "US" }];
  // the archive: a delisted site with its reason, a reserve withdrawn (dissolved), and an ended statement on a site
  // that holds the designation again (an extension); two rows for one end, as several values multiply rows
  if (kind === "world:history") return [
    { x: E("Q91040"), xLabel: "Old River Valley", des: E("Q9259"), to: "2009-06-25T00:00:00Z", from: "2004-01-01T00:00:00Z", cause: E("Q91041"),
      causeLabel: "Valley Bridge", how: "ended", iso: "DE", coord: "POINT(13.8 51.05)" },
    { x: E("Q91040"), xLabel: "Old River Valley", des: E("Q9259"), to: "2009-06-25T00:00:00Z", from: "2004-01-01T00:00:00Z", cause: E("Q91041"),
      causeLabel: "Valley Bridge", how: "ended", iso: "DE", coord: "Point(13.8 51.06)" },
    { x: E("Q91042"), xLabel: "Prairie Biosphere Reserve", des: E("Q158454"), to: "2017-01-01T00:00:00Z", how: "dissolved", now: "1", iso: "US" },
    { x: E("Q91001"), xLabel: "Old Town of Venue One", des: E("Q9259"), to: "2008-01-01T00:00:00Z", how: "ended", now: "1", iso: "ES" }];
  if (kind === "world:heritage") {
    if (/wd:Q9259\b/.test(q)) return [
      H("Q91001", "Old Town of Venue One", { iso: "ES", coord: "Point(-2.9 40.02)", whs: "999", critLabel: "World Heritage selection criterion (ii)", from: "1985-01-01T00:00:00Z", sl: "40" }),
      H("Q91001", "Old Town of Venue One", { iso: "ES", coord: "Point(-2.9 40.02)", whs: "999", critLabel: "World Heritage selection criterion (iv)", from: "1985-01-01T00:00:00Z", sl: "40" }),
      H("Q91002", "Far Temple", { iso: "JO", coord: "Point(35.44 30.33)", whs: "998", critLabel: "(i)", from: "1985-01-01T00:00:00Z", sl: "90" }),
      H("Q91003", "Far Temple, part 2", { iso: "JO", coord: "Point(35.50 30.40)", whs: "998-002", critLabel: "(vii)", sl: "3" }),
      H("Q91004", "Sierra Natural", { iso: "ES", coord: "Point(-6 37)", whs: "997", critLabel: "(ix)", from: "1994-01-01T00:00:00Z", sl: "30", area: "500000000" }),
      H("Q91005", "Border Beechwoods", { iso: "DE", coord: "Point(8 49)", whs: "996", critLabel: "(ix)", from: "2007-01-01T00:00:00Z", sl: "20" }),
      H("Q91005", "Border Beechwoods", { iso: "FR", coord: "Point(8 49)", whs: "996", critLabel: "(ix)", from: "2007-01-01T00:00:00Z", sl: "20" }),
      // no World Heritage id on Wikidata, and v2's capitalised POINT: the danger flag must still leave it false, not null
      H("Q91006", "Unnumbered Hill Town", { iso: "IT", coord: "POINT(12.5 42.5)", critLabel: "(iii)", from: "2000-01-01T00:00:00Z", sl: "7" })];
    if (/wd:Q1065371\b/.test(q)) return [H("Q91002", "Far Temple", { iso: "JO", whs: "998", from: "2016-01-01T00:00:00Z" })];
    if (/wd:Q1456286\b/.test(q)) return [H("Q91010", "Hopeful Hill", { iso: "ES", coord: "Point(-4 41)", from: "2002-01-01T00:00:00Z", sl: "4" })];
    // a reserve known only by its UNESCO page (P2520), and a geopark known only by its network id (P2467), with no point
    if (/wd:Q158454\b/.test(q)) return [H("Q91011", "Valley Biosphere Reserve", { iso: "ES", coord: "Point(-5 42)", from: "1993-01-01T00:00:00Z", sl: "6", area: "900000000" }),
      ...(/wdt:P2520\b/.test(q) ? [H("Q91013", "Gulf Islands Biosphere Reserve", { iso: "MX", coord: "POINT(-112 28)", sl: "8" })] : [])];
    if (/wd:Q1531478\b/.test(q)) return [H("Q91012", "Fossil Coast Geopark", { iso: "PT", coord: "Point(-9 39)", sl: "5" }),
      ...(/wdt:P2467\b/.test(q) ? [H("Q91014", "Old Volcano Geopark", { iso: "JP", sl: "2" })] : [])];
    return [];
  }
  if (kind === "world:parks") return [
    ...(/wd:Q29\b/.test(q) ? [H("Q91020", "Parque Nacional Uno", { cls: E("Q46169"), country: E("Q29"), coord: "Point(-2.86 40.03)", area: "50000000", wdpa: "555", iucnLabel: "category II", sl: "12" }),
      H("Q91024", "Parque Natural Dos", { cls: E("Q95002"), country: E("Q29"), coord: "Point(-3.5 41.5)", sl: "3" })] : []),
    ...(/wd:Q17\b/.test(q) ? [H("Q91022", "Fuji Fixture Park", { cls: E("Q95021"), country: E("Q17"), coord: "Point(138.7 35.4)", sl: "30" }),
      H("Q91022", "Fuji Fixture Park", { cls: E("Q46169"), country: E("Q17"), coord: "Point(138.7 35.4)", sl: "30" })] : [])];
  if (kind === "world:trails") return [
    H("Q91030", "Camino Fixture", { cls: E("Q95011"), iso: "ES", startCoord: "Point(-1.5 43.1)", endCoord: "Point(-8.54 42.88)", len: "800000", osm: "1234", sl: "25" }),
    H("Q91030", "Camino Fixture", { cls: E("Q95011"), iso: "FR", startCoord: "Point(-1.5 43.1)", endCoord: "Point(-8.54 42.88)", len: "800000", osm: "1234", sl: "25" }),
    H("Q91031", "Great Fixture Trail", { cls: E("Q95010"), iso: "ES", coord: "Point(-2.9 40.03)", osm: "5678", sl: "8" }),
    H("Q91032", "Byway Fixture", { cls: E("Q95012"), iso: "PT", coord: "Point(-8 40)", sl: "2" })];
  return [];
}
/** Overpass: a route relation's tags (only the distance is read). */
const worldRelations = (data: string) => (/\b5678\b/.test(data) ? [{ type: "relation", id: 5678, tags: { type: "route", route: "hiking", distance: "312 km" } }] : []);
