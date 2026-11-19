/**
 * Checking in, adding and editing places: places near you first (yours, then open data), OpenStreetMap only when asked,
 * paid providers only when Admin allows them (Google keeps only its id), a member's corrections surviving a re-sync,
 * the remembered audience, and each circle's own page with a preview of exactly what it sees.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
let eve: ReturnType<typeof h.newClient>;
const ids: Record<string, string> = {};
const AT = { lat: 40.02, lng: -2.9 };   // fake Venue 1 is here
const qs = (path: string, q: Record<string, unknown>) => `${path}?${new URLSearchParams(Object.entries(q).map(([k, v]) => [k, String(v)]))}`;

beforeAll(async () => {
  h = await harness();
  await h.signIn("owner");
  await h.client.post("/api/v1/sync/restart");
  await h.drain();
  eve = h.newClient();
  await h.signIn("eve", eve);
  ids.eve = (await eve.json("/api/v1/session")).user.id;
  await h.client.post(`/api/v1/admin/users/${ids.eve}/status`, { status: "approved", notify: false });
  // the owner invites Eve into Close friends, she accepts
  const o = await h.client.json("/api/v1/circles");
  ids.close = o.circles.find((c: any) => c.kind === "close").id;
  ids.friends = o.circles.find((c: any) => c.kind === "friends").id;
  await h.client.post("/api/v1/connections", { member_id: ids.eve, kind: "invite", circle_id: ids.close });
  const req = (await eve.json("/api/v1/circles")).incoming[0];
  await eve.post(`/api/v1/connections/${req.id}/accept`, {});
});
afterAll(async () => { delete process.env.GOOGLE_PLACES_API_KEY; await h.close(); });

describe("finding a place", () => {
  it("lists your places nearest first, with your visits, and says when the open data isn't there", async () => {
    const r = await h.client.json(qs("/api/v1/checkin/places", AT));
    expect(r.yours[0]).toMatchObject({ id: "v1", name: "Venue 1" });
    expect(r.yours[0].km).toBeLessThan(0.5);
    expect(r.yours[0].visits).toBeGreaterThanOrEqual(0);
    expect(["not-imported", "unavailable", "ok"]).toContain(r.open_status);
    const byName = await h.client.json(qs("/api/v1/checkin/places", { ...AT, q: "venue 1" }));
    expect(byName.yours.every((v: any) => /venue 1/i.test(v.name))).toBe(true);
    const noWhere = await h.client.json(qs("/api/v1/checkin/places", {}));
    expect(noWhere).toMatchObject({ yours: [], open_status: "no-location" });
  });

  it("searches OpenStreetMap only when asked, with its credit, and fills an address from a pin", async () => {
    const before = h.fake.osmCalls.length;
    const r = await h.client.json(qs("/api/v1/checkin/places/osm", { ...AT, q: "Corner Café" }));
    expect(h.fake.osmCalls.length).toBe(before + 1);
    expect(r.credit).toMatch(/OpenStreetMap/);
    expect(r.places[0]).toMatchObject({ source: "osm", ref: "n4242", name: "Corner Café", address: "1 Main St", city: "Testville", postal_code: "12345", cc: "ES" });
    expect((await h.client.req(qs("/api/v1/checkin/places/osm", { q: "a" }))).status).toBe(400);   // two letters at least
    const pin = await h.client.json(qs("/api/v1/checkin/places/reverse", { lat: 40.1, lng: -2.8 }));
    expect(pin.place).toMatchObject({ address: "9 Pin Lane", city: "Pinville", postal_code: "54321", cc: "ES" });
  });

  it("makes paid searches only when Admin allows them, and says why not", async () => {
    let r = await h.client.json(qs("/api/v1/checkin/places/paid", { ...AT, q: "Venue", provider: "foursquare" }));
    expect(r).toMatchObject({ places: [], blocked: "paid calls are off" });
    await h.client.post("/api/v1/admin/places/settings", { enabled: true, place_search: true });
    r = await h.client.json(qs("/api/v1/checkin/places/paid", { ...AT, q: "Venue", provider: "foursquare" }));
    expect(r.places.length).toBeGreaterThan(0);
    expect(r.places[0]).toMatchObject({ source: "foursquare", ref: expect.stringMatching(/^v\d+$/) });
    const calls = h.fake.searchCalls;
    await h.client.json(qs("/api/v1/checkin/places/paid", { ...AT, q: "venue", provider: "foursquare" }));   // same name and area: stored, no call
    expect(h.fake.searchCalls).toBe(calls);
    await h.client.post("/api/v1/admin/places/settings", { place_search: false });
    r = await h.client.json(qs("/api/v1/checkin/places/paid", { ...AT, q: "Elsewhere", provider: "foursquare" }));
    expect(r.blocked).toBe("place search is off");

    r = await h.client.json(qs("/api/v1/checkin/places/paid", { ...AT, q: "Blue Door", provider: "google" }));
    expect(r.blocked).toBe("no Google Places API key");
    process.env.GOOGLE_PLACES_API_KEY = "G-KEY";
    await h.client.post("/api/v1/admin/places/google", { enabled: true });
    r = await h.client.json(qs("/api/v1/checkin/places/paid", { ...AT, q: "Blue Door", provider: "google" }));
    expect(r.credit).toBe("Google Maps");
    expect(r.places[0]).toMatchObject({ source: "google", ref: "ChIJ-BlueDoor", name: "Blue Door" });
    expect(h.fake.gplacesCalls.at(-1)!.mask).toMatch(/displayName/);
  });
});

describe("adding and editing a place", () => {
  it("adds a place started from OpenStreetMap, keeps its source and links out to fix it there", async () => {
    const made = await h.client.post("/api/v1/my-places", { source: "osm", ref: "n4242", name: "Corner Café", lat: 40.02, lng: -2.98,
      address: "1 Main St", city: "Testville", postal_code: "12345", cc: "ES", category: "Café", url: "corner.example" });
    expect(made.status).toBe(201);
    const { id } = await made.json();
    expect(id).toBe("osm:n4242");
    const p = await h.client.json(`/api/v1/my-places/${encodeURIComponent(id)}`);
    expect(p).toMatchObject({ source: "osm", edited: [], can_reset: false, can_delete: true,
      place: { name: "Corner Café", address: "1 Main St", url: "https://corner.example", cc: "ES" },
      links: { osm: "https://www.openstreetmap.org/node/4242" }, suggest: { to: "OpenStreetMap", url: "https://www.openstreetmap.org/edit?node=4242" } });
    // the same place again is the one you have
    expect(await (await h.client.post("/api/v1/my-places", { source: "osm", ref: "n4242", name: "Again", lat: 40, lng: -3 })).json()).toMatchObject({ id, existing: true });
  });

  it("keeps only Google's place id for a place started from Google", async () => {
    const { id } = await (await h.client.post("/api/v1/my-places", { source: "google", ref: "ChIJ-BlueDoor", name: "Blue Door", lat: AT.lat, lng: AT.lng })).json();
    expect(id).toMatch(/^ia:/);
    const p = await h.client.json(`/api/v1/my-places/${encodeURIComponent(id)}`);
    expect(p.source).toBe("google");
    expect(p.place.address).toBeNull();
    expect(p.links.google).toContain("query_place_id=ChIJ-BlueDoor");
    expect(p.suggest).toMatchObject({ to: "OpenStreetMap", add: true });
  });

  it("says exactly what's wrong with a place", async () => {
    const msg = async (b: any) => (await (await h.client.post("/api/v1/my-places", b)).json()).detail;
    expect(await msg({ name: " ", lat: 1, lng: 1 })).toBe("Give the place a name.");
    expect(await msg({ name: "Spot" })).toBe("Put the place on the map: its latitude and longitude are missing.");
    expect(await msg({ name: "Spot", lat: 1, lng: 1, cc: "USA" })).toBe("The country is a two-letter code, like US or FR.");
    expect(await msg({ name: "Spot", lat: 1, lng: 1, url: "not a site" })).toBe("The website isn't a web address.");
    expect(await msg({ source: "osm", ref: "x1", name: "Spot", lat: 1, lng: 1 })).toBe("That isn't an OpenStreetMap id.");
  });

  it("corrects a place from your Foursquare history, keeps the correction through a re-sync, and can go back", async () => {
    let p = await h.client.json("/api/v1/my-places/v1");
    expect(p.source).toBe("foursquare-sync");
    expect(p.can_delete).toBe(false);
    const form = { ...p.place, name: "My corner café", category: "Coffee", address: "2 Side St" };
    p = await (await h.client.req("/api/v1/my-places/v1", { method: "PATCH", json: form })).json();
    expect(p.place).toMatchObject({ name: "My corner café", category: "Coffee", address: "2 Side St" });
    expect(p.edited).toEqual(expect.arrayContaining(["name", "category", "address"]));
    expect(p.original.name).toBe("Venue 1");
    expect(p.can_reset).toBe(true);
    // a full re-sync sends Foursquare's version again: the correction stays
    await h.client.post("/api/v1/sync/restart");
    await h.drain();
    expect((await h.client.json("/api/v1/my-places/v1")).place.name).toBe("My corner café");
    expect((await h.client.json(qs("/api/v1/checkin/places", { ...AT, q: "my corner" }))).yours.find((v: any) => v.id === "v1")).toMatchObject({ name: "My corner café" });
    p = await (await h.client.req("/api/v1/my-places/v1/edits", { method: "DELETE" })).json();
    expect(p.place.name).toBe("Venue 1");
    expect(p.edited).toEqual([]);
  });

  it("deletes a place you added and never visited, but not one you've checked in at", async () => {
    const { id } = await (await h.client.post("/api/v1/my-places", { name: "Pop-up stall", lat: 40.03, lng: -2.91 })).json();
    expect((await h.client.req(`/api/v1/my-places/${encodeURIComponent(id)}`, { method: "DELETE" })).status).toBe(200);
    expect((await h.client.req(`/api/v1/my-places/${encodeURIComponent(id)}`)).status).toBe(404);
    const kept = await (await h.client.post("/api/v1/my-places", { name: "Kiosk", lat: 40.03, lng: -2.91 })).json();
    await h.client.post("/api/v1/checkin", { venue_id: kept.id });
    const r = await h.client.req(`/api/v1/my-places/${encodeURIComponent(kept.id)}`, { method: "DELETE" });
    expect(r.status).toBe(409);
    expect((await r.json()).detail).toBe("You've checked in there: remove those check-ins first.");
  });
});

describe("checking in", () => {
  it("remembers who check-ins go to when asked, and forgets it", async () => {
    expect(await h.client.json("/api/v1/checkin/audience")).toEqual({ circles: [], public: false, remembered: false });
    const r = await h.client.req("/api/v1/checkin/audience", { method: "PUT", json: { circles: [ids.close] } });
    expect(await r.json()).toEqual({ circles: [ids.close], public: false, remembered: true });
    const bad = await h.client.req("/api/v1/checkin/audience", { method: "PUT", json: { circles: ["nope-nope-no"] } });
    expect(bad.status).toBe(400);
    const c = await (await h.client.post("/api/v1/checkin", { venue_id: "osm:n4242", circles: [ids.close], note: "Flat white" })).json();
    expect(c).toMatchObject({ place: { id: "osm:n4242", name: "Corner Café" }, shared_with: 1 });
    expect((await eve.json("/api/v1/circles/feed")).checkins[0]).toMatchObject({ name: "Corner Café", note: "Flat white" });
    expect(await (await h.client.req("/api/v1/checkin/audience", { method: "PUT", json: { forget: true } })).json()).toMatchObject({ remembered: false, circles: [] });
  });
});

describe("a circle's own page", () => {
  it("shows its members, who you could add, its check-ins and exactly what it sees", async () => {
    const d = await h.client.json(`/api/v1/circles/${ids.close}`);
    expect(d.circle).toMatchObject({ id: ids.close, name: "Close friends", precision: "place" });
    expect(d.members.map((m: any) => m.id)).toEqual([ids.eve]);
    expect(d.addable).toEqual([]);
    expect(d.checkins[0]).toMatchObject({ name: "Corner Café" });
    expect(d.preview.places).toBeGreaterThan(0);
    expect(d.preview.cities).toBeGreaterThan(0);
    // Friends sees cities: the preview has no places at all
    const f = await h.client.json(`/api/v1/circles/${ids.friends}`);
    expect(f.preview).toMatchObject({ places: null, lists: null });
    expect(f.preview.cities).toBeGreaterThan(0);
    expect(f.addable.map((m: any) => m.id)).toEqual([ids.eve]);
    expect((await h.client.req("/api/v1/circles/aaaaaaaaaaaa")).status).toBe(404);
    expect((await eve.req(`/api/v1/circles/${ids.close}`)).status).toBe(404);   // only the owner's
    expect((await h.client.req("/api/v1/circles/feed")).status).toBe(200);     // the id pattern leaves the feed alone
  });

  it("renames and reorders circles", async () => {
    await h.client.req(`/api/v1/circles/${ids.friends}`, { method: "PATCH", json: { name: "Pals" } });
    const now = (await h.client.json("/api/v1/circles")).circles.map((c: any) => c.id);
    const back = [...now].reverse();
    expect((await h.client.req("/api/v1/circles/order", { method: "PUT", json: { ids: back.slice(1) } })).status).toBe(400);
    expect((await h.client.req("/api/v1/circles/order", { method: "PUT", json: { ids: back } })).status).toBe(200);
    const after = (await h.client.json("/api/v1/circles")).circles;
    expect(after.map((c: any) => c.id)).toEqual(back);
    expect(after.find((c: any) => c.id === ids.friends).name).toBe("Pals");
  });
});
