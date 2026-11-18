/**
 * Contributors: members who link their OpenStreetMap or Wikidata (Wikimedia) account. We never see their passwords;
 * each project's own sign-in asks them, and grants only read access to their public profile.
 *
 * What counts is real and public: OpenStreetMap changesets and Wikidata edits, read from each project's API. We keep
 * the count when they linked (baseline), so "since joining" is what they've added while part of the community.
 * Linking makes a member a Contributor; badges follow from real edits. Only members with a public profile appear on
 * the leaderboard; community totals count everyone.
 */
import { sql } from "drizzle-orm";
import { db, queryOne, queryRows } from "../db/client.js";
import { setting } from "../config.js";
import { env, USER_AGENT } from "../env.js";
import { PUBLIC_MEMBER } from "../routes/helpers.js";

export type Provider = "openstreetmap" | "wikimedia";
export const PROVIDERS: Record<Provider, { name: string; project: string; unit: string; profile: (u: string) => string;
  clientId: () => string | undefined; clientSecret: () => string | undefined; authorizationUrl: string; tokenUrl: string; scopes: string[] }> = {
  openstreetmap: { name: "OpenStreetMap", project: "OpenStreetMap", unit: "changesets", profile: (u) => `https://www.openstreetmap.org/user/${encodeURIComponent(u)}`,
    clientId: () => env("OSM_CLIENT_ID"), clientSecret: () => env("OSM_CLIENT_SECRET"),
    authorizationUrl: "https://www.openstreetmap.org/oauth2/authorize", tokenUrl: "https://www.openstreetmap.org/oauth2/token", scopes: ["read_prefs"] },
  wikimedia: { name: "Wikidata", project: "Wikidata (your Wikimedia account)", unit: "edits", profile: (u) => `https://www.wikidata.org/wiki/User:${encodeURIComponent(u)}`,
    clientId: () => env("WIKIMEDIA_CLIENT_ID"), clientSecret: () => env("WIKIMEDIA_CLIENT_SECRET"),
    authorizationUrl: "https://meta.wikimedia.org/w/rest.php/oauth2/authorize", tokenUrl: "https://meta.wikimedia.org/w/rest.php/oauth2/access_token", scopes: [] },
};
export const configured = (p: Provider) => Boolean(PROVIDERS[p].clientId() && PROVIDERS[p].clientSecret());

