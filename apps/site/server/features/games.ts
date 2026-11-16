/**
 * Games: Spin the globe, Place of the day, Guess where (pin the place, scored by distance), Higher or lower.
 * Rounds come from the shared reference places (wonders, parks, UNESCO, open-data sets). Daily rounds are fixed the
 * first time anyone asks, so everyone plays the same ones; answers stay on the server until a guess is in.
 * Live race rooms are plain rows polled every ~2 s: a room moves question → reveal → next question when everyone has
 * answered or time is up, decided by whichever request notices first (a conditional UPDATE, so only one wins).
 */
import { sql } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { db, queryOne, queryRows } from "../db/client.js";
import { WIKIDATA_SPARQL, USER_AGENT } from "../env.js";
import { countries, countryName, km } from "../geo/taxonomy.js";
import { communityCached } from "./cache.js";
import { effectsNow } from "./costs.js";
import { COLLECTIONS, ensureCurated } from "./collections.js";
import { CONTINENTS } from "./journeys.js";

const UA = USER_AGENT;   // Wikimedia and OpenStreetMap ask for a descriptive agent with a contact
export const GAMES = ["guess", "potd", "hl"] as const;
export type Game = (typeof GAMES)[number];
const ROUNDS = 5;
const MAX = 5000;

// ------------------------------------------------------------------------------------------------ helpers ---
export const today = (d = new Date()) => d.toISOString().slice(0, 10);
const addDays = (day: string, n: number) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return today(d); };
const nowMs = () => Date.now();
export const token = (n = 9) => randomBytes(n).toString("base64url");
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const roomCode = () => Array.from(randomBytes(5), (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");

/** Small seeded generator (mulberry32 over an FNV-1a hash) so a seed always gives the same picks. */
function rng(seed: string) {
  let h = 2166136261;
  for (const ch of seed) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  let a = h >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Points for a guess: 5000 on the spot, about half at 1,000 km, near nothing beyond 8,000 km. */
const points = (dkm: number) => Math.max(0, Math.round(MAX * Math.exp(-dkm / 1450)));
/** Compass bearing from a guess to the answer, as an arrow-friendly label. */
function bearing(aLat: number, aLng: number, bLat: number, bLng: number) {
  const p = Math.PI / 180, y = Math.sin((bLng - aLng) * p) * Math.cos(bLat * p);
  const x = Math.cos(aLat * p) * Math.sin(bLat * p) - Math.sin(aLat * p) * Math.cos(bLat * p) * Math.cos((bLng - aLng) * p);
  const deg = (Math.atan2(y, x) / p + 360) % 360;
  return { deg: Math.round(deg), dir: ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(deg / 45) % 8] };
}
const continentOf = (cc?: string | null) => CONTINENTS[(countries()[cc ?? ""] as any)?.continentcode ?? ""] ?? null;

// --------------------------------------------------------------------------------------------- the places ---
export type Place = { k: string; collection: string; id: string; title: string; section: string; name: string; cc: string | null;
  lat: number; lng: number; weight: number; v: number | null };

const TITLES = new Map(COLLECTIONS.map((c) => [c.key, c]));

/** Every reference place, deduplicated, with how well known it is (Wikipedia editions; curated picks count as famous). */
async function pool(): Promise<Place[]> {
  const got = await communityCached("games:pool", async () => {
    // a brand-new site, before anyone has synced, still has the curated wonders to play with
    await db().transaction((tx) => ensureCurated(tx));
    const rows = await queryRows(db(), sql`select collection, id, source, name, cc, lat, lng, meta from sites
      where collection <> 'us_state_parks' and collection <> 'off_path'`);
    const seen = new Set<string>(), out: Place[] = [];
    for (const r of rows.sort((a, b) => (b.meta?.links ?? 0) - (a.meta?.links ?? 0))) {
      const key = `${String(r.name).toLowerCase()}|${Math.round(r.lat * 10)}|${Math.round(r.lng * 10)}`;
      if (seen.has(key) || !r.name) continue;
      seen.add(key);
      const c = TITLES.get(r.collection);
      const weight = r.source === "curated" ? 40 - Math.min(30, (r.meta?.rank ?? 30) / 3) : Number(r.meta?.links ?? 0);
      out.push({ k: `${r.collection}:${r.id}`, collection: r.collection, id: r.id, title: c?.title ?? r.collection, section: c?.section ?? "wonders",
        name: r.name, cc: r.cc ?? null, lat: Number(r.lat), lng: Number(r.lng), weight, v: r.meta?.v ?? null });
    }
    return out;
  }, 900);
  return got;
}
const famous = (p: Place) => p.weight >= 10;

/** Pick n places, weighted by fame, at most one per country where possible. */
function pick(places: Place[], n: number, rand: () => number, filter: (p: Place) => boolean = famous): Place[] {
  let cands = places.filter(filter);
  if (cands.length < n) cands = places.filter((p) => p.weight > 0).length >= n ? places.filter((p) => p.weight > 0) : places;
  const out: Place[] = [], ccs = new Set<string>();
  for (let tries = 0; out.length < n && tries < 400 && cands.length; tries++) {
    const total = cands.reduce((a, p) => a + Math.sqrt(p.weight + 1), 0);
    let r = rand() * total, i = 0;
    for (; i < cands.length - 1; i++) { r -= Math.sqrt(cands[i].weight + 1); if (r <= 0) break; }
    const p = cands[i];
    if (p.cc && ccs.has(p.cc) && tries < 200) continue;
    out.push(p); if (p.cc) ccs.add(p.cc);
    cands = cands.filter((x) => x !== p);
  }
  return out;
}

/** Wikimedia Commons photos (Wikidata P18), looked up once per place and remembered ("" = none). */
async function images(places: Place[]): Promise<Map<string, string>> {
  const qids = [...new Set(places.map((p) => p.id).filter((id) => /^Q\d+$/.test(id)))];
  const out = new Map<string, string>();
  if (!qids.length) return out;
  const have = await queryRows(db(), sql`select qid, url from site_images where qid = any(${sql.param(qids)})`);
  for (const h of have) out.set(h.qid, h.url);
  const missing = qids.filter((q) => !out.has(q));
  if (missing.length && effectsNow().paidExtras) {   // low-cost mode: only photos already looked up
    try {
      const q = `SELECT ?item ?img WHERE { VALUES ?item { ${missing.map((m) => `wd:${m}`).join(" ")} } ?item wdt:P18 ?img }`;
      const res = await fetch(`${WIKIDATA_SPARQL()}?format=json&query=${encodeURIComponent(q)}`,
        { signal: AbortSignal.timeout(6000), headers: { "User-Agent": UA, Accept: "application/sparql-results+json" } });
      if (res.ok) {
        const found = new Map<string, string>();
        for (const b of ((await res.json()) as any)?.results?.bindings ?? []) {
          const id = String(b.item?.value ?? "").split("/").pop()!, img = String(b.img?.value ?? "");
          if (id && /^https?:\/\/commons\.wikimedia\.org\//.test(img) && !found.has(id)) found.set(id, img.replace(/^http:/, "https:"));
        }
        const rows = missing.map((m) => ({ qid: m, url: found.get(m) ?? "", at: Math.floor(nowMs() / 1000) }));
        await db().execute(sql`insert into site_images(qid, url, at) select qid, url, at from json_to_recordset(${JSON.stringify(rows)}::json)
          as x(qid text, url text, at bigint) on conflict (qid) do update set url = excluded.url, at = excluded.at`);
        for (const r of rows) out.set(r.qid, r.url);
      }
    } catch { /* no photos this time: the rounds fall back to the place's name */ }
  }
  return out;
}
const sized = (url?: string | null, w = 960) => (url ? `${url}${url.includes("?") ? "&" : "?"}width=${w}` : null);

export type Round = { k: string; name: string; title: string; cc: string | null; country: string; continent: string | null;
  lat: number; lng: number; image: string | null };

/** n rounds of Guess where, with photos where Wikimedia has one. */
export async function makeRounds(seed: string, n = ROUNDS): Promise<Round[]> {
  const ps = pick(await pool(), n, rng(seed));
  const img = await images(ps);
  return ps.map((p) => ({ k: p.k, name: p.name, title: p.title, cc: p.cc, country: countryName(p.cc), continent: continentOf(p.cc),
    lat: p.lat, lng: p.lng, image: sized(img.get(p.id) || null) }));
}

/** What a player sees before guessing: the photo (or, without one, the name), the collection and the continent. */
export const publicRound = (r: Round, i: number) => ({ i, image: r.image, name: r.image ? null : r.name, title: r.title, continent: r.continent });
const answerOf = (r: Round) => ({ name: r.name, title: r.title, country: r.country, cc: r.cc, lat: r.lat, lng: r.lng, image: r.image, k: r.k });

/** Score a guess against a round. `timeLeft` (0–1) adds a speed bonus in live rooms. */
export function grade(r: Round, lat: number, lng: number, timeLeft?: number) {
  const d = km(lat, lng, r.lat, r.lng);
  const base = points(d);
  const score = timeLeft == null ? base : Math.round(base * (0.8 + 0.2 * Math.max(0, Math.min(1, timeLeft))));
  return { km: Math.round(d), score, ...bearing(lat, lng, r.lat, r.lng), answer: answerOf(r) };
}

// ------------------------------------------------------------------------------------------ daily rounds ---
/** Today's rounds of a daily game: fixed the first time anyone asks. */
export async function daily(game: "guess" | "potd", day = today()): Promise<Round[]> {
  const got = await queryOne(db(), sql`select rounds from game_days where day = ${day} and game = ${game}`);
  if (got?.rounds?.length) return got.rounds;
  const rounds = await makeRounds(`${game}:${day}`, game === "potd" ? 1 : ROUNDS);
  if (!rounds.length) return [];
  await db().execute(sql`insert into game_days(day, game, rounds) values (${day}, ${game}, ${JSON.stringify(rounds)}::jsonb) on conflict do nothing`);
  return (await queryOne(db(), sql`select rounds from game_days where day = ${day} and game = ${game}`))?.rounds ?? rounds;
}

/** A play's state: guesses so far (kept for members and for practice games; anonymous daily play is stateless). */
type Guess = { i: number; lat: number; lng: number; km: number; score: number };
export async function runState(id: string): Promise<any | null> {
  return (await queryOne(db(), sql`select state from game_runs where id = ${id}`))?.state ?? null;
}
export async function saveRun(id: string, uid: string | null, game: string, state: any) {
  await db().execute(sql`insert into game_runs(id, user_id, game, state, at) values (${id}, ${uid}, ${game}, ${JSON.stringify(state)}::jsonb, ${Math.floor(nowMs() / 1000)})
    on conflict (id) do update set state = excluded.state, at = excluded.at`);
}
/** Old runs go after two days (daily state is only needed on its day; scores live in game_scores). */
export const sweepRuns = () => db().execute(sql`delete from game_runs where at < ${Math.floor(nowMs() / 1000) - 2 * 86400}`);

/** Record a guess in a set of rounds; a round already guessed keeps its first answer. Returns the graded guess and progress. */
export function addGuess(rounds: Round[], guesses: Guess[], i: number, lat: number, lng: number) {
  const prev = guesses.find((g) => g.i === i);
  const r = rounds[i];
  if (prev) return { ...grade(r, prev.lat, prev.lng), score: prev.score, repeat: true, guesses };
  const g = grade(r, lat, lng);
  const next = [...guesses, { i, lat, lng, km: g.km, score: g.score }];
  return { ...g, repeat: false, guesses: next };
}
export const total = (gs: Guess[]) => gs.reduce((a, g) => a + g.score, 0);

/** A member's finished daily game (the first finished play counts) or a better higher-or-lower run today. */
export async function record(uid: string, game: Game, day: string, score: number, detail: any) {
  const at = Math.floor(nowMs() / 1000);
  if (game === "hl")
    await db().execute(sql`insert into game_scores(user_id, game, day, score, detail, at) values (${uid}, 'hl', ${day}, ${score}, ${JSON.stringify(detail)}::jsonb, ${at})
      on conflict (user_id, game, day) do update set score = excluded.score, detail = excluded.detail, at = excluded.at where game_scores.score < excluded.score`);
  else await db().execute(sql`insert into game_scores(user_id, game, day, score, detail, at) values (${uid}, ${game}, ${day}, ${score}, ${JSON.stringify(detail)}::jsonb, ${at})
      on conflict do nothing`);
}

/** Consecutive days (ending today or yesterday) with a Place of the day played. */
export async function streak(uid: string): Promise<number> {
  const days = new Set((await queryRows(db(), sql`select day from game_scores where user_id = ${uid} and game = 'potd' and day >= ${addDays(today(), -400)}`)).map((r) => r.day));
  let d = days.has(today()) ? today() : addDays(today(), -1), n = 0;
  while (days.has(d)) { n++; d = addDays(d, -1); }
  return n;
}

// -------------------------------------------------------------------------------------------- the boards ---
const APPROVED = sql`u.role in ('admin', 'member') and coalesce(u.banned, false) = false`;
/** Today, this week (last 7 days, summed) or all time (summed; best run for higher or lower). Private explorers stay anonymous. */
export async function board(game: Game, span: "day" | "week" | "all", uid?: string | null) {
  const from = span === "day" ? today() : span === "week" ? addDays(today(), -6) : "0000-00-00";
  const agg = game === "hl" && span !== "day" ? sql`max(s.score)` : sql`sum(s.score)`;
  const rows = await queryRows(db(), sql`select s.user_id, ${agg}::int score, count(*)::int plays, u.handle, u.name, u.image, u.is_public
    from game_scores s join "user" u on u.id = s.user_id where s.game = ${game} and s.day >= ${from} and ${APPROVED}
    group by s.user_id, u.handle, u.name, u.image, u.is_public order by score desc, max(s.at) asc limit 200`);
  const shown = (r: any, i: number) => ({ rank: i + 1, score: r.score, plays: r.plays, you: r.user_id === uid,
    ...(r.is_public ? { handle: r.handle, name: r.name, photo: r.image } : { handle: null, name: "An explorer", photo: null }) });
  const all = rows.map(shown);
  return { game, span, rows: all.slice(0, 30), you: all.find((r) => r.you) ?? null, players: all.length };
}

// ------------------------------------------------------------------------------------------ Spin the globe ---
export const SPIN_POOLS = ["world", "wonders", "tastes", "unseen", "saved", "loved"] as const;
/** A random reference place (any, a wonder, a taste), weighted by fame unless `anywhere`. */
export async function spinShared(kind: "world" | "wonders" | "tastes", exclude?: Set<string>) {
  const ps = (await pool()).filter((p) => (kind === "world" || p.section === kind) && !exclude?.has(p.k));
  const [p] = pick(ps, 1, Math.random, kind === "world" ? () => true : famous);
  if (!p) return null;
  const img = await images([p]);
  return { name: p.name, title: p.title, cc: p.cc, country: countryName(p.cc), continent: continentOf(p.cc), lat: p.lat, lng: p.lng,
    image: sized(img.get(p.id) || null, 720), k: p.k };
}

// --------------------------------------------------------------------------------------- Higher or lower ---
type HlKind = { kind: string; ask: string; more: string; less: string; fmt: (v: number) => string };
const nf = new Intl.NumberFormat("en");
function kinds(): (HlKind & { sets?: string[]; val: (p: Place) => number | null })[] {
  const set = (key: string, ask: string, more: string, less: string, fmt: (v: number) => string) =>
    ({ kind: key, ask, more, less, fmt, sets: [key], val: (p: Place) => (p.collection === key && p.v != null ? Number(p.v) : null) });
  return [
    set("skylines", "Is it taller or shorter?", "Taller", "Shorter", (v) => `${nf.format(Math.round(v))} m tall`),
    set("visited_museums", "More or fewer visitors a year?", "More", "Fewer", (v) => `${nf.format(Math.round(v))} visitors a year`),
    set("stadiums", "More or fewer seats?", "More", "Fewer", (v) => `${nf.format(Math.round(v))} seats`),
    set("oldest_venues", "Founded earlier or later?", "Later", "Earlier", (v) => `founded in ${Math.round(v)}`),
    { kind: "north", ask: "Farther north or farther south?", more: "North", less: "South", val: (p) => p.lat,
      fmt: (v) => `${Math.abs(v).toFixed(1)}° ${v >= 0 ? "N" : "S"}` },
    { kind: "east", ask: "Farther east or farther west?", more: "East", less: "West", val: (p) => p.lng,
      fmt: (v) => `${Math.abs(v).toFixed(1)}° ${v >= 0 ? "E" : "W"}` },
    { kind: "fame", ask: "On more or fewer Wikipedias?", more: "More", less: "Fewer", val: (p) => (/^Q\d+$/.test(p.id) && p.weight > 0 ? p.weight : null),
      fmt: (v) => `in ${nf.format(v)} Wikipedia languages` },
  ];
}
/** A fresh pair for a run: same kind of question, two places with different values. */
async function hlPair(prevB?: string, kindName?: string) {
  const ps = await pool(), ks = kinds();
  const usable = ks.map((k) => ({ k, items: ps.filter((p) => k.val(p) != null && famous(p)) })).filter((x) => x.items.length >= 6);
  const choice = (kindName && usable.find((x) => x.k.kind === kindName)) || usable[Math.floor(Math.random() * usable.length)];
  if (!choice) return null;
  const items = choice.items;
  const a = (prevB && items.find((p) => p.k === prevB)) || items[Math.floor(Math.random() * items.length)];
  let b = a;
  for (let t = 0; t < 50 && (b.k === a.k || choice.k.val(b) === choice.k.val(a)); t++) b = items[Math.floor(Math.random() * items.length)];
  if (b.k === a.k) return null;
  return { kind: choice.k.kind, a: a.k, b: b.k };
}
async function hlView(state: any) {
  const ps = new Map((await pool()).map((p) => [p.k, p]));
  const k = kinds().find((x) => x.kind === state.kind)!;
  const a = ps.get(state.a)!, b = ps.get(state.b)!;
  const img = await images([a, b]);
  const card = (p: Place, reveal: boolean) => ({ name: p.name, title: p.title, country: countryName(p.cc), cc: p.cc,
    image: sized(img.get(p.id) || null, 640), value: reveal ? k.fmt(k.val(p)!) : null });
  return { ask: k.ask, more: k.more, less: k.less, a: card(a, true), b: card(b, false), streak: state.streak };
}
/** Start a run of higher or lower (a new kind of question every 5 in a row, to keep it fresh). */
export async function hlStart(uid: string | null) {
  void sweepRuns().catch(() => {});
  const p = await hlPair();
  if (!p) return null;
  const id = token(), state = { ...p, streak: 0, over: false };
  await saveRun(id, uid, "hl", state);
  return { id, ...(await hlView(state)) };
}
export async function hlAnswer(id: string, uid: string | null, pick: "more" | "less") {
  const state = await runState(id);
  if (!state || state.over) return null;
  const ps = new Map((await pool()).map((p) => [p.k, p]));
  const k = kinds().find((x) => x.kind === state.kind)!;
  const va = k.val(ps.get(state.a)!)!, vb = k.val(ps.get(state.b)!)!;
  const truth = vb === va ? pick : vb > va ? "more" : "less";
  const right = pick === truth;
  const revealed = { name: ps.get(state.b)!.name, value: k.fmt(vb) };
  if (!right) {
    await saveRun(id, uid, "hl", { ...state, over: true });
    if (uid && state.streak > 0) await record(uid, "hl", today(), state.streak, { kind: state.kind });
    return { right, revealed, streak: state.streak, over: true };
  }
  const streak = state.streak + 1;
  const next = await hlPair(state.b, streak % 5 === 0 ? undefined : state.kind) ?? await hlPair();
  if (!next) { await saveRun(id, uid, "hl", { ...state, streak, over: true }); if (uid) await record(uid, "hl", today(), streak, {}); return { right, revealed, streak, over: true }; }
  const ns = { ...next, streak, over: false };
  await saveRun(id, uid, "hl", ns);
  if (uid && streak % 5 === 0) await record(uid, "hl", today(), streak, { kind: state.kind });   // banked as you go
  return { right, revealed, streak, over: false, next: await hlView(ns) };
}

// ------------------------------------------------------------------------------------------- live rooms ---
const REVEAL_MS = 6000;
const ROOM_SECONDS = [20, 30, 45, 60] as const;

/** Bring a room's phase up to date (question → reveal → next question → done), at most one winner per step. */
async function advance(code: string) {
  for (let step = 0; step < 3; step++) {
    const r = await queryOne(db(), sql`select state, round, round_at, round_ms, jsonb_array_length(rounds) n from game_rooms where code = ${code}`);
    if (!r) return;
    const now = nowMs();
    if (r.state === "question") {
      const left = await queryOne(db(), sql`select count(*) filter (where not (answers ? ${String(r.round)}))::int waiting, count(*)::int n
        from game_players where code = ${code}`);
      if (now < Number(r.round_at) + r.round_ms && left.waiting > 0) return;
      await db().execute(sql`update game_rooms set state = 'reveal', round_at = ${now} where code = ${code} and state = 'question' and round = ${r.round}`);
    } else if (r.state === "reveal") {
      if (now < Number(r.round_at) + REVEAL_MS) return;
      const last = r.round + 1 >= r.n;
      await db().execute(sql`update game_rooms set state = ${last ? "done" : "question"}, round = ${last ? r.round : r.round + 1}, round_at = ${now}
        where code = ${code} and state = 'reveal' and round = ${r.round}`);
    } else return;
  }
}
async function touch(uid: string, room: string | null) {
  await db().execute(sql`insert into game_presence(user_id, at, room) values (${uid}, ${Math.floor(nowMs() / 1000)}, ${room})
    on conflict (user_id) do update set at = excluded.at, room = excluded.room`);
}
export async function createRoom(uid: string, opts: { rounds?: number; seconds?: number }) {
  if (!effectsNow().rooms) return "paused" as const;
  const n = Math.min(10, Math.max(3, Math.round(opts.rounds ?? ROUNDS)));
  const seconds = opts.seconds != null && (ROOM_SECONDS as readonly number[]).includes(opts.seconds) ? opts.seconds : 30;
  const rounds = await makeRounds(`room:${token()}`, n);
  if (rounds.length < 3) return null;
  // old rooms (a day) go; their players and invites cascade
  await db().execute(sql`delete from game_rooms where created_at < ${nowMs() - 86400_000}`);
  for (let t = 0; t < 5; t++) {
    const code = roomCode();
    const ok = await db().execute(sql`insert into game_rooms(code, host_id, game, rounds, state, round, round_ms, created_at)
      values (${code}, ${uid}, 'guess', ${JSON.stringify(rounds)}::jsonb, 'lobby', 0, ${seconds * 1000}, ${nowMs()}) on conflict do nothing`);
    if (ok.rowCount) { await joinRoom(code, uid); return code; }
  }
  return null;
}
export async function joinRoom(code: string, uid: string) {
  const r = await queryOne(db(), sql`select state from game_rooms where code = ${code}`);
  if (!r) return "missing" as const;
  const inRoom = await queryOne(db(), sql`select 1 from game_players where code = ${code} and user_id = ${uid}`);
  if (!inRoom && r.state === "done") return "over" as const;
  if (!inRoom && (await queryOne(db(), sql`select count(*)::int n from game_players where code = ${code}`)).n >= 20) return "full" as const;
  await db().execute(sql`insert into game_players(code, user_id, joined_at, seen_at) values (${code}, ${uid}, ${nowMs()}, ${nowMs()}) on conflict do nothing`);
  await db().execute(sql`delete from game_invites where code = ${code} and to_id = ${uid}`);
  await touch(uid, code);
  return "ok" as const;
}
export async function startRoom(code: string, uid: string) {
  const res = await db().execute(sql`update game_rooms set state = 'question', round = 0, round_at = ${nowMs()}
    where code = ${code} and host_id = ${uid} and state = 'lobby'`);
  return (res.rowCount ?? 0) > 0;
}
export async function answerRoom(code: string, uid: string, lat: number, lng: number) {
  await advance(code);
  const r = await queryOne(db(), sql`select state, round, round_at, round_ms, rounds from game_rooms where code = ${code}`);
  if (!r || r.state !== "question") return { ok: false as const, reason: "Not taking answers right now." };
  const p = await queryOne(db(), sql`select answers from game_players where code = ${code} and user_id = ${uid}`);
  if (!p) return { ok: false as const, reason: "Join the room first." };
  if (p.answers?.[String(r.round)]) return { ok: false as const, reason: "Already answered." };
  const left = (Number(r.round_at) + r.round_ms - nowMs()) / r.round_ms;
  const g = grade(r.rounds[r.round], lat, lng, left);
  await db().execute(sql`update game_players set answers = answers || jsonb_build_object(${String(r.round)}::text,
      ${JSON.stringify({ lat, lng, km: g.km, score: g.score })}::jsonb), score = score + ${g.score}, seen_at = ${nowMs()}
    where code = ${code} and user_id = ${uid} and not (answers ? ${String(r.round)})`);
  await advance(code);
  return { ok: true as const, km: g.km, score: g.score, ms: nowMs() - Number(r.round_at) };
}
/** The room as one player sees it: answers of the current round only once it's revealed. */
export async function roomView(code: string, uid: string) {
  await advance(code);
  const r = await queryOne(db(), sql`select code, host_id, state, round, round_at, round_ms, rounds, created_at from game_rooms where code = ${code}`);
  if (!r) return null;
  await db().execute(sql`update game_players set seen_at = ${nowMs()} where code = ${code} and user_id = ${uid}`);
  await touch(uid, code);
  const ps = await queryRows(db(), sql`select p.user_id, p.score, p.answers, p.seen_at, u.name, u.handle, u.image, u.is_public
    from game_players p join "user" u on u.id = p.user_id where p.code = ${code} order by p.score desc, p.joined_at`);
  const showAnswers = r.state === "reveal" || r.state === "done";
  const key = String(r.round);
  const now = nowMs();
  return {
    code: r.code, state: r.state, round: r.round, rounds: r.rounds.length, host: r.host_id === uid, now,
    deadline: r.state === "question" ? Number(r.round_at) + r.round_ms : r.state === "reveal" ? Number(r.round_at) + REVEAL_MS : null,
    seconds: r.round_ms / 1000,
    question: r.state === "question" || r.state === "reveal" ? publicRound(r.rounds[r.round], r.round) : null,
    answer: showAnswers && r.state !== "done" ? answerOf(r.rounds[r.round]) : null,
    results: r.state === "done" ? r.rounds.map(answerOf) : null,
    players: ps.map((p, i) => ({ rank: i + 1, id: p.user_id, you: p.user_id === uid, name: p.name ?? p.handle ?? "Explorer", photo: p.image,
      handle: p.is_public ? p.handle : null, score: p.score, answered: Boolean(p.answers?.[key]), online: now - Number(p.seen_at) < 15_000,
      guess: showAnswers && r.state !== "done" ? p.answers?.[key] ?? null : null })),
  };
}
/** Public explorers with the games open in the last minute (you can race them), and invites waiting for you. */
export async function lobby(uid: string) {
  await touch(uid, null);
  const since = Math.floor(nowMs() / 1000) - 60;
  const live = await queryRows(db(), sql`select u.id, u.name, u.handle, u.image, gp.room from game_presence gp join "user" u on u.id = gp.user_id
    where gp.at >= ${since} and gp.user_id <> ${uid} and u.is_public = true and ${APPROVED} order by gp.at desc limit 30`);
  const invites = await queryRows(db(), sql`select i.code, i.at, u.name, u.handle, u.image, r.state from game_invites i
    join "user" u on u.id = i.from_id join game_rooms r on r.code = i.code
    where i.to_id = ${uid} and i.at >= ${nowMs() - 15 * 60_000} and r.state <> 'done' order by i.at desc`);
  const mine = await queryRows(db(), sql`select r.code, r.state, r.round, jsonb_array_length(r.rounds) n, (r.host_id = ${uid}) host,
      (select count(*)::int from game_players x where x.code = r.code) players
    from game_players p join game_rooms r on r.code = p.code where p.user_id = ${uid} and r.state <> 'done'
      and r.created_at >= ${nowMs() - 6 * 3600_000} order by r.created_at desc limit 5`);
  return { live: live.map((l) => ({ id: l.id, name: l.name ?? l.handle, handle: l.handle, photo: l.image, playing: Boolean(l.room) })),
    invites: invites.map((i) => ({ code: i.code, from: i.name ?? i.handle, photo: i.image, state: i.state })), rooms: mine };
}
export async function invite(code: string, from: string, to: string) {
  const ok = await queryOne(db(), sql`select 1 from game_players where code = ${code} and user_id = ${from}`);
  const target = await queryOne(db(), sql`select 1 from "user" u where u.id = ${to} and u.is_public = true and ${APPROVED}`);
  if (!ok || !target || from === to) return false;
  await db().execute(sql`insert into game_invites(code, to_id, from_id, at) values (${code}, ${to}, ${from}, ${nowMs()})
    on conflict (code, to_id) do update set at = excluded.at`);
  return true;
}

// ------------------------------------------------------------------------------------------- challenges ---
/** Turn a finished practice or daily game into a challenge link: the same rounds, your score to beat. */
export async function createChallenge(uid: string, rounds: Round[], score: number, detail: any) {
  const id = token(8);
  await db().execute(sql`insert into game_challenges(id, from_id, game, rounds, score, detail, created_at)
    values (${id}, ${uid}, 'guess', ${JSON.stringify(rounds)}::jsonb, ${score}, ${JSON.stringify(detail)}::jsonb, ${Math.floor(nowMs() / 1000)})`);
  return id;
}
export async function challenge(id: string) {
  return queryOne(db(), sql`select c.id, c.from_id, c.rounds, c.score, c.created_at, u.name, u.handle, u.image, u.is_public
    from game_challenges c join "user" u on u.id = c.from_id where c.id = ${id}`);
}
export async function challengePlays(id: string) {
  return (await queryRows(db(), sql`select p.score, p.at, u.name, u.handle, u.image, u.is_public from game_challenge_plays p
    join "user" u on u.id = p.user_id where p.id = ${id} order by p.score desc limit 50`))
    .map((p) => ({ score: p.score, name: p.is_public ? p.name ?? p.handle : "An explorer", photo: p.is_public ? p.image : null, handle: p.is_public ? p.handle : null }));
}
export async function recordChallenge(id: string, uid: string, score: number, detail: any) {
  await db().execute(sql`insert into game_challenge_plays(id, user_id, score, detail, at) values (${id}, ${uid}, ${score}, ${JSON.stringify(detail)}::jsonb, ${Math.floor(nowMs() / 1000)})
    on conflict do nothing`);
}
