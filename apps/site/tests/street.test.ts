/** The street lookup: a US address to its census geographies, our own state and city pages, who serves it from the
 * authorities archive, and each live provider (FEMA flood zones here); nothing stored, never cached. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { harness } from "./harness.js";
import { db } from "../server/db/client.js";
import type { Release } from "../server/features/opendata.js";
import { NOTES } from "../server/features/street.js";
import { en } from "../web/src/locales/en.js";

let h: Awaited<ReturnType<typeof harness>>;
beforeEach(async () => { h = await harness(); });
afterEach(async () => { (await import("../server/features/opendata.js")).useRelease(null); await h.close(); });

const cite = [{ url: "https://www.covb.org/", title: "City of Vero Beach" }];
const release = {
  format: "ia-research/1", version: "street-test", licence: "CC0-1.0", about: "", totals: {}, coverage: [], groups: [], criteria: [], places: [], sources: [], profiles: [], runs: [],
  values: {}, relations: [],
  authorities: [
    { jurisdiction: { id: "us", name: "United States", level: "national", cc: "US", parent: null, place: "US" }, authorities: [], responsibilities: [] },
    { jurisdiction: { id: "us-fl", name: "Florida", level: "state", cc: "US", parent: "us", place: "US-FL", wikidata: "Q812" },
      authorities: [{ id: "us-fl-psc", name: "Florida Public Service Commission", kind: "agency", level: "state", jurisdiction: "us-fl", website: "https://www.psc.state.fl.us/", sources: cite, checked: "2026-12-03" }],
      responsibilities: [{ authority: "us-fl-psc", topic: "electricity", audience: ["person"], what: "Regulates electric utilities.", url: "https://www.psc.state.fl.us/", sources: cite, checked: "2026-12-03" }] },
    { jurisdiction: { id: "us-fl-vero-beach", name: "Vero Beach", level: "municipality", cc: "US", parent: "us-fl", wikidata: "Q984606" },
      authorities: [{ id: "us-fl-vero-beach-sw", name: "Vero Beach Solid Waste", kind: "department", level: "municipality", jurisdiction: "us-fl-vero-beach",
        website: "https://www.covb.org/", contact: { phone: "+1 772 555 0100" }, sources: cite, checked: "2026-12-03" }],
      responsibilities: [{ authority: "us-fl-vero-beach-sw", topic: "trash", audience: ["person"], what: "Collects trash and recycling.", url: "https://www.covb.org/", sources: cite, checked: "2026-12-03" }] },
  ],
} as unknown as Release;

async function places() {
  const now = Date.now();
  await db().execute(sql`insert into places (id, kind, name, slug, parent_id, cc, code, updated_at) values
    ('Q30', 'country', 'United States', 'united-states-q30', null, 'us', 'US', ${now}),
    ('Q812', 'region', 'Florida', 'florida-q812', 'Q30', 'US', 'US-FL', ${now}),   -- production stores codes upper case
    ('Q984606', 'city', 'Vero Beach', 'vero-beach-q984606', 'Q812', 'us', null, ${now}) on conflict do nothing`);
  (await import("../server/features/opendata.js")).useRelease(release);
}

describe("street lookup", () => {
  it("answers who serves an address and what it's like, links our pages, and is never cached", async () => {
    await places();
    const r = await h.client.req("/api/v1/public/street", { method: "POST", body: JSON.stringify({ address: "1053 20th Pl, Vero Beach, FL" }), headers: { "content-type": "application/json" } });
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const b = await r.json();
    expect(b.address).toBe("1053 20TH PL, VERO BEACH, FL, 32960");
    expect(b.where).toMatchObject({ state: { code: "FL" }, county: { name: "Indian River County" }, place: { basename: "Vero Beach" }, tract: { geoid: "12061050401" } });
    expect(b.districts.map((d: any) => d.kind)).toEqual(["Congressional district", "State senate district", "State house district", "School district"]);
    expect(b.pages).toEqual({ state: { name: "Florida", slug: "florida-q812" }, city: { name: "Vero Beach", slug: "vero-beach-q984606" } });
    // the city's trash before the state's regulator, from the authorities archive
    expect(b.services.map((s: any) => s.topic)).toEqual(["electricity", "trash"]);
    expect(b.services.find((s: any) => s.topic === "trash")).toMatchObject({ authority: { name: "Vero Beach Solid Waste", contact: { phone: "+1 772 555 0100" } } });
    expect(b.answers.find((a: any) => a.id === "flood")).toMatchObject({ status: "ok", items: [{ name: "Zone X", detail: "Moderate to low risk" }] });
    expect(b.answers.find((a: any) => a.id === "electricity")).toMatchObject({ status: "ok", items: [{ name: "FLORIDA POWER & LIGHT CO", detail: "investor owned · 800-226-3545", url: "https://www.fpl.com" }] });
    expect(b.answers.find((a: any) => a.id === "electricity").note).toBe("Inside the mapped electric territory (2025 snapshot of the federal map).");
    // U4: no match is "no gas utility found", never "no gas"
    expect(b.answers.find((a: any) => a.id === "gas")).toMatchObject({ status: "none",
      note: "No gas utility found here (2025 snapshot of the federal map). Homes without piped gas often use propane or electricity." });
    expect(b.answers.find((a: any) => a.id === "water")).toMatchObject({ status: "ok", noteKey: "waterOne",
      note: "Service areas from EPA's March 2026 map of community water systems.", items: [{ name: "VERO BEACH, CITY OF",
      detail: "System FL3310206 · serves about 37,308 people", basis: "system",
      url: "https://echo.epa.gov/detailed-facility-report?fid=FL3310206&sys=SDWIS" }] });
    expect(b.links.map((l: any) => l.source)).toContain("FCC National Broadband Map");
    // a US place's guide offers the street lookup, whatever the case of its country code
    expect((await h.client.json("/api/v1/public/place/florida-q812/guide")).street_lookup).toBe(true);
    expect(b.answers.find((a: any) => a.id === "police")).toBeUndefined();   // no api.data.gov key, so not asked
  });

  it("U1 overlapping electric territories ask the member to check with each; U5 outside every water system is likely a private well", async () => {
    await places();
    const r = await h.client.req("/api/v1/public/street", { method: "POST", body: JSON.stringify({ address: "9000 Rural Rd, Fellsmere, FL" }), headers: { "content-type": "application/json" } });
    expect(r.headers.get("cache-control")).toBe("no-store");
    const b = await r.json();
    const power = b.answers.find((a: any) => a.id === "electricity");
    expect(power.items.map((i: any) => i.name)).toEqual(["FLORIDA POWER & LIGHT CO", "EXAMPLE RURAL ELECTRIC COOP"]);
    expect(power.items[1]).toMatchObject({ detail: "cooperative", url: null });
    expect(power.note).toBe("These electric territories overlap here (2025 snapshot of the federal map): check with each of them.");
    expect(b.answers.find((a: any) => a.id === "water")).toMatchObject({ status: "none", noteKey: "waterNone",
      note: "No community water system is on EPA's March 2026 map here, so the home likely has a private well. The county health department can confirm." });
    expect(b.answers.find((a: any) => a.id === "flood")).toMatchObject({ status: "none", note: null, noteKey: null });
  });

  it("U5 says when EPA estimated a water area, and when how it was drawn isn't recorded; U11 no electric utility found", async () => {
    await places();
    const b = await h.client.json("/api/v1/public/street", { method: "POST", body: JSON.stringify({ address: "1 Estimated Way, Fellsmere, FL" }), headers: { "content-type": "application/json" } });
    expect(b.answers.find((a: any) => a.id === "water").items.map((i: any) => [i.name, i.basis])).toEqual([["EXAMPLE ESTATES WATER", "epa"], ["EXAMPLE PARK UTILITY", "unknown"]]);
    expect(b.answers.find((a: any) => a.id === "electricity")).toMatchObject({ status: "none", noteKey: "electricNone",
      note: "No electric utility found here (2025 snapshot of the federal map). The city or county can say who serves this address." });
  });

  it("every note the API sends is in the site's English dictionary, word for word", () => {
    for (const [k, text] of Object.entries(NOTES)) expect((en as Record<string, string>)[`street.note.${k}`], k).toBe(text);
  });

  it("names the city police and the county sheriff when the api.data.gov key is set", async () => {
    await places();
    process.env.DATA_GOV_API_KEY = "test-key";
    try {
      const b = await h.client.json("/api/v1/public/street", { method: "POST", body: JSON.stringify({ address: "1053 20th Pl, Vero Beach, FL" }), headers: { "content-type": "application/json" } });
      expect(b.answers.find((a: any) => a.id === "police").items.map((i: any) => i.name)).toEqual(["Vero Beach Police Department", "Indian River County Sheriff's Office"]);
    } finally { delete process.env.DATA_GOV_API_KEY; }
  });

  it("says when it can't find the address, and checks what it's given", async () => {
    const post = (address: any) => h.client.req("/api/v1/public/street", { method: "POST", body: JSON.stringify({ address }), headers: { "content-type": "application/json" } });
    const missing = await post("1 Nowhere Lane, Atlantis");
    expect(missing.status).toBe(404);
    expect((await missing.json()).detail).toMatch(/couldn't find that address/);
    const bad = await post("x");
    expect(bad.status).toBe(400);
    expect((await bad.json()).hint).toMatch(/street, the city and the state/);
  });

  it("reports a provider that doesn't answer and still answers the rest", async () => {
    await places();
    const { override } = await import("../server/config.js");
    override("services.fema_nfhl", "http://127.0.0.1:9/nothing");
    const b = await h.client.json("/api/v1/public/street", { method: "POST", body: JSON.stringify({ address: "1053 20th Pl, Vero Beach, FL" }), headers: { "content-type": "application/json" } });
    expect(b.answers.find((a: any) => a.id === "flood")).toMatchObject({ status: "error" });
    expect(b.pages.city.slug).toBe("vero-beach-q984606");
  });
});
