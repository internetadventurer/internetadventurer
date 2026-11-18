/**
 * Progress: milestones, explorer levels and badges, to make every new place feel like a step forward.
 *
 * Like a trail passport: each milestone is a stamp (first country, ten countries, a whole region), each stamp and badge
 * tier earns experience, and experience climbs the explorer levels from Local explorer to Legend. A member always sees
 * their own progress; the community sees a member's level and badges only if they opt in (user.show_level).
 */
import { sql } from "drizzle-orm";
import { db, queryOne, queryRows } from "../db/client.js";
import { APPROVED } from "../auth.js";
import { communityCached } from "./cache.js";
import * as badges from "./badges.js";

/** Whole regions: every country in a well-known group. */
const GROUPS: { id: string; label: string; cc: string[] }[] = [
  { id: "scandinavia", label: "Scandinavia", cc: ["DK", "NO", "SE"] },
  { id: "nordics", label: "The Nordics", cc: ["DK", "NO", "SE", "FI", "IS"] },
  { id: "benelux", label: "Benelux", cc: ["BE", "NL", "LU"] },
  { id: "british-isles", label: "The British Isles", cc: ["GB", "IE"] },
  { id: "iberia", label: "Iberia", cc: ["ES", "PT", "AD"] },
  { id: "dach", label: "The Alps (DACH)", cc: ["DE", "AT", "CH", "LI"] },
  { id: "baltics", label: "The Baltics", cc: ["EE", "LV", "LT"] },
  { id: "balkans", label: "The Balkans", cc: ["SI", "HR", "BA", "RS", "ME", "MK", "AL", "XK", "BG"] },
  { id: "caucasus", label: "The Caucasus", cc: ["GE", "AM", "AZ"] },
  { id: "central-america", label: "Central America", cc: ["BZ", "GT", "SV", "HN", "NI", "CR", "PA"] },
  { id: "southern-cone", label: "The Southern Cone", cc: ["AR", "CL", "UY", "PY"] },
  { id: "north-america", label: "North America", cc: ["US", "CA", "MX"] },
  { id: "anz", label: "Australia and New Zealand", cc: ["AU", "NZ"] },
  { id: "indochina", label: "Mainland Southeast Asia", cc: ["TH", "VN", "LA", "KH", "MM"] },
  { id: "east-asia", label: "East Asia", cc: ["CN", "JP", "KR", "TW", "MN"] },
  { id: "maghreb", label: "The Maghreb", cc: ["MA", "DZ", "TN", "LY", "MR"] },
  { id: "gulf", label: "The Gulf", cc: ["AE", "BH", "KW", "OM", "QA", "SA"] },
];

type Milestone = { id: string; group: string; label: string; xp: number; done: boolean; progress?: [number, number] };
const LEVELS: { name: string; xp: number; pitch: string }[] = [
  { name: "Local explorer", xp: 0, pitch: "Every adventure starts close to home." },
  { name: "Day tripper", xp: 40, pitch: "You go and see for yourself." },
  { name: "Weekend wanderer", xp: 120, pitch: "Weekends are for somewhere new." },
  { name: "Regional roamer", xp: 260, pitch: "You know your corner of the world." },
  { name: "Continental voyager", xp: 450, pitch: "Borders are just lines on your map." },
  { name: "Global explorer", xp: 700, pitch: "The world is your neighbourhood." },
  { name: "World traveller", xp: 1050, pitch: "Few have seen as much." },
  { name: "Elite explorer", xp: 1500, pitch: "Among the community's most travelled." },
  { name: "Legend", xp: 2100, pitch: "A life of adventure, written on the map." },
];
const TIER_XP = { bronze: 10, silver: 25, gold: 50, platinum: 100 } as const;

const step = (id: string, group: string, label: string, xp: number, have: number, need: number): Milestone =>
  ({ id, group, label, xp, done: have >= need, progress: [Math.min(have, need), need] });

