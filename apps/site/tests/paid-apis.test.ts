/**
 * Admin › Data › Paid APIs: paid Google Places calls have their own switch (off by default) and monthly cap beside
 * Foursquare's, and the free Google ID lookups run in every cost mode.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
let gmaps: typeof import("../server/features/gmaps.js");
let costs: typeof import("../server/features/costs.js");
beforeAll(async () => {
  h = await harness();
  gmaps = await import("../server/features/gmaps.js");
  costs = await import("../server/features/costs.js");
  await h.signIn("owner");
});
afterAll(async () => { delete process.env.GOOGLE_PLACES_API_KEY; await h.close(); });

const view = () => h.client.json("/api/v1/admin/places");
const setGoogle = (json: Record<string, unknown>) => h.client.req("/api/v1/admin/places/google", { method: "POST", json });
const setMode = (mode: string) => h.client.json("/api/v1/admin/costs", { method: "POST", json: { mode } });

describe("paid APIs", () => {
  it("starts with both providers' paid calls off", async () => {
    const v = await view();
    expect(v.settings.enabled).toBe(false);                       // Foursquare
    expect(v.google).toMatchObject({ settings: { enabled: false, cap_usd: 10 }, key: false, blocked: "no Google Places API key",
      spend: { usd: 0 }, free: { today: 0, stored: 0 } });
    process.env.GOOGLE_PLACES_API_KEY = "G-KEY";
    expect((await view()).google.blocked).toBe("paid calls are off");
    expect(await gmaps.reservePaid(0.02)).toBe(false);
  });

  it("allows paid Google calls only when switched on, within the monthly cap", async () => {
    let r = await setGoogle({ enabled: true, cap_usd: 0.05 });
    expect(r.status).toBe(200);
    expect((await r.json()).google).toMatchObject({ settings: { enabled: true, cap_usd: 0.05 }, blocked: null });
    expect(await gmaps.reservePaid(0.03)).toBe(true);
    expect(await gmaps.reservePaid(0.03)).toBe(false);            // would pass the cap
    expect(await gmaps.reservePaid(0.02)).toBe(true);              // exactly reaches it
    expect((await view()).google.spend.usd).toBe(0.05);
    r = await setGoogle({ cap_usd: -1 });
    expect(r.status).toBe(400);
    expect((await view()).google.settings.cap_usd).toBe(0.05);     // unchanged
  });

  it("pauses paid calls in low-cost mode but keeps the free ID lookups running", async () => {
    await setMode("minimal");
    costs.forgetMode(); await costs.mode();
    expect((await view()).google.blocked).toBe("cost mode is low-cost or minimal");
    expect(await gmaps.reservePaid(0.01)).toBe(false);
    const before = h.fake.gplacesCalls.length;
    const id = await gmaps.placeId({ id: "venue-paid-apis", name: "Ferry Building", lat: 37.7955, lng: -122.3937, city: "San Francisco" });
    expect(id).toMatch(/^ChIJ-/);
    expect(h.fake.gplacesCalls.length).toBe(before + 1);
    expect(h.fake.gplacesCalls.at(-1)!.mask).toBe("places.id");    // the no-charge SKU
    expect((await view()).google.free).toMatchObject({ today: 1, stored: 1 });
    await setMode("normal");
    costs.forgetMode();
  });

  it("is the administrator's alone", async () => {
    expect((await h.newClient().req("/api/v1/admin/places/google", { method: "POST", json: { enabled: true } })).status).toBe(401);
  });
});
