/**
 * Badges: our own accomplishments, earned from what you've done and how it compares with the community. They replace
 * Swarm stickers (retired). Every badge is computed from the shared stats tables (user_stats, user_cities, user_sites),
 * so a member only ever learns their own standing and the community's thresholds, never anyone else's numbers.
 *
 * Like belts in a dojo graded on a curve: bronze for the top half, silver the top quarter, gold the top tenth, platinum
 * the top one percent; until the community is big enough to grade on a curve, fixed milestones award the same belts.
 */
import { sql } from "drizzle-orm";
import { db, queryOne, queryRows } from "../db/client.js";
import { APPROVED } from "../auth.js";

type Tier = "bronze" | "silver" | "gold" | "platinum";
const TIERS: Tier[] = ["bronze", "silver", "gold", "platinum"];
/** Below this many members with a value, tiers come from milestones only (a curve over five people means nothing). */
const MIN_COMMUNITY = 10;

type Metric = { id: string; col: string; label: string; unit: string; blurb: string; milestones: [number, number, number, number] };
const METRICS: Metric[] = [
  { id: "globetrotter", col: "countries", label: "Globetrotter", unit: "countries", blurb: "Countries you've been to", milestones: [5, 15, 40, 80] },
  { id: "continental", col: "continents", label: "Continental", unit: "continents", blurb: "Continents you've set foot on", milestones: [2, 3, 5, 7] },
  { id: "city-collector", col: "cities", label: "City collector", unit: "cities", blurb: "Cities you've explored", milestones: [10, 50, 200, 600] },
  { id: "regionalist", col: "regions", label: "Regionalist", unit: "regions", blurb: "States and regions you've been to", milestones: [5, 25, 75, 200] },
  { id: "park-ranger", col: "us_parks", label: "Park ranger", unit: "US national parks", blurb: "US national parks you've visited", milestones: [3, 10, 30, 63] },
  { id: "wild-world", col: "world_parks", label: "Wild world", unit: "national parks", blurb: "National parks around the world", milestones: [3, 10, 30, 75] },
  { id: "heritage", col: "unesco", label: "Heritage hunter", unit: "UNESCO sites", blurb: "UNESCO World Heritage sites you've seen", milestones: [5, 20, 60, 150] },
  { id: "wonder", col: "wonders", label: "Wonder seeker", unit: "wonders", blurb: "Wonders of the world you've stood before", milestones: [1, 3, 7, 12] },
  { id: "distance", col: "km", label: "Long hauler", unit: "km", blurb: "The farthest reach of your travels", milestones: [5_000, 20_000, 50_000, 100_000] },
  { id: "devoted", col: "years", label: "Devoted", unit: "years", blurb: "Years you've been exploring", milestones: [2, 5, 10, 15] },
  { id: "streaker", col: "streak", label: "On a roll", unit: "days", blurb: "Your longest run of days out exploring", milestones: [7, 30, 100, 365] },
];
const COLS = new Set(METRICS.map((m) => m.col));

export type Badge = { id: string; label: string; blurb: string; unit: string; value: number; tier: Tier | null;
  /** Your standing: the share of members you're ahead of (0 to 1), when the community is big enough. */
  ahead: number | null; members: number; next: { tier: Tier; need: number } | null; how: "community" | "milestones" };

const tierFrom = (milestones: number[], v: number): Tier | null => {
  let t: Tier | null = null;
  milestones.forEach((m, i) => { if (v >= m) t = TIERS[i]; });
  return t;
};
const best = (a: Tier | null, b: Tier | null) => (a && b ? (TIERS.indexOf(a) >= TIERS.indexOf(b) ? a : b) : a ?? b);

