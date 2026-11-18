/** Plan: themed tours (open-data stops, public pages, progress from checkins and ticks, members' own tours), the best
 * time to go (Open-Meteo normals and the community's months), and the planner (agendas, checklists, group trips). */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
let eve: ReturnType<typeof h.newClient>, max: ReturnType<typeof h.newClient>, anon: ReturnType<typeof h.newClient>;
const ids: Record<string, string> = {};
const sqlOf = async () => ({ db: (await import("../server/db/client.js")).db, sql: (await import("drizzle-orm")).sql });

beforeAll(async () => {
  h = await harness();
  await h.signIn("owner");
  ids.owner = (await h.client.json("/api/v1/session")).user.id;
  await h.client.post("/api/v1/sync/restart");
  await h.drain();
  eve = h.newClient(); max = h.newClient(); anon = h.newClient();
  for (const [who, c] of [["eve", eve], ["max", max]] as const) {
    await h.signIn(who, c);
    ids[who] = (await c.json("/api/v1/session")).user.id;
    await h.client.post(`/api/v1/admin/users/${ids[who]}/status`, { status: "approved", notify: false });
  }
  // the owner and Eve are connected (Eve in the owner's Close friends; the owner in Eve's Friends, at city precision)
  const close = (await h.client.json("/api/v1/circles")).circles.find((c: any) => c.kind === "close");
  await h.client.post("/api/v1/connections", { member_id: ids.eve, kind: "invite", circle_id: close.id });
  const inc = (await eve.json("/api/v1/circles")).incoming[0];
  await eve.post(`/api/v1/connections/${inc.id}/accept`, {});
}, 300_000);
afterAll(async () => { await h.close(); });

