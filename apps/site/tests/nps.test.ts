/**
 * @purpose The National Park Service loader: units match our parks by name and distance (never a guess), fees, passes,
 *   hours and alerts become claims with nps.gov as the record, the key never appears in a URL, and "no alerts" is kept.
 * @why A park page tells people what to pay and what's closed; a wrong match or a stale alert would mislead them.
 */
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { vi.restoreAllMocks(); await h.close(); });

describe("matching", () => {
  it("matches by name within 60 km, and not otherwise", async () => {
    const { match, norm } = await import("../server/features/nps.js");
    expect(norm("Wrangell - St Elias National Park & Preserve")).toBe(norm("Wrangell–St. Elias"));
    const ours = [{ place_id: "Q1", name: "Yosemite National Park", lat: 37.84, lng: -119.5 }, { place_id: "Q2", name: "Acadia National Park", lat: 44.35, lng: -68.21 }];
    expect(match({ fullName: "Yosemite National Park", name: "Yosemite", lat: 37.85, lng: -119.56 }, ours)?.place_id).toBe("Q1");
    expect(match({ fullName: "Yosemite National Park", name: "Yosemite", lat: 44, lng: -68 }, ours)).toBeNull();   // same name, wrong place
    expect(match({ fullName: "Zion National Park", name: "Zion", lat: 37.3, lng: -113 }, ours)).toBeNull();
  });
});

describe("loading", () => {
  it("stores fees, passes, hours and alerts as NPS claims, with the key only in a header", async () => {
    const { db } = await import("../server/db/client.js");
    await db().execute(sql`insert into places(id, kind, name, slug, cc, lat, lng, updated_at) values ('Q180402', 'place', 'Yosemite National Park', 'yosemite-national-park-q180402', 'US', 37.84, -119.5, 0) on conflict do nothing`);
    await db().execute(sql`insert into designations(kind, place_id, category, name, slug, cc, lat, lng, r, updated_at)
      values ('park', 'Q180402', 'us-national-park', 'Yosemite National Park', 'yosemite-national-park-q180402', 'US', 37.84, -119.5, 30, 0) on conflict do nothing`);
    process.env.NPS_API_KEY = "test-key";
    const seen: { url: string; key: string | null }[] = [];
    let alerts: any[] = [{ parkCode: "yose", title: "Tioga Road closed for the season", category: "Park Closure", url: "https://www.nps.gov/yose/planyourvisit/conditions.htm", description: "Closed.", lastIndexedDate: "2026-11-30 10:00:00.0" }];
    const real = globalThis.fetch;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input: any, init?: any) => {
      const url = String(input);
      if (!url.startsWith("https://developer.nps.gov/")) return real(input, init);
      seen.push({ url, key: new Headers(init?.headers).get("x-api-key") });
      const body = url.includes("/parks?") ? { data: [
        { parkCode: "yose", fullName: "Yosemite National Park", name: "Yosemite", designation: "National Park", url: "https://www.nps.gov/yose/index.htm", states: "CA",
          latitude: "37.84883288", longitude: "-119.5571873", entranceFees: [{ cost: "35.00", title: "Yosemite National Park - Private Vehicle", description: "Valid for 7 days." }],
          entrancePasses: [{ cost: "70.00", title: "Yosemite Annual Pass", description: "Valid for a year." }], operatingHours: [{ name: "Yosemite National Park", description: "Open 24 hours a day, every day." }] },
        { parkCode: "zzzz", fullName: "Nowhere National Park", name: "Nowhere", designation: "National Park", url: "https://www.nps.gov/zzzz/index.htm", states: "NV", latitude: "39", longitude: "-117" },
      ] } : { data: alerts };
      return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
    });
    const nps = await import("../server/features/nps.js");
    expect(await nps.loadUnits()).toMatchObject({ units: 2, matched: 1, unmatched: ["Nowhere National Park"] });
    expect(await nps.loadAlerts()).toMatchObject({ units: 1, with_alerts: 1 });
    expect(seen.every((s) => s.key === "test-key" && !s.url.includes("test-key"))).toBe(true);

    const pg = await h.client.json("/api/v1/public/place/yosemite-national-park-q180402");
    expect(pg.ids.nps).toBe("yose");
    expect(pg.facts.entrance_fees.value).toEqual([{ title: "Yosemite National Park - Private Vehicle", cost: 35, description: "Valid for 7 days." }]);
    expect(pg.facts.entrance_passes.value[0]).toMatchObject({ cost: 70 });
    expect(pg.facts.nps_alerts.value.items[0]).toMatchObject({ category: "Park Closure", date: "2026-11-30" });
    expect(pg.facts.entrance_fees.claims[0]).toMatchObject({ source: "nps", url: "https://www.nps.gov/yose/index.htm", license: "public-domain" });

    // the alert is lifted: the empty list supersedes it, and the old one stays in the history
    alerts = [];
    await nps.loadAlerts();
    const after = await h.client.json("/api/v1/public/place/yosemite-national-park-q180402");
    expect(after.facts.nps_alerts.value.items).toEqual([]);
    expect(after.facts.nps_alerts.history.length).toBe(1);
  });
});
