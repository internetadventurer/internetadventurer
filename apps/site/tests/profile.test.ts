/**
 * Profiles at /u/<username>: each part has its own audience, circles respect their own settings, the owner previews
 * any audience, a profile nobody may see answers like a name nobody has, and a changed username keeps redirecting.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
let eve: ReturnType<typeof h.newClient>, max: ReturnType<typeof h.newClient>, anon: ReturnType<typeof h.newClient>;
const ids: Record<string, string> = {};
const page = (c: any, handle: string, as?: string) => c.req(`/api/v1/public/profiles/${handle}${as ? `?as=${as}` : ""}`);

beforeAll(async () => {
  h = await harness();
  await h.signIn("owner");
  await h.client.post("/api/v1/sync/restart");
  await h.drain();
  ids.owner = (await h.client.json("/api/v1/session")).user.id;
  eve = h.newClient(); await h.signIn("eve", eve);
  max = h.newClient(); await h.signIn("max", max);
  anon = h.newClient();
  ids.eve = (await eve.json("/api/v1/session")).user.id;
  ids.max = (await max.json("/api/v1/session")).user.id;
  for (const id of [ids.eve, ids.max]) await h.client.post(`/api/v1/admin/users/${id}/status`, { status: "approved", notify: false });
  // Eve is in the owner's Friends circle, which sees cities (not places)
  const o = await h.client.json("/api/v1/circles");
  ids.friends = o.circles.find((c: any) => c.kind === "friends").id;
  ids.close = o.circles.find((c: any) => c.kind === "close").id;
  await h.client.post("/api/v1/connections", { member_id: ids.eve, kind: "invite", circle_id: ids.friends });
  const e = await eve.json("/api/v1/circles");
  await eve.post(`/api/v1/connections/${e.incoming[0].id}/accept`, {});
  await h.client.req("/api/v1/profile/handle", { method: "PUT", json: { handle: "ana-maps" } });
});
afterAll(async () => { await h.close(); });

describe("profiles", () => {
  it("shows nothing public by default, and a private profile answers like no profile", async () => {
    expect((await page(anon, "ana-maps")).status).toBe(404);
    expect((await page(anon, "nobody-here")).status).toBe(404);
    // a signed-in member who isn't connected sees the name and photo only
    const m = await (await page(max, "ana-maps")).json();
    expect(m.profile.name).toBeTruthy();
    expect(m.blocks).toEqual({ journeys: [] });
    expect(m.viewer.as).toBe("members");
  });

  it("respects circles: Friends see cities but not places, even though places are shared with every circle", async () => {
    const v = await (await page(eve, "ana-maps")).json();
    expect(v.viewer.as).toBe("circles");
    expect(v.blocks.countries.length).toBeGreaterThan(0);
    expect(v.blocks.cities.length).toBeGreaterThan(0);
    expect(v.blocks.places).toBeUndefined();
    expect(v.blocks.stats).toBeUndefined();          // only the owner, by default
    // the owner's preview as that circle matches what Eve gets
    const preview = await (await page(h.client, "ana-maps", `circle:${ids.friends}`)).json();
    expect(Object.keys(preview.blocks).sort()).toEqual(Object.keys(v.blocks).sort());
    // and as the owner, everything
    const self = await (await page(h.client, "ana-maps")).json();
    expect(self.viewer.self).toBe(true);
    expect(self.blocks.places.length).toBeGreaterThan(0);
  });

  it("lets the owner choose each part's audience: public totals, a bio for one circle, links for members", async () => {
    const r = await h.client.req("/api/v1/profile", { method: "PUT", json: {
      bio: "Maps, coffee and long walks.", links: [{ label: "Site", url: "https://example.com" }],
      blocks: { stats: { audience: "public" }, bio: { audience: "circles", circles: [ids.close] }, links: { audience: "members" } } } });
    expect(r.status).toBe(200);
    const pub = await (await page(anon, "ana-maps")).json();
    expect(pub.blocks.stats.countries).toBeGreaterThan(0);
    expect(pub.profile.name).toBeNull();             // name and photo stay members-only
    expect(pub.profile.bio).toBeNull();
    const e = await (await page(eve, "ana-maps")).json();
    expect(e.profile.bio).toBeNull();                // Eve is in Friends, not Close friends
    expect(e.profile.links).toEqual([{ label: "Site", url: "https://example.com/" }]);
    const asClose = await (await page(h.client, "ana-maps", `circle:${ids.close}`)).json();
    expect(asClose.profile.bio).toBe("Maps, coffee and long walks.");
    // public totals put the member on the community board
    expect((await anon.req("/api/v1/community/explorers/ana-maps")).status).toBe(200);
    expect((await h.client.req("/api/v1/profile", { method: "PUT", json: { links: [{ label: "x", url: "http://insecure.example" }] } })).status).toBe(400);
    expect((await h.client.req("/api/v1/profile", { method: "PUT", json: { blocks: { bio: { audience: "everyone" } } } })).status).toBe(400);
  });

  it("shows the public and all members cities and up, never a place", async () => {
    // places can't be given to everyone: the settings offer circles and "only you", and saving public is refused
    const mine = await h.client.json("/api/v1/profile");
    expect(mine.blocks.find((b: any) => b.key === "places").audiences).toEqual(["circles", "me"]);
    expect((await h.client.req("/api/v1/profile", { method: "PUT", json: { blocks: { places: { audience: "public" } } } })).status).toBe(400);
    // a public latest location is a city; public cities still show
    await h.client.req("/api/v1/profile", { method: "PUT", json: { blocks: { location: { audience: "public" }, cities: { audience: "public" } } } });
    const v = await (await page(anon, "ana-maps")).json();
    expect(v.blocks.places).toBeUndefined();
    expect(v.blocks.cities.length).toBeGreaterThan(0);
    if (v.blocks.location) expect(Object.keys(v.blocks.location).sort()).toEqual(["at", "cc", "city"]);
  });

  it("keeps an old username working after a change, and won't hand it to someone else", async () => {
    // once a day: move the change time back for the test
    const { db } = await import("../server/db/client.js");
    const { sql } = await import("drizzle-orm");
    await db().execute(sql`update "user" set handle_changed_at = 0 where id = ${ids.owner}`);
    expect((await h.client.req("/api/v1/profile/handle", { method: "PUT", json: { handle: "an" } })).status).toBe(400);   // too short
    expect((await h.client.req("/api/v1/profile/handle", { method: "PUT", json: { handle: "admin" } })).status).toBe(409);
    expect((await h.client.req("/api/v1/profile/handle", { method: "PUT", json: { handle: "ana-travels" } })).status).toBe(200);
    expect(await (await page(anon, "ana-maps")).json()).toEqual({ redirect: "ana-travels" });
    expect((await max.req("/api/v1/profile/handle", { method: "PUT", json: { handle: "ana-maps" } })).status).toBe(409);
    expect((await h.client.req("/api/v1/profile/handle", { method: "PUT", json: { handle: "ana-again" } })).status).toBe(409);   // once a day
  });
});