/** Community thresholds for each metric: the value that puts a member in each tier, from approved members' stats. */
async function curves() {
  const cols = METRICS.map((m) => m.col);
  const parts = cols.map((c) => `percentile_disc(array[0.5, 0.75, 0.9, 0.99]) within group (order by s.${c}) filter (where s.${c} > 0) ${c}, count(*) filter (where s.${c} > 0)::int n_${c}`);
  const row = await queryOne<any>(db(), sql`select ${sql.raw(parts.join(", "))} from user_stats s join "user" on "user".id = s.user_id
    where ${APPROVED}`);
  return Object.fromEntries(cols.map((c) => [c, { members: Number(row?.[`n_${c}`] ?? 0), cut: (row?.[c] ?? []) as number[] }]));
}

const appsOf = async (uid: string) => Number((await queryOne<{ n: number }>(db(), sql`select count(*)::int n from apps where owner_id = ${uid}`))?.n ?? 0);

/** Badges for one member (their own standing against the community). */
export async function forMember(uid: string): Promise<{ badges: Badge[]; special: { id: string; label: string; blurb: string; value: number }[] }> {
  const [stats, cv] = await Promise.all([queryOne<any>(db(), sql`select * from user_stats where user_id = ${uid}`), curves()]);
  const ahead = async (col: string, v: number, members: number) => {
    if (!COLS.has(col) || members < MIN_COMMUNITY || !v) return null;
    const r = await queryOne<{ below: number }>(db(), sql`select count(*)::int below from user_stats s join "user" on "user".id = s.user_id
      where ${APPROVED} and ${sql.raw(`s.${col}`)} > 0 and ${sql.raw(`s.${col}`)} < ${Number(v)}`);
    return Math.round((1000 * (r?.below ?? 0)) / members) / 1000;
  };
  const badges: Badge[] = [];
  for (const m of METRICS) {
    const v = Number(stats?.[m.col] ?? 0), c = cv[m.col];
    const curve = c.members >= MIN_COMMUNITY;
    const byCurve = curve && v > 0 ? tierFrom(c.cut.map(Number), v) : null;
    const tier = best(byCurve, tierFrom(m.milestones, v));
    const i = tier ? TIERS.indexOf(tier) + 1 : 0;
    const target = i < TIERS.length ? Math.min(...[m.milestones[i], ...(curve && c.cut[i] != null ? [Number(c.cut[i])] : [])]) : null;
    badges.push({ id: m.id, label: m.label, blurb: m.blurb, unit: m.unit, value: v, tier, members: c.members,
      ahead: await ahead(m.col, v, c.members), how: curve ? "community" : "milestones",
      next: target != null && i < TIERS.length ? { tier: TIERS[i], need: Math.max(0, Math.ceil(target - v)) } : null });
  }
  // relative badges: first in the community somewhere, and places almost nobody has been
  const [first] = await queryRows<{ n: number }>(db(), sql`select count(*)::int n from user_cities c
    where c.user_id = ${uid} and c.first_at is not null and c.first_at = (select min(o.first_at) from user_cities o
      join "user" on "user".id = o.user_id where ${APPROVED} and o.cc = c.cc and o.city = c.city)`);
  const [rare] = await queryRows<{ n: number }>(db(), sql`select count(*)::int n from user_sites s where s.user_id = ${uid}
    and (select count(*) from user_sites o join "user" on "user".id = o.user_id where ${APPROVED} and o.collection = s.collection and o.site_id = s.site_id) <= 2`);
  const special = [
    { id: "trailblazer", label: "Trailblazer", blurb: "Cities where you were the community's first explorer", value: first?.n ?? 0 },
    { id: "off-the-path", label: "Off the beaten path", blurb: "Parks, sites and wonders two or fewer members have seen", value: rare?.n ?? 0 },
    { id: "all-continents", label: "All seven", blurb: "Every continent, Antarctica included", value: Number(stats?.continents ?? 0) >= 7 ? 1 : 0 },
    { id: "developer", label: "Developer", blurb: "Apps you've built on the open API", value: await appsOf(uid) },
  ].filter((b) => b.value > 0);
  return { badges, special };
}