describe("themed tours", () => {
  it("lists built-in tours from the collections, Wikidata and curated routes, with public pages", async () => {
    const { db, sql } = await sqlOf();
    const src = (await db().execute(sql`select source, status, count from site_sources where source like 'tour:%' order by source`)).rows as any[];
    expect(src.find((s) => s.source === "tour:mlb-ballparks")).toMatchObject({ status: "ok", count: 2 });
    const all = await anon.json("/api/v1/public/tours");
    const by = Object.fromEntries(all.tours.map((t: any) => [t.id, t]));
    expect(by["us-national-parks"]).toMatchObject({ total: 63, status: "ok" });
    expect(by["mlb-ballparks"]).toMatchObject({ total: 2, status: "ok" });
    expect(by["route-66"]).toMatchObject({ total: 28, ordered: true });
    expect(by["camino-frances"].total).toBeGreaterThan(10);
    // a public tour page, signed out: stops in order, with their source credited
    const r66 = await anon.json("/api/v1/public/tours/route-66");
    expect(r66.tour).toMatchObject({ title: "Route 66", ordered: true, kind: "builtin" });
    expect(r66.tour.source).toMatch(/Route 66/);
    expect(r66.stops[0].name).toMatch(/Chicago/);
    expect(r66.stops.at(-1).name).toMatch(/Santa Monica/);
    // scoped to one country; a bad scope or an unknown tour is a 404
    const es = await anon.json("/api/v1/public/tours/mlb-ballparks~ES");
    expect(es.tour.title).toBe("Every MLB ballpark: Spain");
    expect(es.stops.map((s: any) => s.name)).toEqual(["Venue One Ballpark"]);
    expect(es.stops[0].link).toBe("https://www.wikidata.org/wiki/Q7001");
    expect((await anon.get("/api/v1/public/tours/mlb-ballparks~spain")).status).toBe(404);
    expect((await anon.get("/api/v1/public/tours/nope")).status).toBe(404);
    // downloads
    const csv = await (await anon.get("/tours/export.csv?id=route-66")).text();
    expect(csv.split("\n")[0]).toMatch(/^Name,Latitude,Longitude,Stop/);
    expect(csv).toMatch(/Santa Monica Pier/);
  });

  it("ticks stops off from checkins, takes hand ticks, suggests the next stop, and finishes a started tour", async () => {
    expect((await anon.get("/api/v1/tours/mlb-ballparks/progress")).status).toBe(401);
    let p = await h.client.json("/api/v1/tours/mlb-ballparks/progress");
    expect(p).toMatchObject({ done: 1, total: 2, started: null });
    const near = (await anon.json("/api/v1/public/tours/mlb-ballparks")).stops;
    const one = near.find((s: any) => s.name === "Venue One Ballpark"), far = near.find((s: any) => s.name === "Far Ballpark");
    expect(p.stops[one.id]).toMatchObject({ how: "checkin", venue: "Venue 1" });
    expect(p.next).toMatchObject({ id: far.id, name: "Far Ballpark" });
    expect((await h.client.json("/api/v1/tours/mlb-ballparks/start", { method: "POST" })).started).toBe(true);
    expect((await h.client.req(`/api/v1/tours/mlb-ballparks/ticks/not-a-stop`, { method: "PUT" })).status).toBe(404);
    await h.client.json(`/api/v1/tours/mlb-ballparks/ticks/${far.id}`, { method: "PUT" });
    p = await h.client.json("/api/v1/tours/mlb-ballparks/progress");
    expect(p).toMatchObject({ done: 2, total: 2, pct: 100, next: null });
    expect(p.stops[far.id].how).toBe("ticked");
    expect(p.finished).toBeGreaterThan(0);
    const mine = await h.client.json("/api/v1/tours/mine");
    expect(mine.started[0]).toMatchObject({ id: "mlb-ballparks", done: 2, total: 2 });
    // ticks are the member's own: Eve sees none of them
    expect((await eve.json("/api/v1/tours/mlb-ballparks/progress")).done).toBe(0);
    await h.client.json(`/api/v1/tours/mlb-ballparks/ticks/${far.id}`, { method: "DELETE" });
    expect((await h.client.json("/api/v1/tours/mlb-ballparks/progress")).done).toBe(1);
  });

  it("lets members make, fork and publish tours; unpublished ones stay private", async () => {
    expect((await h.client.post("/api/v1/tours", { title: "" })).status).toBe(400);
    expect((await h.client.post("/api/v1/tours", { title: "Bad", stops: [{ name: "Nowhere" }] })).status).toBe(400);
    const { id } = await (await h.client.post("/api/v1/tours", { title: "Venues of Spain", ordered: true,
      stops: [{ name: "Venue 1 spot", lat: 40.02, lng: -2.9, cc: "ES" }] })).json();
    expect((await anon.get(`/api/v1/public/tours/${id}`)).status).toBe(404);   // private until published
    expect((await eve.get(`/api/v1/public/tours/${id}`)).status).toBe(404);
    expect((await h.client.json(`/api/v1/public/tours/${id}`)).tour).toMatchObject({ kind: "member", public: false, ordered: true });
    expect((await h.client.req(`/api/v1/tours/${id}`, { method: "PATCH", json: { public: true } })).status).toBe(409);   // needs two stops
    await h.client.post(`/api/v1/tours/${id}/stops`, { name: "Far away", lat: 10, lng: 10 });
    expect((await eve.req(`/api/v1/tours/${id}`, { method: "PATCH", json: { public: true } })).status).toBe(404);    // not hers
    await h.client.json(`/api/v1/tours/${id}`, { method: "PATCH", json: { public: true } });
    const page = await anon.json(`/api/v1/public/tours/${id}`);
    expect(page.stops.map((s: any) => s.name)).toEqual(["Venue 1 spot", "Far away"]);
    expect((await anon.json("/api/v1/public/tours")).community.map((t: any) => t.id)).toContain(id);
    expect((await h.client.json(`/api/v1/tours/${id}/progress`)).done).toBe(1);
    // Eve forks it into a tour of her own, and forks a scoped built-in tour
    const fork = await (await eve.post(`/api/v1/tours/${id}/fork`)).json();
    const f = await eve.json(`/api/v1/public/tours/${fork.id}`);
    expect(f.tour).toMatchObject({ title: "Venues of Spain (my version)", forked_from: id, public: false });
    expect(f.stops).toHaveLength(2);
    expect((await (await eve.post("/api/v1/tours/route-66~US/fork")).json()).id).toBeTruthy();
    expect((await eve.json("/api/v1/tours/mine")).own).toHaveLength(2);
    // reorder, remove, delete
    await h.client.json(`/api/v1/tours/${id}/stops`, { method: "PUT", json: { stops: [...page.stops].reverse() } });
    expect((await anon.json(`/api/v1/public/tours/${id}`)).stops[0].name).toBe("Far away");
    expect((await h.client.json(`/api/v1/tours/${id}`, { method: "DELETE" })).ok).toBe(true);
    expect((await anon.get(`/api/v1/public/tours/${id}`)).status).toBe(404);
  });
});

