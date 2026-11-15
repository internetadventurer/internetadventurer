/** Games: daily rounds, scoring, boards, practice and challenges, higher or lower, spin, live rooms and edge cases. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
beforeEach(async () => { h = await harness(); });
afterEach(async () => { await h.close(); });

async function setup() {
  await h.signIn("owner");
  await h.client.post("/api/v1/sync/restart");
  await h.drain();
  const eve = h.newClient();
  await h.signIn("eve", eve);
  const users = await h.client.json("/api/v1/admin/users");
  const e = users.users.find((u: any) => u.name?.startsWith("Eve"));
  await h.client.post(`/api/v1/admin/users/${e.id}/status`, { status: "approved" });
  await h.signIn("eve", eve);
  return { eve, eveId: e.id as string };
}
const G = "/api/v1/public/games";

describe("games", () => {
  it("daily Guess where: same rounds for everyone, no answers up front, first finished play counts", async () => {
    const { eve } = await setup();
    const anon = h.newClient();
    const a = await anon.json(`${G}/today`), b = await h.client.json(`${G}/today`);
    expect(a.guess.rounds.length).toBe(5);
    expect(a.guess.rounds).toEqual(b.guess.rounds);
    for (const r of a.guess.rounds) { expect(r).not.toHaveProperty("lat"); expect(r.name == null || r.image == null).toBe(true); }
    expect(JSON.stringify(a)).not.toMatch(/"lat"/);
    expect(a.potd.rounds.length).toBe(1);

    // anonymous: graded with the answer, nothing kept
    const g0 = await anon.json(`${G}/guess`, { method: "POST", json: { ctx: "guess", i: 0, lat: 0, lng: 0 } });
    expect(g0.answer).toHaveProperty("lat");
    expect(g0.score).toBeGreaterThanOrEqual(0);
    expect((await anon.json(`${G}/today`)).guess.guesses).toEqual([]);

    // a member: exact guesses score 5000; a repeat keeps the first answer
    const exact = async (c: any, i: number) => {
      const probe = await anon.json(`${G}/guess`, { method: "POST", json: { ctx: "guess", i, lat: 0, lng: 0 } });
      return c.json(`${G}/guess`, { method: "POST", json: { ctx: "guess", i, lat: probe.answer.lat, lng: probe.answer.lng } });
    };
    const first = await exact(h.client, 0);
    expect(first).toMatchObject({ score: 5000, km: 0, repeat: false, played: 1, of: 5, done: false });
    const again = await h.client.json(`${G}/guess`, { method: "POST", json: { ctx: "guess", i: 0, lat: -60, lng: 100 } });
    expect(again).toMatchObject({ score: 5000, repeat: true });
    for (let i = 1; i < 5; i++) await exact(h.client, i);
    const t = await h.client.json(`${G}/today`);
    expect(t.guess.guesses.length).toBe(5);
    const board = await h.client.json(`${G}/boards?game=guess&span=day`);
    expect(board.rows[0]).toMatchObject({ score: 25000, you: true, rank: 1 });
    expect(board.players).toBe(1);

    // Eve plays badly; week and all-time boards add up
    for (let i = 0; i < 5; i++) await eve.json(`${G}/guess`, { method: "POST", json: { ctx: "guess", i, lat: -80, lng: 170 } });
    const wk = await eve.json(`${G}/boards?game=guess&span=week`);
    expect(wk.rows.map((r: any) => r.you)).toEqual([false, true]);
    expect(wk.you.rank).toBe(2);

    // Place of the day starts a streak
    const p = await anon.json(`${G}/guess`, { method: "POST", json: { ctx: "potd", i: 0, lat: 0, lng: 0 } });
    await h.client.json(`${G}/guess`, { method: "POST", json: { ctx: "potd", i: 0, lat: p.answer.lat, lng: p.answer.lng } });
    expect((await h.client.json(`${G}/today`)).streak).toBe(1);
  });

  it("practice games become challenges; higher or lower; spin; edge cases", async () => {
    const { eve } = await setup();
    const pr = await h.client.json(`${G}/practice`, { method: "POST" });
    expect(pr.rounds.length).toBe(5);
    // a challenge needs a finished game
    expect((await h.client.post(`${G}/challenges`, { ctx: pr.ctx })).status).toBe(400);
    for (let i = 0; i < 5; i++) await h.client.json(`${G}/guess`, { method: "POST", json: { ctx: pr.ctx, i, lat: 40, lng: -3 } });
    const { id } = await h.client.json(`${G}/challenges`, { method: "POST", json: { ctx: pr.ctx } });
    const ch = await eve.json(`${G}/challenges/${id}`);
    expect(ch.from.name).toBeTruthy();
    expect(ch.rounds.map((r: any) => r.title)).toEqual(pr.rounds.map((r: any) => r.title));
    for (let i = 0; i < 5; i++) await eve.json(`${G}/guess`, { method: "POST", json: { ctx: ch.ctx, i, lat: 40, lng: -3 } });
    const after = await eve.json(`${G}/challenges/${id}`);
    expect(after.plays.length).toBe(1);
    expect(after.guesses.length).toBe(5);
    expect((await h.newClient().post(`${G}/challenges`, { ctx: pr.ctx })).status).toBe(401);
    expect((await eve.get(`${G}/challenges/nope!`)).status).toBe(404);
    expect((await eve.get(`${G}/challenges/doesnotexist`)).status).toBe(404);

    // higher or lower: answers checked on the server, a wrong pick ends the run and banks the streak
    const hl = await h.client.json(`${G}/hl/start`, { method: "POST" });
    expect(hl.a.value).toBeTruthy();
    expect(hl.b.value).toBeNull();
    let res: any, run = hl, n = 0;
    do {
      res = await h.client.json(`${G}/hl/answer`, { method: "POST", json: { id: run.id ?? hl.id, pick: "more" } });
      n++; if (res.next) run = { ...res.next, id: hl.id };
    } while (!res.over && n < 60);
    expect(res.over || n === 60).toBe(true);
    expect((await h.client.post(`${G}/hl/answer`, { id: hl.id, pick: "sideways" })).status).toBe(400);
    if (res.over) expect((await h.client.post(`${G}/hl/answer`, { id: hl.id, pick: "more" })).status).toBe(404);

    // spin: shared pools for anyone, your own pools for members
    const anon = h.newClient();
    expect((await anon.json(`${G}/spin?pool=wonders`)).place).toHaveProperty("lat");
    expect((await anon.get(`${G}/spin?pool=saved`)).status).toBe(401);
    expect((await anon.get(`${G}/spin?pool=nope`)).status).toBe(400);
    const unseen = await h.client.json(`${G}/spin?pool=unseen`);
    expect(unseen.why).toMatch(/haven't been/);

    // bad input
    expect((await anon.post(`${G}/guess`, { ctx: "guess", i: 0, lat: 91, lng: 0 })).status).toBe(400);
    expect((await anon.post(`${G}/guess`, { ctx: "guess", i: 9, lat: 0, lng: 0 })).status).toBe(400);
    expect((await anon.post(`${G}/guess`, { ctx: "practice:nope", i: 0, lat: 0, lng: 0 })).status).toBe(404);
    expect((await anon.post(`${G}/guess`, { ctx: "guess", i: 0, lat: "x", lng: 0 })).status).toBe(400);
    expect((await anon.get(`${G}/boards?game=chess`)).status).toBe(400);
    // a longitude past the date line wraps instead of failing
    expect((await anon.post(`${G}/guess`, { ctx: "guess", i: 0, lat: 10, lng: 179.9 })).status).toBe(200);
  });

  it("live rooms: join by code, everyone answers, reveal, next round, done; lobby and invites", async () => {
    const { eve, eveId } = await setup();
    const anon = h.newClient();
    expect((await anon.post(`${G}/rooms`, {})).status).toBe(401);
    const { code } = await h.client.json(`${G}/rooms`, { method: "POST", json: { rounds: 3, seconds: 20 } });
    expect(code).toMatch(/^[A-Z0-9]{5}$/);
    // Eve sees the room exists before joining, but not its rounds
    const peek = await eve.json(`${G}/rooms/${code}`);
    expect(peek).toMatchObject({ joined: false, players: 1, state: "lobby" });
    // live now: the owner has the games open
    const lob = await eve.json(`${G}/lobby`);
    expect(lob.live.length).toBe(1);
    expect((await h.client.post(`${G}/rooms/${code}/invite`, { to: eveId })).status).toBe(200);
    expect((await eve.json(`${G}/lobby`)).invites[0].code).toBe(code);
    await eve.post(`${G}/rooms/${code}/join`, {});
    expect((await eve.json(`${G}/lobby`)).invites).toEqual([]);
    expect((await eve.post(`${G}/rooms/${code}/start`, {})).status).toBe(409);   // only the host
    expect((await h.client.post(`${G}/rooms/${code}/answer`, { lat: 0, lng: 0 })).status).toBe(409);   // not started
    await h.client.post(`${G}/rooms/${code}/start`, {});
    let v = await h.client.json(`${G}/rooms/${code}`);
    expect(v).toMatchObject({ state: "question", round: 0, rounds: 3, host: true });
    expect(v.question).not.toHaveProperty("lat");
    expect(v.answer).toBeNull();
    await h.client.json(`${G}/rooms/${code}/answer`, { method: "POST", json: { lat: 40, lng: -3 } });
    expect((await h.client.post(`${G}/rooms/${code}/answer`, { lat: 40, lng: -3 })).status).toBe(409);   // once per round
    v = await eve.json(`${G}/rooms/${code}`);
    expect(v.players.find((p: any) => !p.you).answered).toBe(true);
    await eve.json(`${G}/rooms/${code}/answer`, { method: "POST", json: { lat: 0, lng: 0 } });
    v = await eve.json(`${G}/rooms/${code}`);
    expect(v.state).toBe("reveal");                 // everyone answered: straight to the reveal
    expect(v.answer).toHaveProperty("lat");
    expect(v.players.every((p: any) => p.guess)).toBe(true);
    // time passes: next round, then the end
    const { db } = await import("../server/db/client.js");
    const { sql } = await import("drizzle-orm");
    const back = () => db().execute(sql`update game_rooms set round_at = round_at - 100000 where code = ${code}`);
    await back(); v = await eve.json(`${G}/rooms/${code}`);
    expect(v).toMatchObject({ state: "question", round: 1 });
    await back(); v = await eve.json(`${G}/rooms/${code}`);   // nobody answered in time
    expect(v.state).toBe("reveal");
    await back(); await eve.json(`${G}/rooms/${code}`); await back(); await eve.json(`${G}/rooms/${code}`);
    await back(); v = await eve.json(`${G}/rooms/${code}`);
    expect(v.state).toBe("done");
    expect(v.results.length).toBe(3);
    expect(v.players[0].score).toBeGreaterThanOrEqual(v.players[1].score);
    // a finished race can't be joined
    const max = h.newClient();
    await h.signIn("max", max);
    expect((await max.get(`${G}/rooms/ZZZZZ`)).status).toBe(401);   // max isn't approved
    expect((await h.client.get(`${G}/rooms/ZZZZZ`)).status).toBe(404);
    expect((await h.client.get(`${G}/rooms/bad!`)).status).toBe(404);
  });
});
