/**
 * The external API's second half (features/extapi2.ts): searching check-ins, editing the ones made here, proposals the
 * member accepts or declines, lists, trips, privacy zones, journeys and days per country — each behind its scope.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
let auth: Record<string, string> = {};
let narrow: Record<string, string> = {};
const api = (path: string, init: any = {}) => h.newClient().req(`/api/external/v1${path}`, { ...init, headers: { ...auth, ...(init.headers ?? {}) } });
const json = async (path: string, init: any = {}) => (await api(path, init)).json();

beforeAll(async () => {
  h = await harness();
  await h.signIn("owner");
  await h.client.post("/api/v1/sync/restart");
  await h.drain();
  const app = await (await h.client.post("/api/v1/developer/apps", { name: "Corrections" })).json();
  const all = ["places", "visits", "lists", "checkins", "trips", "stats", "checkin", "lists.write", "trips.write", "proposals", "privacy", "journeys", "circles"];
  auth = { authorization: `Bearer ${(await (await h.client.post(`/api/v1/developer/apps/${app.id}/keys`, { scopes: all, precision: "exact" })).json()).key}` };
  narrow = { authorization: `Bearer ${(await (await h.client.post(`/api/v1/developer/apps/${app.id}/keys`, { scopes: ["checkins"] })).json()).key}` };
});
afterAll(async () => { await h.close(); });

describe("external API, everything the site can do", () => {
  it("searches and filters check-ins", async () => {
    const all = (await json("/checkins?limit=500")).checkins;
    expect(all.length).toBeGreaterThan(10);
    const one = all[3];
    const word = String(one.place.name).split(/\s+/)[0];
    const hit = (await json(`/checkins?q=${encodeURIComponent(word)}&limit=500`)).checkins;
    expect(hit.length).toBeGreaterThan(0);
    expect(hit.every((k: any) => `${k.place.name} ${k.note ?? ""}`.toLowerCase().includes(word.toLowerCase()))).toBe(true);
    const day = new Date(one.at * 1000).toISOString().slice(0, 10);
    const onDay = (await json(`/checkins?from=${day}&to=${day}&limit=500`)).checkins;
    expect(onDay.map((k: any) => k.id)).toContain(one.id);
    expect(onDay.every((k: any) => new Date(k.at * 1000).toISOString().slice(0, 10) === day)).toBe(true);
    if (one.place.lat != null) {
      const near = (await json(`/checkins?near=${one.place.lat},${one.place.lng}&radius_km=0.1&limit=500`)).checkins;
      expect(near.map((k: any) => k.id)).toContain(one.id);
    }
    expect((await json("/checkins?source=internetadventurer&limit=500")).checkins.every((k: any) => String(k.id).startsWith("ia_"))).toBe(true);
  });

  it("gets one check-in, edits one made here, and refuses to edit Foursquare's", async () => {
    const fsq = (await json("/checkins?source=foursquare&limit=1")).checkins[0];
    expect((await json(`/checkins/${fsq.id}`)).checkin).toMatchObject({ id: fsq.id, editable: false });
    expect((await api(`/checkins/${fsq.id}`, { method: "PATCH", json: { note: "nope" } })).status).toBe(409);
    const made = await (await api("/checkins", { method: "POST", json: { venue_id: fsq.place.id, note: "First" } })).json();
    const r = await api(`/checkins/${made.id}`, { method: "PATCH", json: { note: "Lunch with Ana", at: "2026-01-02T12:00:00Z" } });
    expect(r.status).toBe(200);
    expect((await r.json()).checkin).toMatchObject({ id: made.id, note: "Lunch with Ana", at: Date.parse("2026-01-02T12:00:00Z") / 1000, editable: true });
    expect((await api(`/checkins/${made.id}`, { method: "PATCH", json: { at: "2999-01-01" } })).status).toBe(400);
    expect((await h.newClient().req(`/api/external/v1/checkins/${made.id}`, { method: "PATCH", headers: narrow, json: { note: "x" } })).status).toBe(403);
    expect((await api("/checkins/nope")).status).toBe(404);
  });

  it("proposes a place correction, the member accepts it, and the change is applied", async () => {
    const place = (await json("/places?limit=1")).places[0];
    expect((await json(`/places/${place.id}`)).place).toMatchObject({ id: place.id, name: place.name });
    expect((await api(`/places/${place.id}/proposals`, { method: "POST", json: { changes: { bogus: 1 } } })).status).toBe(400);
    // values are checked when proposed, so the member never sees one that can't be applied
    for (const changes of [{ lat: 123 }, { lng: "east" }, { lat: "" }, { url: "javascript:alert(1)" }, { name: "x".repeat(2001) }])
      expect((await api(`/places/${place.id}/proposals`, { method: "POST", json: { changes } })).status).toBe(400);
    const p = await api(`/places/${place.id}/proposals`, { method: "POST", json: { changes: { name: "Better Name" }, note: "It was renamed." } });
    expect(p.status).toBe(201);
    const { proposal } = await p.json();
    expect(proposal).toMatchObject({ kind: "place", state: "pending", changes: { name: "Better Name" } });
    // nothing changed yet; the member sees it with the app's name
    expect((await json(`/places/${place.id}`)).place.name).toBe(place.name);
    const inbox = await h.client.json("/api/v1/proposals");
    expect(inbox.proposals[0]).toMatchObject({ id: proposal.id, app: "Corrections", target_name: place.name, state: "pending" });
    await h.client.post(`/api/v1/proposals/${proposal.id}`, { accept: true });
    expect((await json(`/places/${place.id}`)).place).toMatchObject({ name: "Better Name", corrected: true });
    expect((await json("/proposals?state=accepted")).proposals.map((x: any) => x.id)).toContain(proposal.id);
    expect((await h.client.post(`/api/v1/proposals/${proposal.id}`, { accept: false })).status).toBe(409);
  });

  it("declines a check-in proposal without changing it", async () => {
    const k = (await json("/checkins?limit=1")).checkins[0];
    const { proposal } = await (await api(`/checkins/${k.id}/proposals`, { method: "POST", json: { changes: { note: "Changed" } } })).json();
    await h.client.post(`/api/v1/proposals/${proposal.id}`, { accept: false });
    expect((await json(`/checkins/${k.id}`)).checkin.note).toBe(k.note);
    expect((await json("/proposals?state=declined")).proposals.map((x: any) => x.id)).toContain(proposal.id);
  });

  it("creates, fills, renames and deletes a list", async () => {
    const place = (await json("/places?limit=1")).places[0];
    const made = await api("/lists", { method: "POST", json: { name: "To try" } });
    expect(made.status).toBe(201);
    const { list } = await made.json();
    expect(list.id).toMatch(/^ia_l_/);
    expect((await api(`/lists/${list.id}/places`, { method: "POST", json: { place_id: place.id, note: "Go early" } })).status).toBe(201);
    expect((await json(`/lists/${list.id}`, { method: "PATCH", json: { name: "Tried" } })).list).toMatchObject({ name: "Tried", places: 1 });
    expect((await api(`/lists/${list.id}/places/${place.id}`, { method: "DELETE" })).status).toBe(200);
    expect((await api(`/lists/${list.id}`, { method: "DELETE" })).status).toBe(200);
    expect((await api(`/lists/${list.id}`, { method: "PATCH", json: { name: "x" } })).status).toBe(404);
  });

  it("gets and renames a trip, and reads days per country, privacy zones, journeys and circles", async () => {
    const t = (await json("/trips")).trips[0];
    if (t) {
      expect((await json(`/trips/${t.id}`)).trip).toMatchObject({ id: t.id });
      expect((await json(`/trips/${t.id}`, { method: "PATCH", json: { name: "Renamed trip" } })).trip.name).toBe("Renamed trip");
    }
    const days = await json("/stats/countries");
    expect(Array.isArray(days.years)).toBe(true);
    const z = await api("/privacy-zones", { method: "POST", json: { name: "Home", lat: 10, lng: 10, radius_m: 300 } });
    expect(z.status).toBe(201);
    const { privacy_zone } = await z.json();
    expect((await json("/privacy-zones")).privacy_zones.map((x: any) => x.id)).toContain(privacy_zone.id);
    expect((await api(`/privacy-zones/${privacy_zone.id}`, { method: "DELETE" })).status).toBe(200);
    expect(Array.isArray((await json("/journeys")).journeys)).toBe(true);
    expect(Array.isArray((await json("/circles")).circles)).toBe(true);
  });

  it("lets a native app register an app-scheme redirect, and refuses unsafe ones", async () => {
    const app = await (await h.client.post("/api/v1/developer/apps", { name: "Phone" })).json();
    const put = (uris: string[]) => h.client.req(`/api/v1/developer/apps/${app.id}`, { method: "PUT", json: { redirect_uris: uris } });
    expect((await put(["com.internetadventurer.app:/oauth", "exp://192.168.1.20:8081/--/oauth"])).status).toBe(200);
    for (const bad of ["javascript:alert(1)", "myapp://oauth", "exp://evil.example/--/oauth", "http://evil.example/cb"]) expect((await put([bad])).status).toBe(400);
  });

  it("documents every new operation in the OpenAPI document", async () => {
    const spec = await h.newClient().json("/api/external/v1/openapi.json");
    for (const p of ["/checkins/{id}", "/places/{id}/proposals", "/proposals", "/lists/{id}/places", "/privacy-zones", "/stats/countries"]) expect(spec.paths[p]).toBeTruthy();
    expect(spec.paths["/checkins/{id}"].patch).toBeTruthy();
    expect(spec.webhooks["proposal.decided"]).toBeTruthy();
  });
});