describe("the best time to go", () => {
  it("queues a place, stores its climate normals from Open-Meteo, and picks the best months with the community's", async () => {
    const { db, sql } = await sqlOf();
    await db().execute(sql`insert into places(id, kind, name, slug, cc, lat, lng, updated_at) values ('Q2807', 'city', 'City1', 'city1-q2807', 'ES', 40.42, -3.7, 1),
      ('Q29', 'country', 'Spain', 'spain-q29', 'ES', null, null, 1) on conflict (id) do nothing`);
    let s = await anon.json("/api/v1/public/place/city1-q2807/season");
    expect(s).toMatchObject({ pending: true, climate: null });
    const seasons = await import("../server/features/seasons.js");
    const calls = h.fake.climateCalls;
    const r = await seasons.tick(Date.now() + 60_000);
    expect(r.fetched).toBeGreaterThanOrEqual(1);
    expect(h.fake.climateCalls).toBeGreaterThan(calls);
    s = await anon.json("/api/v1/public/place/city1-q2807/season");
    expect(s.pending).toBe(false);
    expect(s.climate.months).toHaveLength(12);
    expect(s.climate.months[6].tmax).toBeGreaterThan(s.climate.months[0].tmax);
    expect(s.climate.source.text).toMatch(/Open-Meteo/);
    expect(s.best.basis).toBe("climate");
    expect(s.best.months).toContain(8);          // September
    expect(s.best.months).not.toContain(0);      // not January
    expect(s.best.avoid.months).toContain(0);
    expect(s.best.text).toMatch(/September/);
    // the claim is sourced like any other fact on the place page
    const pg = await anon.json("/api/v1/public/place/city1-q2807");
    expect(pg.facts.climate_normals.claims[0]).toMatchObject({ source: "openmeteo", license: "CC-BY-4.0" });
    // fetched once: a second tick has nothing left to fetch
    const again = h.fake.climateCalls;
    await seasons.tick(Date.now() + 60_000);
    expect(h.fake.climateCalls).toBe(again);
    // the community: shown only with enough explorers, and peak months flagged
    const put = (u: string, months: number[]) => db().execute(sql`insert into user_city_months(user_id, cc, city, months)
      values (${u}, 'ES', 'City1', ${`{${months.join(",")}}`}::int[]) on conflict (user_id, cc, city) do update set months = excluded.months`);
    const aug = [0, 0, 0, 0, 0, 0, 1, 9, 1, 0, 0, 0];
    await db().execute(sql`delete from user_city_months where city = 'City1'`);
    await put(ids.eve, aug); await put(ids.max, aug);
    expect((await anon.json("/api/v1/public/place/city1-q2807/season")).community).toBeNull();
    await put(ids.owner, aug);
    s = await anon.json("/api/v1/public/place/city1-q2807/season");
    expect(s.community).toMatchObject({ explorers: 3, min_explorers: 3 });
    expect(s.community.peak).toContain(7);
  });

  it("publishes each member's months with their community stats", async () => {
    const { db, sql } = await sqlOf();
    await (await import("../server/features/snapshots.js")).publishStats(ids.owner);
    const rows = (await db().execute(sql`select cc, city, months from user_city_months where user_id = ${ids.owner} and city like 'City%'`)).rows as any[];
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0].months).toHaveLength(12);
    expect(rows.reduce((a, r) => a + r.months.reduce((x: number, y: number) => x + y, 0), 0)).toBeGreaterThan(0);
  });
});

