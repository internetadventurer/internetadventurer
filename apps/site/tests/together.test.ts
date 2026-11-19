/**
 * Check-ins with friends: the author adds people from their circles (or a plain name); a member is asked first by
 * default, can accept automatically or refuse overall or per circle, and once approved gets a copy in their own
 * history while their name shows to the check-in's audience. Removing yourself takes the copy and the name away.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
let eve: ReturnType<typeof h.newClient>, max: ReturnType<typeof h.newClient>;
const ids: Record<string, string> = {};

beforeAll(async () => {
  h = await harness();
  await h.signIn("owner");
  await h.client.post("/api/v1/sync/restart");
  await h.drain();
  ids.owner = (await h.client.json("/api/v1/session")).user.id;
  eve = h.newClient(); await h.signIn("eve", eve);
  max = h.newClient(); await h.signIn("max", max);
  ids.eve = (await eve.json("/api/v1/session")).user.id;
  ids.max = (await max.json("/api/v1/session")).user.id;
  for (const id of [ids.eve, ids.max]) await h.client.post(`/api/v1/admin/users/${id}/status`, { status: "approved", notify: false });
  // the owner invites Eve into Close friends; she accepts, putting the owner in her Friends circle
  const o = await h.client.json("/api/v1/circles");
  ids.close = o.circles.find((c: any) => c.kind === "close").id;
  await h.client.post("/api/v1/connections", { member_id: ids.eve, kind: "invite", circle_id: ids.close });
  const e = await eve.json("/api/v1/circles");
  ids.eveFriends = e.circles.find((c: any) => c.kind === "friends").id;
  await eve.post(`/api/v1/connections/${e.incoming[0].id}/accept`, { circle_id: ids.eveFriends });
});
afterAll(async () => { await h.close(); });

/** Eve's own check-ins, read under her row security. */
async function eveCheckins() {
  const { withMember, queryRows } = await import("../server/db/client.js");
  const { sql } = await import("drizzle-orm");
  return withMember(ids.eve, (tx) => queryRows<any>(tx, sql`select id, venue_id, raw from checkins where id like 'ia_w%'`));
}

const checkIn = (b: any) => h.client.req("/api/v1/checkin", { method: "POST", json: { venue_id: "v1", circles: [ids.close], ...b } });

describe("check-ins with friends", () => {
  it("offers only people in your circles you're connected with", async () => {
    const r = await h.client.json("/api/v1/checkin/with");
    expect(r.people.map((p: any) => p.id)).toEqual([ids.eve]);
    expect(r.people[0]).toMatchObject({ name: expect.any(String), asks: true });
    const bad = await checkIn({ with: [{ member_id: ids.max }] });
    expect(bad.status).toBe(403);
  });

  it("asks Eve first; nobody sees her name until she approves, then she has her own copy", async () => {
    const r = await checkIn({ note: "Lunch", with: [{ member_id: ids.eve }, { name: "Grandma Jo" }] });
    expect(r.status).toBe(201);
    const made = await r.json();
    expect(made.with).toEqual({ pending: 1, added: 1 });
    ids.c1 = made.id;
    // the audience sees the plain name only, for now
    let feed = (await eve.json("/api/v1/circles/feed")).checkins.find((c: any) => c.id === ids.c1);
    expect(feed.with).toEqual(["Grandma Jo"]);
    const mine = (await h.client.json("/api/v1/checkin/mine")).checkins.find((c: any) => c.id === ids.c1);
    expect(mine.with.map((w: any) => [w.name, w.state])).toEqual([[expect.any(String), "pending"], ["Grandma Jo", "approved"]]);
    // Eve approves
    const box = await eve.json("/api/v1/checkin/with-you");
    expect(box.waiting).toHaveLength(1);
    expect(box.waiting[0]).toMatchObject({ place: { name: "Venue 1" }, by: { id: ids.owner } });
    const after = await eve.json(`/api/v1/checkin/with-you/${box.waiting[0].id}/approve`, { method: "POST", json: {} });
    expect(after.waiting).toHaveLength(0);
    expect(after.joined[0]).toMatchObject({ state: "approved", place: { name: "Venue 1" } });
    feed = (await eve.json("/api/v1/circles/feed")).checkins.find((c: any) => c.id === ids.c1);
    expect(feed.with).toHaveLength(2);
    // the copy is in her own history, with the owner as the person she was with
    const copies = await eveCheckins();
    expect(copies).toHaveLength(1);
    expect(copies[0].venue_id).toBe("v1");
    expect(JSON.parse(copies[0].raw).with[0].firstName).toBeTruthy();
    ids.copy = copies[0].id;
    // and answering twice is refused
    expect((await eve.post(`/api/v1/checkin/with-you/${box.waiting[0].id}/approve`, {})).status).toBe(409);
  });

  it("accepts automatically when Eve's circle with the owner says so, and refuses when it says never", async () => {
    await eve.req("/api/v1/checkin/with-you/settings", { method: "PUT", json: { circles: { [ids.eveFriends]: "auto" } } });
    expect((await h.client.json("/api/v1/checkin/with")).people[0].asks).toBe(false);
    const made = await (await checkIn({ with: [{ member_id: ids.eve }] })).json();
    expect(made.with).toEqual({ pending: 0, added: 1 });
    expect((await eve.json("/api/v1/checkin/with-you")).joined.filter((j: any) => j.auto)).toHaveLength(1);
    // never in a circle wins over an overall "auto"
    await eve.req("/api/v1/checkin/with-you/settings", { method: "PUT", json: { overall: "auto", circles: { [ids.eveFriends]: "never" } } });
    expect((await h.client.json("/api/v1/checkin/with")).people).toEqual([]);
    expect((await checkIn({ with: [{ member_id: ids.eve }] })).status).toBe(409);
    // back to the overall setting
    const s = await eve.json("/api/v1/checkin/with-you/settings", { method: "PUT", json: { overall: "ask", circles: { [ids.eveFriends]: "default" } } });
    expect(s).toMatchObject({ overall: "ask" });
    expect(s.circles.find((c: any) => c.id === ids.eveFriends).choice).toBe("default");
    expect((await eve.req("/api/v1/checkin/with-you/settings", { method: "PUT", json: { overall: "sometimes" } })).status).toBe(400);
    expect((await eve.req("/api/v1/checkin/with-you/settings", { method: "PUT", json: { circles: { [ids.close]: "auto" } } })).status).toBe(404);
  });

  it("lets Eve remove herself: her copy leaves her history and her name leaves the check-in", async () => {
    const box = await eve.json("/api/v1/checkin/with-you");
    const first = box.joined.find((j: any) => !j.auto);
    await eve.req(`/api/v1/checkin/with-you/${first.id}`, { method: "DELETE" });
    const feed = (await eve.json("/api/v1/circles/feed")).checkins.find((c: any) => c.id === ids.c1);
    expect(feed.with).toEqual(["Grandma Jo"]);
    expect((await eveCheckins()).map((c) => c.id)).not.toContain(ids.copy);
    // a declined tag shows the author "not added", never "declined"
    const made = await (await checkIn({ with: [{ member_id: ids.eve }] })).json();
    const w = (await eve.json("/api/v1/checkin/with-you")).waiting[0];
    await eve.post(`/api/v1/checkin/with-you/${w.id}/decline`, {});
    const mine = (await h.client.json("/api/v1/checkin/mine")).checkins.find((c: any) => c.id === made.id);
    expect(mine.with[0].state).toBe("not added");
    // nobody else can answer or remove someone's tag
    expect((await max.post(`/api/v1/checkin/with-you/${w.id}/approve`, {})).status).toBe(404);
  });
});
