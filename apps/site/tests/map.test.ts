/**
 * @purpose The map home: your layers (visited, saved, to visit), community activity and live cells shown only with at
 *   least three different people, popular this week for everyone and for you, opting out removing your rows at once,
 *   and the social timeline showing a public stranger's check-in at city level only.
 * @why The map is where privacy is easiest to get wrong: a single person must never be visible on a community layer.
 */
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
const ids: Record<string, string> = {};
let eve: any, max: any;
beforeAll(async () => {
  h = await harness();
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

const BOX = "-3.75,40.38,-3.65,40.46";   // central Madrid

describe("the map", () => {
  it("shows your visited, saved and still-to-visit places only to you", async () => {
    const { withMember, queryRows } = await import("../server/db/client.js");
    const [v] = await withMember(ids.owner, (tx) => queryRows<any>(tx, sql`select v.id, v.lat, v.lng from venues v join checkins k on k.venue_id = v.id where v.lat is not null limit 1`));
    const box = `${v.lng - 0.01},${v.lat - 0.01},${v.lng + 0.01},${v.lat + 0.01}`;
    // a saved place never visited, beside it
    await withMember(ids.owner, async (tx) => {
      await tx.execute(sql`insert into venues(id, name, lat, lng) values ('todo1', 'Still to see', ${v.lat + 0.001}, ${v.lng + 0.001}) on conflict do nothing`);
      await tx.execute(sql`insert into lists(id, name, kind) values ('l-saved', 'Saved', 'saved') on conflict do nothing`);
      await tx.execute(sql`insert into list_items(list_id, venue_id) values ('l-saved', 'todo1') on conflict do nothing`);
    });
    const r = await h.client.json(`/api/v1/public/map?bbox=${box}&layers=visited,saved,todo`);
    expect(r.layers.visited.some((p: any) => p.id === v.id)).toBe(true);
    expect(r.layers.todo.map((p: any) => p.id)).toContain("todo1");
    expect(r.layers.visited.map((p: any) => p.id)).not.toContain("todo1");
    const anon = h.newClient();
    const pub = await anon.json(`/api/v1/public/map?bbox=${box}&layers=visited,saved,todo,discover`);
    expect(pub.layers.visited).toBeUndefined();
    expect(pub.layers.discover).toBeDefined();
    expect((await anon.req("/api/v1/public/map?bbox=1,2,3")).status).toBe(400);
  });

  it("shows community activity and live places only where three different people were", async () => {
    const { db } = await import("../server/db/client.js");
    const t = Math.floor(Date.now() / 1000) - 3600;
    const add = (u: string, n: number) => db().execute(sql`insert into community_checkins(user_id, checkin_id, venue_id, t, name, city, cc, lat, lng)
      values (${ids[u]}, ${`c-${u}-${n}`}, 'prado', ${t + n}, 'Museo del Prado', 'Madrid', 'ES', 40.4138, -3.6921)`);
    await add("eve", 1); await add("eve", 2); await add("max", 1);
    let r = await h.client.json(`/api/v1/public/map?bbox=${BOX}&layers=activity,live,hot`);
    expect(r.layers.activity).toEqual([]);          // two people, many check-ins: still hidden
    expect(r.layers.live).toEqual([]);
    expect(r.layers.hot).toEqual([]);
    await add("owner", 1);
    r = await h.client.json(`/api/v1/public/map?bbox=${BOX}&layers=activity,live,hot`);
    expect(r.layers.activity[0].n).toBe(3);
    expect(r.layers.live[0].n).toBe(3);
    expect(r.layers.hot[0]).toMatchObject({ id: "prado", name: "Museo del Prado", n: 3 });
    expect(JSON.stringify(r)).not.toMatch(/user|c-eve/);

    const pop = await h.client.json("/api/v1/public/popular?period=week");
    expect(pop.places[0]).toMatchObject({ id: "prado", n: 3 });
    expect(pop.cities[0]).toMatchObject({ city: "Madrid", n: 3 });
    const mine = await h.client.json("/api/v1/public/popular?period=year&scope=me");
    expect(mine.scope).toBe("me");
    expect((await h.newClient().req("/api/v1/public/popular?period=week&scope=me")).status).toBe(401);
  });

  it("removes a member's activity the moment they turn counting off", async () => {
    const { db, queryRows } = await import("../server/db/client.js");
    const n = async () => (await queryRows<any>(db(), sql`select count(*)::int n from community_checkins where user_id = ${ids.max}`))[0].n;
    expect(await n()).toBeGreaterThan(0);
    expect(await max.json("/api/v1/account/community-activity", { method: "PUT", json: { counted: false } })).toMatchObject({ counted: false });
    expect(await n()).toBe(0);
    expect(await max.json("/api/v1/account/community-activity")).toEqual({ counted: false });
    const r = await h.client.json(`/api/v1/public/map?bbox=${BOX}&layers=activity`);
    expect(r.layers.activity).toEqual([]);           // back to two people
  });

  it("publishes your own check-ins when you're counted", async () => {
    const { db, queryRows } = await import("../server/db/client.js");
    await h.client.json("/api/v1/checkin", { method: "POST", json: { name: "Café Comercial", lat: 40.4298, lng: -3.7023, circles: [] } });
    const r = await h.client.json("/api/v1/account/community-activity", { method: "PUT", json: { counted: true } });
    expect(r.counted).toBe(true);
    expect(r.rows).toBeGreaterThan(0);
    const [{ n }] = await queryRows<any>(db(), sql`select count(*)::int n from community_checkins where user_id = ${ids.owner}`);
    expect(n).toBe(r.rows);
  });

  it("puts a public stranger's check-in on the social timeline at city level only", async () => {
    await eve.json("/api/v1/checkin", { method: "POST", json: { name: "Retiro", lat: 40.4153, lng: -3.6845, circles: [], public: true } });
    const feed = await h.client.json("/api/v1/circles/feed");
    const it = feed.checkins.find((k: any) => k.by.id === ids.eve);
    expect(it).toBeTruthy();
    expect(it.name).toBeNull();
    expect(it.lat).toBeNull();
  });
});