describe("the planner", () => {
  let trip: string;
  it("plans a trip with dates, an agenda and a checklist", async () => {
    expect((await h.client.post("/api/v1/plans", { title: "Bad", start_date: "2027-05-10", end_date: "2027-05-01" })).status).toBe(400);
    expect((await h.client.post("/api/v1/plans", { title: "Bad", days: 400 })).status).toBe(400);
    trip = (await (await h.client.post("/api/v1/plans", { place: "city1-q2807", start_date: "2027-10-10", end_date: "2027-10-13" })).json()).id;
    let g = await h.client.json(`/api/v1/plans/${trip}`);
    expect(g.trip).toMatchObject({ title: "Trip to City1", days: 4, start_date: "2027-10-10", end_date: "2027-10-13" });
    expect(g.days.map((d: any) => d.date)).toEqual(["2027-10-10", "2027-10-11", "2027-10-12", "2027-10-13"]);
    expect(g.checks.filter((c: any) => c.list === "packing").length).toBeGreaterThan(3);
    expect(g.season.best.months).toContain(8);
    expect(g.fit).toMatchObject({ avoid: [] });                                 // October isn't a month to avoid there
    expect(g.holidays.map((x: any) => x.date)).toEqual(["2027-10-12"]);         // a public holiday falls on day 3
    // agenda: add, move, time, vote, order by route
    const a = (await (await h.client.post(`/api/v1/plans/${trip}/items`, { day: 1, name: "Far stop", lat: 40.5, lng: -2.0 })).json()).id;
    const b = (await (await h.client.post(`/api/v1/plans/${trip}/items`, { day: 1, name: "Venue 1 again", lat: 40.02, lng: -2.9 })).json()).id;
    const c = (await (await h.client.post(`/api/v1/plans/${trip}/items`, { day: 0, name: "Maybe a museum", lat: 40.03, lng: -2.91 })).json()).id;
    expect((await h.client.post(`/api/v1/plans/${trip}/items`, { day: 9, name: "Too late" })).status).toBe(400);
    expect((await h.client.req(`/api/v1/plans/${trip}/items/${b}`, { method: "PATCH", json: { time: "25:00" } })).status).toBe(400);
    await h.client.json(`/api/v1/plans/${trip}/items/${b}`, { method: "PATCH", json: { time: "09:30", note: "Coffee first" } });
    await h.client.json(`/api/v1/plans/${trip}/items/${c}`, { method: "PATCH", json: { day: 1, position: 0 } });
    g = await h.client.json(`/api/v1/plans/${trip}`);
    expect(g.items.filter((i: any) => i.day === 1).map((i: any) => i.name)).toEqual(["Maybe a museum", "Far stop", "Venue 1 again"]);
    expect(g.items.find((i: any) => i.id === b)).toMatchObject({ time: "09:30", note: "Coffee first", you_been: true });
    expect(g.items.find((i: any) => i.id === a).you_been).toBe(false);
    const ord = await h.client.json(`/api/v1/plans/${trip}/days/1/order`, { method: "POST" });
    expect(ord.km).toBeGreaterThan(0);
    g = await h.client.json(`/api/v1/plans/${trip}`);
    expect(g.items.filter((i: any) => i.day === 1).map((i: any) => i.name)).toEqual(["Maybe a museum", "Venue 1 again", "Far stop"]);
    expect((await h.client.json(`/api/v1/plans/${trip}/items/${a}/vote`, { method: "POST" }))).toMatchObject({ voted: true, votes: 1 });
    // checklist
    const ck = (await (await h.client.post(`/api/v1/plans/${trip}/checks`, { list: "bookings", text: "Book the hotel" })).json()).id;
    expect((await h.client.post(`/api/v1/plans/${trip}/checks`, { list: "nope", text: "x" })).status).toBe(400);
    await h.client.json(`/api/v1/plans/${trip}/checks/${ck}`, { method: "PATCH", json: { done: true } });
    g = await h.client.json(`/api/v1/plans/${trip}`);
    expect(g.checks.find((x: any) => x.id === ck)).toMatchObject({ done: true, done_by: expect.any(String) });
    // shortening the trip sends the days that fell off back to ideas
    await h.client.json(`/api/v1/plans/${trip}/items/${a}`, { method: "PATCH", json: { day: 4 } });
    await h.client.json(`/api/v1/plans/${trip}`, { method: "PATCH", json: { end_date: "2027-10-11" } });
    g = await h.client.json(`/api/v1/plans/${trip}`);
    expect(g.trip.days).toBe(2);
    expect(g.items.find((i: any) => i.id === a).day).toBe(0);
    // download
    const kml = await (await h.client.get(`/plans/export.kml?id=${trip}`)).text();
    expect(kml).toMatch(/Venue 1 again/);
    expect((await anon.get(`/plans/export.csv?id=${trip}`)).status).toBe(401);
  });

  it("shares a trip with people from the planner's circles, who edit it and see each other at their circles' precision", async () => {
    expect((await eve.get(`/api/v1/plans/${trip}`)).status).toBe(404);
    const opts = await h.client.json(`/api/v1/plans/${trip}/share`);
    const close = opts.circles.find((c: any) => c.kind === "close");
    expect(close.people.map((p: any) => p.id)).toEqual([ids.eve]);
    expect((await eve.get(`/api/v1/plans/${trip}/share`)).status).toBe(404);
    // Max isn't connected: skipped
    const r = await h.client.json(`/api/v1/plans/${trip}/members`, { method: "POST", json: { circle_ids: [close.id], member_ids: [ids.max] } });
    expect(r).toMatchObject({ added: 1, skipped: 1 });
    expect((await max.get(`/api/v1/plans/${trip}`)).status).toBe(404);
    // Eve sees it, edits the agenda and the checklist, but not the trip itself or who's on it
    expect((await eve.json("/api/v1/plans")).trips.map((t: any) => [t.id, t.role])).toEqual([[trip, "editor"]]);
    const added = (await (await eve.post(`/api/v1/plans/${trip}/items`, { day: 2, name: "Eve's pick" })).json()).id;
    const g = await eve.json(`/api/v1/plans/${trip}`);
    expect(g.items.find((i: any) => i.id === added).added_by).toBe(g.people.find((p: any) => p.me).name);
    const pk = g.checks.find((x: any) => x.list === "packing");
    await eve.json(`/api/v1/plans/${trip}/checks/${pk.id}`, { method: "PATCH", json: { done: true } });
    expect((await eve.req(`/api/v1/plans/${trip}`, { method: "PATCH", json: { title: "Mine now" } })).status).toBe(403);
    expect((await eve.req(`/api/v1/plans/${trip}`, { method: "DELETE" })).status).toBe(403);
    expect((await eve.req(`/api/v1/plans/${trip}/members/${ids.owner}`, { method: "DELETE" })).status).toBe(403);
    // what each sees of the other: the owner's circles give Eve "place" (Close friends), Eve's give the owner "city" (Friends)
    const owner = g.people.find((p: any) => p.id === ids.owner);
    expect(owner.role).toBe("owner");
    expect(owner.profile.precision).toBe("place");
    expect(owner.profile.countries.map((c: any) => c.cc)).toContain("ES");
    expect(owner.profile.been.length).toBeGreaterThan(0);
    const mine = await h.client.json(`/api/v1/plans/${trip}`);
    const ev = mine.people.find((p: any) => p.id === ids.eve);
    expect(ev.profile.precision).toBe("city");
    expect(ev.profile.been).toBeUndefined();
    expect(mine.checks.find((x: any) => x.id === pk.id)).toMatchObject({ done: true, done_by: ev.name });
    // Eve leaves; the planner deletes the trip
    await eve.json(`/api/v1/plans/${trip}/members/me`, { method: "DELETE" });
    expect((await eve.get(`/api/v1/plans/${trip}`)).status).toBe(404);
    expect((await h.client.req(`/api/v1/plans/${trip}/members/me`, { method: "DELETE" })).status).toBe(409);
    await h.client.json(`/api/v1/plans/${trip}`, { method: "DELETE" });
    expect((await h.client.json("/api/v1/plans")).trips).toEqual([]);
  });

  it("turns a saved route plan into days with bookings, and a tour into ideas", async () => {
    const saved = await (await h.client.post("/api/v1/journeys/plans", { days: 14 })).json();
    const { id } = await (await h.client.post("/api/v1/plans", { from_plan: saved.id, start_date: "2027-06-01" })).json();
    const g = await h.client.json(`/api/v1/plans/${id}`);
    expect(g.trip.title).toBe(saved.plan.title);
    expect(g.trip.days).toBeGreaterThanOrEqual(7);
    const stops = saved.plan.legs.flatMap((l: any) => l.stops).map((s: any) => s.name);
    expect(g.items.filter((i: any) => i.kind === "stop").map((i: any) => i.name)).toEqual(stops);
    expect(g.items.every((i: any) => i.day >= 1 && i.day <= g.trip.days)).toBe(true);
    expect(g.checks.filter((c: any) => c.list === "bookings").map((c: any) => c.text)).toContain(`Book somewhere to stay in ${saved.plan.legs[0].where}`);
    expect((await h.client.post("/api/v1/plans", { from_plan: "nope" })).status).toBe(404);
    const t = await (await h.client.post("/api/v1/plans", { from_tour: "route-66" })).json();
    const tg = await h.client.json(`/api/v1/plans/${t.id}`);
    expect(tg.trip.title).toBe("Route 66");
    expect(tg.items.filter((i: any) => i.day === 0).map((i: any) => i.name)[0]).toMatch(/Chicago/);   // a route keeps its order
  });
});
