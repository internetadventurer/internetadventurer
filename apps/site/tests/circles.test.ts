/** Circles: default circles, invitations and requests that need a yes, Foursquare suggestions that never become a
 * dependency, invite links shared by the member, what each circle sees at its precision, and disconnecting. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
let eve: ReturnType<typeof h.newClient>, max: ReturnType<typeof h.newClient>;
const ids: Record<string, string> = {};

beforeAll(async () => {
  h = await harness();
  h.fake.friends.push({ id: "2", firstName: "Eve", lastName: "Adams" } as any);   // Eve is a Foursquare friend of the owner
  await h.signIn("owner");
  ids.owner = (await h.client.json("/api/v1/session")).user.id;
  await h.client.post("/api/v1/sync/restart");
  await h.drain();
  eve = h.newClient(); max = h.newClient();
  for (const [who, c] of [["eve", eve], ["max", max]] as const) {
    await h.signIn(who, c);
    ids[who] = (await c.json("/api/v1/session")).user.id;
    await h.client.post(`/api/v1/admin/users/${ids[who]}/status`, { status: "approved", notify: false });
  }
});
afterAll(async () => { await h.close(); });

const circleOf = (o: any, kind: string) => o.circles.find((c: any) => c.kind === kind);

describe("circles", () => {
  it("starts everyone with Friends, Close friends and Family, and suggests Foursquare friends without depending on them", async () => {
    const o = await h.client.json("/api/v1/circles");
    expect(o.circles.map((c: any) => [c.name, c.precision])).toEqual([["Friends", "city"], ["Close friends", "place"], ["Family", "place"]]);
    expect(o.suggestions.foursquare.members.map((m: any) => m.id)).toEqual([ids.eve]);
    expect(o.suggestions.foursquare.others.map((m: any) => m.name)).toContain("Ana Bravo");
    expect(o.suggestions.foursquare.others.map((m: any) => m.name)).not.toContain("Eve Adams");   // members are asked, not linked
  });

  it("connects only when the other person says yes, and each side places the other in its own circle", async () => {
    const close = circleOf(await h.client.json("/api/v1/circles"), "close");
    expect((await h.client.post("/api/v1/connections", { member_id: ids.eve, kind: "invite", circle_id: close.id, via: "foursquare" })).status).toBe(201);
    // nothing is shared before Eve accepts
    expect((await eve.get(`/api/v1/people/${ids.owner}`)).status).toBe(404);
    expect((await h.client.json("/api/v1/circles")).outgoing[0].to.id).toBe(ids.eve);
    const mine = await eve.json("/api/v1/circles");
    expect(mine.incoming).toHaveLength(1);
    expect(mine.incoming[0]).toMatchObject({ kind: "invite", via: "foursquare", from: { id: ids.owner } });
    // someone else can't answer it
    expect((await max.post(`/api/v1/connections/${mine.incoming[0].id}/accept`)).status).toBe(404);
    expect((await eve.post(`/api/v1/connections/${mine.incoming[0].id}/accept`, { circle_id: circleOf(mine, "friends").id })).status).toBe(200);
    const after = await h.client.json("/api/v1/circles");
    expect(after.people.map((p: any) => p.id)).toEqual([ids.eve]);
    expect(circleOf(after, "close").members.map((m: any) => m.id)).toEqual([ids.eve]);
    expect(after.suggestions.foursquare.members).toEqual([]);   // already connected
    expect(circleOf(await eve.json("/api/v1/circles"), "friends").members.map((m: any) => m.id)).toEqual([ids.owner]);
  });

  it("shows each connection only what its circles allow, at the widest precision among them", async () => {
    let v = await eve.json(`/api/v1/people/${ids.owner}`);
    expect(v.grant).toMatchObject({ precision: "place", lists: false, trips: false });
    expect(v.countries.length).toBeGreaterThan(0);
    expect(v.cities.length).toBeGreaterThan(0);
    expect(v.places.length).toBeGreaterThan(0);
    expect(v.lists).toBeUndefined();
    // move Eve from Close friends (place) to Friends (city), which also sees lists and trips
    const o = await h.client.json("/api/v1/circles");
    const friends = circleOf(o, "friends"), close = circleOf(o, "close");
    await h.client.req(`/api/v1/circles/${friends.id}`, { method: "PATCH", json: { sees_lists: true, sees_trips: true } });
    expect((await h.client.req(`/api/v1/circles/${friends.id}/members/${ids.eve}`, { method: "PUT" })).status).toBe(200);
    await h.client.req(`/api/v1/circles/${close.id}/members/${ids.eve}`, { method: "DELETE" });
    v = await eve.json(`/api/v1/people/${ids.owner}`);
    expect(v.grant).toMatchObject({ precision: "city", lists: true, trips: true });
    expect(v.places).toBeUndefined();
    expect(v.cities.length).toBeGreaterThan(0);
    expect(v.lists.length).toBeGreaterThan(0);
    expect(Array.isArray(v.trips)).toBe(true);
    // a precision of none hides even countries
    await h.client.req(`/api/v1/circles/${friends.id}`, { method: "PATCH", json: { precision: "none", sees_lists: false, sees_trips: false } });
    v = await eve.json(`/api/v1/people/${ids.owner}`);
    expect(v.grant.precision).toBe("none");
    expect(v.countries).toBeUndefined();
    // only people you're connected with can be placed; bad values are refused
    expect((await h.client.req(`/api/v1/circles/${friends.id}/members/${ids.max}`, { method: "PUT" })).status).toBe(403);
    expect((await h.client.req(`/api/v1/circles/${friends.id}`, { method: "PATCH", json: { precision: "street" } })).status).toBe(400);
    expect((await max.get(`/api/v1/people/${ids.owner}`)).status).toBe(404);
    expect((await eve.req(`/api/v1/circles/${friends.id}`, { method: "PATCH", json: { name: "Mine" } })).status).toBe(404);
  });

  it("keeps every connection when the Foursquare friend graph is switched off and purged", async () => {
    expect((await h.client.post("/api/v1/admin/switches/features.fsq_friend_graph", { on: false, reason: "test" })).status).toBe(200);
    expect((await h.client.post("/api/v1/admin/switches/features.fsq_friend_graph/purge", { confirm: "PURGE", reason: "test" })).status).toBe(200);
    const o = await h.client.json("/api/v1/circles");
    expect(o.suggestions.foursquare).toBeNull();
    expect(o.people.map((p: any) => p.id)).toEqual([ids.eve]);
    expect((await eve.get(`/api/v1/people/${ids.owner}`)).status).toBe(200);
  });

  it("invite links: shared by the member, previewed by anyone, accepted once, then used up", async () => {
    const family = circleOf(await h.client.json("/api/v1/circles"), "family");
    const link = await h.client.json("/api/v1/circles/links", { method: "POST", json: { circle_id: family.id, days: 7, uses: 1 } });
    expect(link.path).toMatch(/^\/invite\/iai_/);
    const token = link.path.split("/").pop();
    const anon = h.newClient();
    expect(await anon.json(`/api/v1/public/invite/${token}`)).toMatchObject({ valid: true, from: { id: ids.owner } });
    expect((await anon.post(`/api/v1/invite/${token}`)).status).toBe(401);
    expect((await h.client.post(`/api/v1/invite/${token}`)).status).toBe(400);   // your own link
    expect(await max.json(`/api/v1/invite/${token}`, { method: "POST", json: {} })).toMatchObject({ connected: true, with: { id: ids.owner } });
    expect(circleOf(await h.client.json("/api/v1/circles"), "family").members.map((m: any) => m.id)).toEqual([ids.max]);
    expect((await eve.post(`/api/v1/invite/${token}`)).status).toBe(404);
    expect(await anon.json(`/api/v1/public/invite/${token}`)).toEqual({ valid: false });
  });

  it("a request to see someone's history waits for their yes; a crossing request connects", async () => {
    expect((await max.post("/api/v1/connections", { member_id: ids.eve, kind: "request" })).status).toBe(201);
    // Eve asks Max too: that accepts his request
    expect(await eve.json("/api/v1/connections", { method: "POST", json: { member_id: ids.max, kind: "invite" } })).toMatchObject({ connected: true });
    expect((await max.json("/api/v1/circles")).people.map((p: any) => p.id).sort()).toEqual([ids.eve, ids.owner].sort());
    expect((await eve.json("/api/v1/circles")).incoming).toEqual([]);
  });

  it("disconnecting removes the connection and every placement both ways", async () => {
    expect((await h.client.req(`/api/v1/connected/${ids.eve}`, { method: "DELETE" })).status).toBe(200);
    expect((await eve.get(`/api/v1/people/${ids.owner}`)).status).toBe(404);
    expect((await h.client.json("/api/v1/circles")).people.map((p: any) => p.id)).toEqual([ids.max]);
    expect((await eve.json("/api/v1/circles")).circles.flatMap((c: any) => c.members).map((m: any) => m.id)).toEqual([ids.max]);
  });

  it("check-ins made here join your own history and reach only the circles you pick", async () => {
    const o = await h.client.json("/api/v1/circles");
    const family = circleOf(o, "family");   // Max is in Family (from the invite link)
    // a place you've been, found by name, and the city we'd file a new place under
    const { db, withMember, queryRows } = await import("../server/db/client.js");
    const { sql } = await import("drizzle-orm");
    const [v] = await withMember(ids.owner, (tx) => queryRows(tx, sql`select id, name, lat, lng from venues where lat is not null and name is not null order by id limit 1`));
    const found = await h.client.json(`/api/v1/checkin/nearby?q=${encodeURIComponent(v.name)}`);
    expect(found.yours.map((x: any) => x.id)).toContain(v.id);
    const near = await h.client.json(`/api/v1/checkin/nearby?lat=${v.lat}&lng=${v.lng}`);
    expect(near.yours[0].id).toBe(v.id);

    const shared = await h.client.json("/api/v1/checkin", { method: "POST", json: { venue_id: v.id, note: "Back again", circles: [family.id], tz: 60 } });
    expect(shared).toMatchObject({ shared_with: 1, place: { name: v.name } });
    const alone = await h.client.json("/api/v1/checkin", { method: "POST", json: { name: "Secret garden", lat: 40.4168, lng: -3.7038, circles: [] } });
    expect(alone.shared_with).toBe(0);
    // both are in the owner's own history
    const own = await withMember(ids.owner, (tx) => queryRows(tx, sql`select k.id, v.name from checkins k join venues v on v.id = k.venue_id where k.id like 'ia\_%' order by k.id`));
    expect(own.map((r: any) => r.name).sort()).toEqual([v.name, "Secret garden"].sort());
    // Max (in Family) sees only the shared one; Eve (disconnected) sees nothing
    const feed = await max.json("/api/v1/circles/feed");
    expect(feed.checkins.map((c: any) => [c.id, c.note, c.by.id])).toEqual([[shared.id, "Back again", ids.owner]]);
    expect((await eve.json("/api/v1/circles/feed")).checkins).toEqual([]);
    // a public check-in that isn't shared with Max's circle reaches him at city level: no place, no coordinates
    const pub = await h.client.json("/api/v1/checkin", { method: "POST", json: { name: "Retiro", lat: 40.4153, lng: -3.6845, circles: [], public: true } });
    const seen = (await max.json("/api/v1/circles/feed")).checkins.find((c: any) => c.id === pub.id);
    expect(seen).toMatchObject({ name: null, lat: null, lng: null, with: [] });
    await h.client.req(`/api/v1/checkin/${pub.id}`, { method: "DELETE" });
    expect((await h.client.json("/api/v1/checkin/mine")).checkins[0]).toMatchObject({ id: shared.id, circles: ["Family"] });
    // only your own circles, only your own places, and removing takes it back
    const eveCircle = (await eve.json("/api/v1/circles")).circles[0].id;
    expect((await h.client.post("/api/v1/checkin", { venue_id: v.id, circles: [eveCircle] })).status).toBe(400);
    expect((await max.post("/api/v1/checkin", { venue_id: v.id })).status).toBe(404);
    expect((await h.client.req(`/api/v1/checkin/${shared.id}`, { method: "DELETE" })).status).toBe(200);
    expect((await max.json("/api/v1/circles/feed")).checkins).toEqual([]);
    expect((await db().execute(sql`select count(*)::int n from shared_checkins`)).rows[0]).toEqual({ n: 0 });
  });
});