async function getJson(url: string, token?: string) {
  const r = await fetch(url, { signal: AbortSignal.timeout(10_000), headers: { "User-Agent": USER_AGENT, Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
  if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
  return r.json() as Promise<any>;
}

/** The signed-in person on each project, from the access token (used once, at linking). */
export async function profile(p: Provider, token: string) {
  if (p === "openstreetmap") {
    const j = await getJson(`${setting<string>("services.osm_api")}/user/details.json`, token);
    return { id: String(j.user.id), username: String(j.user.display_name), total: Number(j.user.changesets?.count ?? 0) };
  }
  const j = await getJson("https://meta.wikimedia.org/w/rest.php/oauth2/resource/profile", token);
  return { id: String(j.sub), username: String(j.username), total: await wikidataEdits(String(j.username)) };
}

async function wikidataEdits(username: string) {
  const j = await getJson(`${setting<string>("services.wikidata_api")}?action=query&list=users&usprop=editcount&format=json&ususers=${encodeURIComponent(username)}`);
  return Number(j?.query?.users?.[0]?.editcount ?? 0);
}
/** The public count now, without a token: OSM's public user record, Wikidata's user list. */
async function publicCount(p: Provider, accountId: string, username: string) {
  if (p === "openstreetmap") return Number((await getJson(`${setting<string>("services.osm_api")}/user/${encodeURIComponent(accountId)}.json`)).user?.changesets?.count ?? 0);
  return wikidataEdits(username);
}

/** Record a newly linked account: its username and today's count as the baseline. */
export async function linked(userId: string, p: Provider, accountId: string, token: string | null) {
  let who = { id: accountId, username: accountId, total: 0 };
  try { if (token) who = await profile(p, token); } catch { /* the next refresh fills it in */ }
  await db().execute(sql`insert into contributor_stats(user_id, provider, username, total, baseline, linked_at, checked_at)
    values (${userId}, ${p}, ${who.username}, ${who.total}, ${who.total}, ${Math.floor(Date.now() / 1000)}, ${Math.floor(Date.now() / 1000)})
    on conflict (user_id, provider) do update set username = excluded.username, total = excluded.total, checked_at = excluded.checked_at`);
}

/** Refresh the oldest-checked counts (a few a tick; both APIs ask for gentle use). */
export async function refresh(limit = 20) {
  const due = await queryRows<any>(db(), sql`select s.user_id, s.provider, s.username, a.account_id from contributor_stats s
    join account a on a.user_id = s.user_id and a.provider_id = s.provider order by s.checked_at nulls first limit ${limit}`);
  let n = 0;
  for (const d of due) {
    try {
      const total = await publicCount(d.provider, d.account_id, d.username);
      await db().execute(sql`update contributor_stats set total = ${total}, checked_at = ${Math.floor(Date.now() / 1000)} where user_id = ${d.user_id} and provider = ${d.provider}`);
      n++;
    } catch { await db().execute(sql`update contributor_stats set checked_at = ${Math.floor(Date.now() / 1000)} where user_id = ${d.user_id} and provider = ${d.provider}`); }
  }
  return n;
}

export const BADGES = [
  { id: "contributor", name: "Contributor", rule: "Linked an OpenStreetMap or Wikidata account", test: (s: Stat) => s.linked > 0 },
  { id: "mapper", name: "Mapper", rule: "Linked OpenStreetMap", test: (s: Stat) => s.osm != null },
  { id: "data_editor", name: "Data editor", rule: "Linked Wikidata", test: (s: Stat) => s.wikidata != null },
  { id: "first_edit", name: "First edit", rule: "1 edit since joining", test: (s: Stat) => s.since >= 1 },
  { id: "ten", name: "Regular", rule: "10 edits since joining", test: (s: Stat) => s.since >= 10 },
  { id: "hundred", name: "Cartographer", rule: "100 edits since joining", test: (s: Stat) => s.since >= 100 },
  { id: "thousand", name: "Atlas maker", rule: "1,000 edits since joining", test: (s: Stat) => s.since >= 1000 },
  { id: "both", name: "Bridge builder", rule: "Edits on both OpenStreetMap and Wikidata since joining", test: (s: Stat) => (s.osm?.since ?? 0) > 0 && (s.wikidata?.since ?? 0) > 0 },
] as const;
type One = { username: string; total: number; since: number; profile: string };
type Stat = { linked: number; since: number; osm: One | null; wikidata: One | null };

function shape(rows: any[]): Stat {
  const one = (p: Provider): One | null => { const r = rows.find((x) => x.provider === p); return r ? { username: r.username, total: r.total, since: Math.max(0, r.total - r.baseline), profile: PROVIDERS[p].profile(r.username) } : null; };
  const osm = one("openstreetmap"), wikidata = one("wikimedia");
  return { linked: rows.length, since: (osm?.since ?? 0) + (wikidata?.since ?? 0), osm, wikidata };
}
/** A member's contributor record, tier and badges. */
export async function forMember(userId: string) {
  const s = shape(await queryRows(db(), sql`select provider, username, total, baseline from contributor_stats where user_id = ${userId}`));
  return { ...s, tier: s.linked ? "contributor" : null, badges: BADGES.filter((b) => b.test(s)).map(({ id, name, rule }) => ({ id, name, rule })) };
}

/** /open/impact: community totals, and the leaderboard of public members by edits since joining. */
export async function impact() {
  const totals = await queryOne<any>(db(), sql`select count(distinct user_id)::int contributors,
      coalesce(sum(greatest(total - baseline, 0)) filter (where provider = 'openstreetmap'), 0)::int osm_since,
      coalesce(sum(greatest(total - baseline, 0)) filter (where provider = 'wikimedia'), 0)::int wikidata_since,
      count(*) filter (where provider = 'openstreetmap')::int osm_linked, count(*) filter (where provider = 'wikimedia')::int wikidata_linked
    from contributor_stats`);
  const claims = await queryOne<any>(db(), sql`select count(*) filter (where status = 'live')::int approved, count(*) filter (where status = 'pending')::int pending,
      count(distinct contributor) filter (where status = 'live')::int members from claims where source_id = 'community'`);
  const rows = await queryRows<any>(db(), sql`select "user".handle, "user".name, "user".image, s.provider, s.username, s.total, s.baseline from contributor_stats s
    join "user" on "user".id = s.user_id where ${PUBLIC_MEMBER}`);
  const by = new Map<string, any[]>();
  for (const r of rows) (by.get(r.handle) ?? by.set(r.handle, []).get(r.handle)!).push(r);
  const board = [...by.entries()].map(([handle, rs]) => { const s = shape(rs); return { handle, name: rs[0].name.split(" ")[0], photo: rs[0].image, since: s.since,
    osm: s.osm?.since ?? null, wikidata: s.wikidata?.since ?? null, badges: BADGES.filter((b) => b.test(s)).map((b) => b.name) }; })
    .sort((a, b) => b.since - a.since || a.handle.localeCompare(b.handle)).slice(0, 100);
  return { totals, community_facts: claims, leaderboard: board, providers: (Object.keys(PROVIDERS) as Provider[]).map((p) => ({ id: p, name: PROVIDERS[p].name, ready: configured(p) })) };
}
export const isProvider = (p: string): p is Provider => p === "openstreetmap" || p === "wikimedia";

/** Profiles fetched during linking, picked up by the account hook a moment later (keyed by provider and account id). */
export const justLinked = new Map<string, { username: string; total: number; at: number }>();
