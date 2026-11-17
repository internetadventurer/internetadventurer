/** Games API. Anyone can play (anonymous play is scored but not kept); members keep scores, streaks, rooms and challenges. */
import { sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { isApproved, type Member } from "../auth.js";
import { queryRows, withMember } from "../db/client.js";
import { LIKED_LIST, SAVED_LIST } from "../fsq/lists.js";
import * as g from "../features/games.js";
import * as security from "../features/security.js";
import { countryName } from "../geo/taxonomy.js";
import { cdn, visitsFor } from "./helpers.js";
import type { Env } from "./types.js";

const P = "/api/v1/public/games";
const me = (c: Context<Env>): Member | null => { const u = c.get("maybeUser"); return u && isApproved(u) ? u : null; };
const need = (c: Context<Env>) => { const u = me(c); if (!u) throw new HTTPException(401, { message: "Sign in to play with others and keep your scores." }); return u; };
const coord = (b: any) => {
  const lat = Number(b?.lat), lng = Number(b?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new HTTPException(400, { message: "lat and lng must be a point on Earth" });
  return { lat, lng: ((lng + 540) % 360) - 180 };
};
const body = async (c: Context) => c.req.json().catch(() => ({}));
const codeOf = (c: Context) => { const code = c.req.param("code")!.toUpperCase(); if (!/^[A-Z0-9]{5}$/.test(code)) throw new HTTPException(404, { message: "No such room" }); return code; };
const noStore = (c: Context) => c.header("Cache-Control", "no-store");
/** ?as=guest: the visitor's copy, the same for everyone, so the CDN keeps it (members never use this address). */
const shared = (c: Context) => { if (c.req.query("as") !== "guest") return false; cdn(c, 120); return true; };

/** Where a set of rounds comes from: today's Guess where or Place of the day, a practice game, or a challenge. */
async function roundsOf(ctx: string) {
  const [kind, id] = ctx.split(":");
  if (kind === "guess" || kind === "potd") return { rounds: await g.daily(kind), kind, id: g.today() };
  if (kind === "practice" && id) { const s = await g.runState(`practice:${id}`); if (s) return { rounds: s.rounds as g.Round[], kind, id }; }
  if (kind === "challenge" && id) { const ch = await g.challenge(id); if (ch) return { rounds: ch.rounds as g.Round[], kind, id }; }
  throw new HTTPException(404, { message: "That game isn't available any more." });
}
/** Where a player's guesses are kept: practice games keep them in the game itself; members keep theirs for daily games and challenges. */
const stateKey = (kind: string, id: string, uid: string | null) =>
  kind === "practice" ? `practice:${id}` : uid ? `${kind}:${id}:${uid}` : null;

export function gameRoutes() {
  const app = new Hono<Env>();
  app.use(`${P}/*`, async (c, next) => { noStore(c); await next(); });

  // today: Place of the day and Guess where (rounds without answers), and what you've already played
  app.get(`${P}/today`, async (c) => {
    const u = shared(c) ? null : me(c), day = g.today();
    const [potd, guess] = await Promise.all([g.daily("potd"), g.daily("guess")]);
    const mine = async (kind: string) => (u ? ((await g.runState(`${kind}:${day}:${u.id}`))?.guesses ?? []) : []);
    const [pg, gg] = await Promise.all([mine("potd"), mine("guess")]);
    const reveal = (rounds: g.Round[], gs: any[]) => gs.map((x) => ({ ...x, ...g.grade(rounds[x.i], x.lat, x.lng), score: x.score }));
    return c.json({ day, signed_in: Boolean(u), streak: u ? await g.streak(u.id) : 0,
      potd: { rounds: potd.map(g.publicRound), guesses: reveal(potd, pg) },
      guess: { rounds: guess.map(g.publicRound), guesses: reveal(guess, gg) } });
  });

  // one guess in any set of rounds; members' daily results land on the boards when the last round is in
  app.post(`${P}/guess`, async (c) => {
    const b = await body(c), u = me(c), { lat, lng } = coord(b);
    const { rounds, kind, id } = await roundsOf(String(b.ctx ?? ""));
    const i = Number(b.i);
    if (!Number.isInteger(i) || i < 0 || i >= rounds.length) throw new HTTPException(400, { message: "No such round" });
    const key = stateKey(kind, id, u?.id ?? null);
    const prev = key ? await g.runState(key) : null;
    const res = g.addGuess(rounds, prev?.guesses ?? [], i, lat, lng);
    if (key && !res.repeat) await g.saveRun(key, u?.id ?? null, kind === "practice" ? "practice" : kind, { ...(prev ?? {}), guesses: res.guesses });
    const done = res.guesses.length >= rounds.length, total = g.total(res.guesses);
    if (done && u && !res.repeat) {
      if (kind === "guess" || kind === "potd") await g.record(u.id, kind, id, total, { rounds: res.guesses.map((x) => x.km) });
      if (kind === "challenge") await g.recordChallenge(id, u.id, total, { rounds: res.guesses.map((x) => x.km) });
    }
    const { guesses: _ignored, ...out } = res;
    return c.json({ ...out, done, total, played: res.guesses.length, of: rounds.length });
  });

  // a practice game: fresh random rounds (anyone); its answers stay on the server like the daily ones
  app.post(`${P}/practice`, async (c) => {
    const u = me(c), id = g.token(8);
    const rounds = await g.makeRounds(`practice:${id}`);
    if (!rounds.length) throw new HTTPException(503, { message: "The places are still loading. Try again in a minute." });
    await g.saveRun(`practice:${id}`, u?.id ?? null, "practice", { rounds, guesses: [] });
    void g.sweepRuns().catch(() => {});
    return c.json({ ctx: `practice:${id}`, rounds: rounds.map(g.publicRound) });
  });

  // challenges: share the rounds you just played with your score to beat
  app.post(`${P}/challenges`, async (c) => {
    const u = need(c), b = await body(c);
    const { rounds, kind, id } = await roundsOf(String(b.ctx ?? ""));
    const st = await g.runState(stateKey(kind, id, u.id)!);
    const gs = st?.guesses ?? [];
    if (gs.length < rounds.length) throw new HTTPException(400, { message: "Finish the game first, then challenge someone." });
    return c.json({ id: await g.createChallenge(u.id, rounds, g.total(gs), { rounds: gs.map((x: any) => x.km) }) });
  });
  app.get(`${P}/challenges/:id`, async (c) => {
    const id = c.req.param("id");
    if (!/^[A-Za-z0-9_-]{6,20}$/.test(id)) throw new HTTPException(404, { message: "No such challenge" });
    const ch = await g.challenge(id);
    if (!ch) throw new HTTPException(404, { message: "No such challenge" });
    const u = me(c);
    const st = u ? await g.runState(`challenge:${id}:${u.id}`) : null;
    const rounds = ch.rounds as g.Round[];
    return c.json({ ctx: `challenge:${id}`, score: ch.score, mine: u?.id === ch.from_id,
      from: ch.is_public ? { name: ch.name ?? ch.handle, handle: ch.handle, photo: ch.image } : { name: "An explorer", handle: null, photo: null },
      rounds: rounds.map(g.publicRound), plays: await g.challengePlays(id),
      guesses: (st?.guesses ?? []).map((x: any) => ({ ...x, ...g.grade(rounds[x.i], x.lat, x.lng), score: x.score })) });
  });

  // spin the globe: anywhere, a wonder, a taste; members also: a wonder you haven't seen, a saved place, a love to revisit
  app.get(`${P}/spin`, async (c) => {
    const kind = (c.req.query("pool") ?? "world") as (typeof g.SPIN_POOLS)[number];
    if (!g.SPIN_POOLS.includes(kind)) throw new HTTPException(400, { message: `pool must be one of ${g.SPIN_POOLS.join(", ")}` });
    if (kind === "world" || kind === "wonders" || kind === "tastes") {
      const p = await g.spinShared(kind);
      return p ? c.json({ pool: kind, why: kind === "world" ? "Anywhere on Earth" : kind === "wonders" ? "One of the world's wonders" : "One of the world's great tastes", place: p })
        : c.json({ pool: kind, place: null, why: "The places are still loading." });
    }
    const u = need(c);
    return c.json(await withMember(u.id, async (tx) => {
      if (kind === "unseen") {
        const v = await visitsFor(u.id, tx);
        const seen = new Set<string>();
        for (const [col, m] of v.visits) for (const id of m.keys()) seen.add(`${col}:${id}`);
        return { pool: kind, why: "A wonder you haven't been to yet", place: await g.spinShared("wonders", seen) };
      }
      const rows = kind === "saved"
        ? await queryRows(tx, sql`select v.id, v.name, v.lat, v.lng, v.cc, v.city, v.category from list_items li join venues v on v.id = li.venue_id
            where li.list_id = ${SAVED_LIST} and v.lat is not null and not exists (select 1 from checkins k where k.venue_id = v.id)
            order by random() limit 1`)
        : await queryRows(tx, sql`select v.id, v.name, v.lat, v.lng, v.cc, v.city, v.category, max(k.created_at) last from venues v
            join checkins k on k.venue_id = v.id where v.lat is not null and (exists (select 1 from list_items li where li.venue_id = v.id and li.list_id = ${LIKED_LIST})
              or v.id in (select venue_id from checkins group by venue_id having count(*) >= 3))
            group by v.id, v.name, v.lat, v.lng, v.cc, v.city, v.category having max(k.created_at) < ${Math.floor(Date.now() / 1000) - 2 * 365 * 86400}
            order by random() limit 1`);
      const r = rows[0];
      const why = kind === "saved" ? "Saved on Foursquare and still waiting for you" : r ? `You loved it, last there in ${new Date(r.last * 1000).getUTCFullYear()}` : "";
      return { pool: kind, why, place: r ? { name: r.name, title: r.category ?? "", cc: r.cc, country: countryName(r.cc), lat: r.lat, lng: r.lng,
        city: r.city, image: null, venue_id: r.id } : null };
    }));
  });

  // higher or lower
  app.post(`${P}/hl/start`, async (c) => {
    const out = await g.hlStart(me(c)?.id ?? null);
    if (!out) throw new HTTPException(503, { message: "The places are still loading. Try again in a minute." });
    return c.json(out);
  });
  app.post(`${P}/hl/answer`, async (c) => {
    const b = await body(c);
    if (b.pick !== "more" && b.pick !== "less") throw new HTTPException(400, { message: "pick is more or less" });
    const out = await g.hlAnswer(String(b.id ?? ""), me(c)?.id ?? null, b.pick);
    if (!out) throw new HTTPException(404, { message: "That run is over. Start a new one." });
    return c.json(out);
  });

  // boards
  app.get(`${P}/boards`, async (c) => {
    const game = (c.req.query("game") ?? "guess") as g.Game, span = (c.req.query("span") ?? "day") as "day" | "week" | "all";
    if (!g.GAMES.includes(game) || !["day", "week", "all"].includes(span)) throw new HTTPException(400, { message: "Unknown board" });
    return c.json(await g.board(game, span, shared(c) ? null : me(c)?.id));
  });

  // live rooms (members)
  app.get(`${P}/lobby`, async (c) => c.json(await g.lobby(need(c).id)));
  app.post(`${P}/rooms`, async (c) => {
    const u = need(c), b = await body(c);
    const code = await g.createRoom(u.id, { rounds: Number(b.rounds) || undefined, seconds: Number(b.seconds) || undefined });
    if (code === "paused") throw new HTTPException(503, { message: "Live races are paused for now to keep costs down. Daily games and challenges still work." });
    if (!code) throw new HTTPException(503, { message: "Couldn't set up the rounds. Try again in a minute." });
    return c.json({ code });
  });
  app.get(`${P}/rooms/:code`, async (c) => {
    const u = need(c), code = codeOf(c);
    const v = await g.roomView(code, u.id);
    if (!v) throw new HTTPException(404, { message: "No such room" });
    if (!v.players.some((p) => p.you)) {   // not in it yet: the room's name and size only, until you join
      return c.json({ code, state: v.state, joined: false, players: v.players.length, rounds: v.rounds });
    }
    return c.json({ ...v, joined: true });
  });
  app.post(`${P}/rooms/:code/join`, async (c) => {
    const r = await g.joinRoom(codeOf(c), need(c).id);
    if (r === "missing") throw new HTTPException(404, { message: "No such room" });
    if (r === "over") throw new HTTPException(409, { message: "That race is over." });
    if (r === "full") throw new HTTPException(409, { message: "That room is full (20 players)." });
    return c.json({ ok: true });
  });
  app.post(`${P}/rooms/:code/start`, async (c) => {
    if (!(await g.startRoom(codeOf(c), need(c).id))) throw new HTTPException(409, { message: "Only the host can start, once." });
    return c.json({ ok: true });
  });
  app.post(`${P}/rooms/:code/answer`, async (c) => {
    const u = need(c), { lat, lng } = coord(await body(c));
    const r = await g.answerRoom(codeOf(c), u.id, lat, lng);
    if (!r.ok) throw new HTTPException(409, { message: r.reason });
    // nobody reads a photo and finds the place on a globe in under half a second
    if (r.ms < 500) await security.suspicious(c.get("ip"), u.id, c.req.path, `answered ${r.ms} ms after the round opened`);
    const { ms: _ms, ...out } = r;
    return c.json(out);
  });
  app.post(`${P}/rooms/:code/invite`, async (c) => {
    const u = need(c), b = await body(c);
    if (!(await g.invite(codeOf(c), u.id, String(b.to ?? "")))) throw new HTTPException(400, { message: "Couldn't invite them." });
    return c.json({ ok: true });
  });
  return app;
}