/** A member's milestones, level and badges. */
export async function forMember(uid: string) {
  const [s, cc, b] = await Promise.all([
    queryOne<any>(db(), sql`select * from user_stats where user_id = ${uid}`),
    queryRows<{ cc: string }>(db(), sql`select cc from user_countries where user_id = ${uid}`),
    badges.forMember(uid),
  ]);
  const n = (k: string) => Number(s?.[k] ?? 0);
  const mine = new Set(cc.map((r) => r.cc));
  const milestones: Milestone[] = [
    step("first-checkin", "Firsts", "Your first place", 5, n("checkins"), 1),
    step("first-city", "Firsts", "Your first city", 5, n("cities"), 1),
    step("first-state", "Firsts", "Your first state or region", 5, n("regions"), 1),
    step("first-country", "Firsts", "Your first country", 10, n("countries"), 1),
    step("second-continent", "Firsts", "A second continent", 20, n("continents"), 2),
    ...[5, 10, 25, 50, 100].map((k) => step(`countries-${k}`, "Countries", `${k} countries`, k * 3, n("countries"), k)),
    step("all-countries", "Countries", "Every country in the world", 500, n("countries"), 195),
    step("all-continents", "Countries", "All seven continents", 150, n("continents"), 7),
    ...[10, 50, 100, 250].map((k) => step(`cities-${k}`, "Cities and regions", `${k} cities`, Math.round(k / 2), n("cities"), k)),
    ...[10, 25, 50].map((k) => step(`regions-${k}`, "Cities and regions", `${k} states and regions`, k, n("regions"), k)),
    ...GROUPS.map((g) => step(`whole-${g.id}`, "Whole regions", `All of ${g.label}`, 15 + 5 * g.cc.length,
      g.cc.filter((c) => mine.has(c)).length, g.cc.length)),
    step("first-park", "Nature", "Your first US national park", 10, n("us_parks"), 1),
    step("parks-10", "Nature", "10 US national parks", 40, n("us_parks"), 10),
    step("parks-all", "Nature", "All 63 US national parks", 300, n("us_parks"), 63),
    step("world-parks-10", "Nature", "10 national parks worldwide", 40, n("world_parks"), 10),
    step("first-unesco", "Heritage", "Your first UNESCO site", 10, n("unesco"), 1),
    step("unesco-25", "Heritage", "25 UNESCO sites", 60, n("unesco"), 25),
    step("first-wonder", "Heritage", "Your first wonder of the world", 20, n("wonders"), 1),
  ];
  const xp = milestones.filter((m) => m.done).reduce((a, m) => a + m.xp, 0)
    + b.badges.reduce((a, x) => a + (x.tier ? TIER_XP[x.tier] : 0), 0) + 15 * b.special.length;
  const li = LEVELS.reduce((i, l, j) => (xp >= l.xp ? j : i), 0);
  const next = LEVELS[li + 1] ?? null;
  // the nearest unfinished milestones, as encouragement
  const close = milestones.filter((m) => !m.done && m.progress)
    .sort((a, z) => (z.progress![0] / z.progress![1]) - (a.progress![0] / a.progress![1])).slice(0, 3)
    .map((m) => ({ id: m.id, label: m.label, need: m.progress![1] - m.progress![0], xp: m.xp }));
  return {
    level: { n: li + 1, name: LEVELS[li].name, pitch: LEVELS[li].pitch, xp, floor: LEVELS[li].xp,
      next: next ? { n: li + 2, name: next.name, xp: next.xp, need: next.xp - xp } : null },
    levels: LEVELS.map((l, i) => ({ n: i + 1, name: l.name, xp: l.xp })),
    milestones, close, badges: b.badges, special: b.special,
  };
}

/** What the community may see of a member who opted in: level and earned badges, no values. */
export async function publicShelf(uid: string) {
  const p = await forMember(uid);
  return { level: { n: p.level.n, name: p.level.name }, badges: p.badges.filter((x) => x.tier).map((x) => ({ id: x.id, label: x.label, tier: x.tier })),
    special: p.special.map((x) => ({ id: x.id, label: x.label })), milestones: p.milestones.filter((m) => m.done).length };
}

/** Explorer levels across members who opted in: how many at each level, and the public ones at the top. */
export async function community() {
  return communityCached("levels", async () => {
    const rows = await queryRows<{ id: string; handle: string; name: string; is_public: boolean }>(db(), sql`select "user".id, "user".handle, "user".name, "user".is_public
      from "user" join user_stats s on s.user_id = "user".id where ${APPROVED} and "user".show_level = true`);
    const all = await Promise.all(rows.map(async (r) => ({ r, p: await forMember(r.id) })));
    const counts = LEVELS.map((l, i) => ({ n: i + 1, name: l.name, members: all.filter((x) => x.p.level.n === i + 1).length }));
    const top = all.filter((x) => x.r.is_public).sort((a, z) => z.p.level.xp - a.p.level.xp).slice(0, 25)
      .map((x) => ({ handle: x.r.handle, name: x.r.name, level: x.p.level.n, title: x.p.level.name,
        badges: x.p.badges.filter((b) => b.tier).length }));
    return { members: all.length, levels: counts, top };
  }, 600);
}
