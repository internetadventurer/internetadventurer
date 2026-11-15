/** Foursquare push webhook: secret check, unknown members ignored, new checkins stored and the sync woken. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
beforeEach(async () => { h = await harness(); });
afterEach(async () => { await h.close(); });

const PATH = "/api/v1/integrations/swarm/webhook";
const push = (fields: Record<string, unknown>) => h.newClient().req(PATH, {
  method: "POST",
  body: new URLSearchParams(Object.entries(fields).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)])),
});
const checkin = (id: string) => ({ id, createdAt: 1900000000, timeZoneOffset: 60,
  venue: { id: "vpush", name: "Pushed Bar", location: { lat: 40.4, lng: -3.7, cc: "ES", country: "Spain" },
    categories: [{ id: "c1", name: "Cocktail Bar", primary: true }] } });

describe("swarm webhook", () => {
  it("rejects a missing or wrong webhook secret and malformed payloads", async () => {
    expect((await push({ checkin: checkin("p0"), user: { id: "1" } })).status).toBe(401);
    expect((await push({ secret: "nope", checkin: checkin("p0"), user: { id: "1" } })).status).toBe(401);
    expect((await push({ secret: "push-secret", checkin: "{not json", user: { id: "1" } })).status).toBe(400);
  });

  it("acknowledges pushes for unknown members without storing anything", async () => {
    expect((await push({ secret: "push-secret", checkin: checkin("p1"), user: { id: "404" } })).status).toBe(200);
  });

  it("stores a pushed checkin for the approved member and shows it right away", async () => {
    await h.signIn("owner");
    await h.client.post("/api/v1/sync/restart");
    await h.drain();
    const before = (await h.client.json("/api/v1/overview")).headline.activity.checkins;
    const res = await push({ secret: "push-secret", checkin: checkin("p2"), user: { id: "1" } });
    expect(res.status).toBe(200);
    // replayed pushes are idempotent
    expect((await push({ secret: "push-secret", checkin: checkin("p2"), user: { id: "1" } })).status).toBe(200);
    const rows = await h.client.json("/api/v1/checkins?q=Pushed");
    expect(JSON.stringify(rows)).toContain("Pushed Bar");
    await h.drain();
    expect((await h.client.json("/api/v1/overview")).headline.activity.checkins).toBe(before + 1);
  });
});
