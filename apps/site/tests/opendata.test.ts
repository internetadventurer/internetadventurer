/** Our open data: the release turned into sourced claims (and metro areas created), the rankings engine, best places to
 * move to, the authorities archive and licences pages, the canonical record on place pages, members' researched facts,
 * the contributions page, and the editors' queue and export. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { harness } from "./harness.js";
import type { Release } from "../server/features/opendata.js";

let h: Awaited<ReturnType<typeof harness>>;
beforeEach(async () => { h = await harness(); });
afterEach(async () => { const od = await import("../server/features/opendata.js"); od.useRelease(null); (await import("../server/features/rankings.js")).clearCache(); await h.close(); });

const src = (url: string, status: "read" | "found" = "read") => ({ url, publisher: "Example", status, checked: "2026-11-01" });
const val = (value: any, extra: any = {}) => ({ value, unit: null, as_of: "2025", note: null, run: "r1", by: "@me", next_check: "2027-11-01", superseded: 0, source: src("https://www.ine.es/x"), ...extra });
function release(values: Release["values"] = {}): Release {
  return {
    format: "ia-research/1", version: `test-${Object.keys(values).length}-${JSON.stringify(values).length}`, licence: "CC0-1.0", about: "", totals: { values: 3, read: 2, found: 1, missing: 4, authorities: 2 },
    coverage: [{ criterion: "rent", level: "region", places: 3, read: 2, found: 0, missing: 1 }],
    groups: [{ id: "cost", label: "Cost", description: "Prices." }, { id: "health", label: "Health", description: "Care." }, { id: "residency", label: "Moving there", description: "Visas." }],
    criteria: [
      { id: "rent", label: "Median rent", description: "Rent.", group: "cost", lens: "person", countries: ["es"], levels: ["region"], unit: "EUR", better: "lower", read: "number", freshness: "statistic" },
      { id: "life_expectancy", label: "Life expectancy", description: "Years.", group: "health", lens: "person", countries: ["*"], levels: ["country", "region"], unit: "years", better: "higher", read: "number", freshness: "statistic", inherit: true, from: { claims: "life_expectancy", levels: ["country"] } },
      { id: "digital_nomad_visa", label: "Visa for remote workers", description: "A scheme.", group: "residency", lens: "person", countries: ["*"], levels: ["country"], unit: "text", better: "higher", read: "presence", freshness: "rule" },
    ],
    places: [
      { id: "ES", level: "country", country: "es", parent: null, name: "Spain" }, { id: "IT", level: "country", country: "it", parent: null, name: "Italy" },
      { id: "ES-CT", level: "region", country: "es", parent: "ES", name: "Catalonia" }, { id: "ES-MD", level: "region", country: "es", parent: "ES", name: "Community of Madrid" },
      { id: "msa-99999", level: "metro", country: "es", parent: "ES", name: "Test Metro", codes: { cbsa: "99999" } },
    ],
    sources: [{ id: "numbeo", name: "Numbeo", url: "https://www.numbeo.com", hosts: ["numbeo.com"], kind: "aggregator", licence: "no", mode: "link" }],
    profiles: [{ id: "start-fresh", label: "A fresh start", description: "Balance.", lens: "person", levels: ["country", "region"], weights: { cost: 3, health: 4, residency: 2 } }],
    runs: [{ id: "r1", title: "Test run", by: "@me", method: "manual", prompt: null, date: "2026-11-01", file: "runs/2026/r1.json", values: 3 }],
    values,
    relations: [{ id: "visa", source: { url: "https://github.com/imorte/passport-index-data", publisher: "Passport Index data", licence: "MIT", as_of: "2026-02-17" },
      values: { US: { ES: { requirement: "visa free", days: 90 }, IT: { requirement: "visa free", days: 90 } } } }],
    authorities: [
      { jurisdiction: { id: "es", name: "Spain", level: "national", cc: "ES", parent: null, place: "ES", summary: "17 communities." },
        levels: [{ level: "state", name: "Comunidades autónomas", count: 17 }], legal_framework: [{ title: "RD 875/2014", kind: "regulation", url: "https://boe.es/x", topics: ["boater_license"] }],
        authorities: [{ id: "es-dgt", name: "DGT", kind: "agency", level: "national", jurisdiction: "es", sources: [{ url: "https://dgt.es" }], checked: "2026-11-21" }],
        responsibilities: [{ authority: "es-dgt", topic: "driver_license", audience: ["person"], what: "Issues driving licences.", sources: [{ url: "https://dgt.es", title: "DGT" }], checked: "2026-11-21" }] },
      { jurisdiction: { id: "intl", name: "International", level: "international", cc: null },
        authorities: [{ id: "es-rfeda", name: "RFEDA", kind: "association", level: "national", jurisdiction: "es", sources: [{ url: "https://rfeda.es" }], checked: "2026-11-21" }],
        responsibilities: [{ authority: "es-rfeda", topic: "paragliding", audience: ["person"], what: "Paragliding licences (federation).", sources: [{ url: "https://rfeda.es" }], checked: "2026-11-21" }] },
    ],
  };
}

async function setup(values: Release["values"]) {
  const ref = await import("../server/features/reference.js");
  const od = await import("../server/features/opendata.js");
  od.useRelease(release(values));
  await ref.tick(120_000);   // loads the fixture reference, then syncs the release into claims
  return od;
}

describe("open data", () => {
  it("turns the release into sourced claims, creates metro areas, and supersedes what a new release drops", async () => {
    const od = await setup({ "ES-CT": { rent: val(1200) }, "ES-MD": { rent: val(1500, { source: src("https://www.ine.es/m", "found") }) }, ES: { digital_nomad_visa: val("Remote work visa") } });
    const { db, queryRows } = await import("../server/db/client.js");
    const { sql } = await import("drizzle-orm");
    const rows = await queryRows<any>(db(), sql`select place_id, property, value, qualifiers from claims where source_id = 'research' and superseded_at is null order by property, place_id`);
    expect(rows.map((r) => r.property)).toEqual(["digital_nomad_visa", "rent", "rent"]);
    expect(rows.find((r) => r.property === "rent" && r.value === 1500).qualifiers).toMatchObject({ status: "found", url: "https://www.ine.es/m", run: "r1", next_check: "2027-11-01" });
    expect((await queryRows<any>(db(), sql`select kind, cc from places where id = 'msa-99999'`))[0]).toMatchObject({ kind: "metro", cc: "ES" });
    expect(await od.sync()).toMatchObject({ skipped: "up to date" });
    od.useRelease(release({ "ES-CT": { rent: val(1250) } }));
    const r = await od.sync();
    expect(r).toMatchObject({ removed: 2 });
    const now = await queryRows<any>(db(), sql`select place_id, value from claims where source_id = 'research' and superseded_at is null`);
    expect(now).toHaveLength(1);
    expect(now[0].value).toBe(1250);
  });

  it("ranks under a profile and the visitor's weights, skipping what's missing, and explains each score", async () => {
    await setup({ "ES-CT": { rent: val(1200) }, "ES-MD": { rent: val(1500) } });
    const rk = await h.client.json("/api/v1/public/rankings?profile=start-fresh&level=region&cc=ES");
    const ct = rk.places.find((p: any) => p.name === "Catalonia"), md = rk.places.find((p: any) => p.name === "Community of Madrid");
    expect(ct.rank).toBe(1);   // cheaper rent; life expectancy is Spain's for both, so it tells them apart in nothing
    expect(md.score).toBe(0);
    expect(ct.parts.map((x: any) => x.criterion)).toEqual(["rent"]);
    expect(ct.values.rent).toMatchObject({ value: 1200, url: "https://www.ine.es/x", status: "read" });
    const flipped = await h.client.json("/api/v1/public/rankings?profile=start-fresh&level=region&cc=ES&w.cost=0");
    expect(flipped.places.every((p: any) => p.rank == null)).toBe(true);   // no weight left on anything with data
    const { score, readNumber } = await import("../server/features/rankings.js");
    expect(readNumber("presence", "None at present")).toBe(0);
    expect(readNumber("presence", "Remote work visa")).toBe(1);
    expect(readNumber("count", ["a", "b"])).toBe(2);
    expect(readNumber("number", "about 3")).toBeNull();
    const s = score([{ id: "a", values: { x: 1, y: null } }, { id: "b", values: { x: 3, y: 5 } }, { id: "c", values: { x: null, y: null } }],
      [{ id: "x", group: "g", better: "lower" }, { id: "y", group: "h", better: "higher" }], { g: 1, h: 1 });
    expect(s.map((p) => [p.id, p.rank, p.score])).toEqual([["a", 1, 100], ["b", 2, 50], ["c", null, null]]);
  });

  it("suggests where to move from a passport and a home, with every part explained", async () => {
    await setup({ ES: { digital_nomad_visa: val("Remote work visa") } });
    const m = await h.client.json("/api/v1/public/moving?passport=US&home=IT&w.fresh=0&w.cost=0&w.language=0&w.distance=0&w.time=0");
    const es = m.places.find((p: any) => p.cc === "ES");
    expect(es.parts.visa).toMatchObject({ score: 1 });
    expect(es.parts.visa.detail).toContain("Visa free for 90 days");
    expect(es.parts.visa.detail).toContain("Remote-work visa: Remote work visa");
    expect(m.places.some((p: any) => p.cc === "IT")).toBe(false);   // home is never a suggestion
    expect((await h.client.req("/api/v1/public/moving?home=IT")).status).toBe(400);
    const { languages } = await import("../server/features/moving.js");
    expect(languages("Spanish (official) 74%, Catalan 17%, Galician 7%, other 2%")).toEqual(["spanish", "catalan", "galician"]);
  });

  it("shows who does what on place pages, compares licences everywhere, and puts every fact in the atlas with context", async () => {
    await setup({ ES: { digital_nomad_visa: val("Remote work visa") } });
    const es = await h.client.json("/api/v1/public/place/spain-q29");
    expect(es.authorities.licences.map((l: any) => l.topic)).toEqual(["driver_license", "paragliding"]);
    expect(es.authorities.structure[0]).toMatchObject({ name: "Spain", tiers: [{ count: 17 }] });
    expect(es.research.groups[0].items[0]).toMatchObject({ id: "digital_nomad_visa", value: "Remote work visa", status: "read" });
    const people = es.canonical.themes.find((t: any) => t.id === "people");
    const pop = people.items.find((x: any) => x.prop === "population");
    expect(pop).toMatchObject({ value: 48600000, source_id: "worldbank" });
    expect(pop.context).toMatchObject({ scope: "countries" });
    expect(es.canonical.themes.find((t: any) => t.id === "moving").items.some((x: any) => x.prop === "digital_nomad_visa")).toBe(true);
    // the guide: the same authorities in the order a newcomer needs them, with the key facts and what's still missing
    const guide = await h.client.json("/api/v1/public/place/spain-q29/guide");
    expect(guide.level).toBe("country");
    expect(guide.sections.find((s: any) => s.id === "arrive").items[0]).toMatchObject({ topic: "driver_license", authority: { name: "DGT" } });
    expect(guide.facts.find((f: any) => f.prop === "population")).toMatchObject({ value: 48600000 });
    expect(guide.gaps.map((g: any) => g.topic)).toContain("income_tax");
    expect(guide.summary.topics).toBeGreaterThan(0);
    expect((await h.client.req("/api/v1/public/place/nowhere-q0/guide")).status).toBe(404);
    const lic = await h.client.json("/api/v1/public/licences/driver_license");
    expect(lic.items[0]).toMatchObject({ authority_name: "DGT", jurisdiction_name: "Spain" });
    expect(lic.laws).toEqual([]);
    expect((await h.client.json("/api/v1/public/licences/boater_license")).laws[0].title).toBe("RD 875/2014");
    expect((await h.client.req("/api/v1/public/licences/nothing_here")).status).toBe(404);
    const rec = await h.client.json("/api/v1/public/place/spain-q29/canonical");
    expect(rec.totals.facts).toBeGreaterThan(5);
  });

  it("takes members' researched facts only with a source, and exports accepted ones as a run file", async () => {
    await setup({});
    await h.signIn("owner");
    const bad = await h.client.post("/api/v1/places/Q29/suggest", { property: "digital_nomad_visa", value: "A visa" });
    expect(bad.status).toBe(400);
    const ok = await h.client.post("/api/v1/places/Q29/suggest", { property: "digital_nomad_visa", value: "A visa", source_url: "https://exteriores.gob.es/tel" });
    expect(ok.status).toBe(201);
    const pending = await h.client.json("/api/v1/admin/opendata");
    expect(pending.pending).toBe(1);
    const { db } = await import("../server/db/client.js");
    const { sql } = await import("drizzle-orm");
    await db().execute(sql`update claims set status = 'live' where source_id = 'community' and property = 'digital_nomad_visa'`);
    const run = await h.client.json("/api/v1/admin/opendata/export");
    expect(run.format).toBe("ia-research/1");
    expect(run.values.ES.digital_nomad_visa).toMatchObject({ value: "A visa", source: { url: "https://exteriores.gob.es/tel", status: "found" } });
    const q = await h.client.json("/api/v1/admin/opendata/queue?level=region&criterion=rent");
    expect(q.items.map((i: any) => i.place).sort()).toEqual(["ES-CT", "ES-MD"]);
  });

  it("keeps editors' tools to editors, and the contributions page shows the work and who helped", async () => {
    await setup({ "ES-CT": { rent: val(1200) } });
    for (const path of ["/api/v1/admin/opendata", "/api/v1/admin/opendata/queue", "/api/v1/admin/opendata/export"]) expect([401, 403]).toContain((await h.client.req(path)).status);
    expect([401, 403]).toContain((await h.client.req("/api/v1/admin/opendata/discover/Q29", { method: "POST" })).status);
    const c = await h.client.json("/api/v1/public/contribute");
    expect(c.repositories.map((r: any) => r.id)).toEqual(["app", "data"]);   // ops/ lives in the app repository now
    expect(c.work).toMatchObject({ countries: 2, countries_without_authorities: 1, sample_without_authorities: ["Italy"] });
    expect(c.impact.research).toEqual([{ by: "@me", runs: 1, values: 3 }]);
    const open = await h.client.json("/api/v1/public/opendata");
    expect(open.criteria.map((x: any) => x.id)).toContain("rent");
    expect(open.licences.licences.find((l: any) => l.topic === "driver_license").jurisdictions).toBe(1);
  });
});
