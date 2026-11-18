/**
 * The community roll-up: every aggregate the site publishes, in one JSON file anyone can download and keep —
 * public explorers' stats and countries, the community's best places (aggregates only, never who saved what),
 * sticker rarity, the reference places behind every collection, and the all-time game boards.
 * Private explorers appear only inside totals. Kept daily in the master copy (object storage).
 */
import { sql } from "drizzle-orm";
import { db, queryRows } from "../db/client.js";
import { countryName } from "../geo/taxonomy.js";
import { COLLECTIONS } from "./collections.js";
import { STICKERS_RETIRED } from "./switches.js";

const PUBLIC = sql`u.is_public = true and u.role in ('admin', 'member') and coalesce(u.banned, false) = false`;
const APPROVED = sql`u.role in ('admin', 'member') and coalesce(u.banned, false) = false`;

export async function community() {
  const [explorers, countries, best, stickers, rarity, sites, boards, totals] = await Promise.all([
    queryRows(db(), sql`select u.handle, u.name, u.image photo, u.home_city, s.* from "user" u join user_stats s on s.user_id = u.id where ${PUBLIC} order by s.countries desc nulls last`),
    queryRows(db(), sql`select c.cc, count(distinct c.user_id)::int explorers, sum(c.checkins)::int checkins, sum(c.places)::int places
      from user_countries c join "user" u on u.id = c.user_id where ${APPROVED} group by c.cc order by explorers desc, checkins desc`),
    queryRows(db(), sql`select v.venue_id, max(v.name) name, max(v.city) city, max(v.state) state, max(v.cc) cc, max(v.category) category,
        avg(v.lat) lat, avg(v.lng) lng, count(*)::int explorers, round(sum(v.score)::numeric, 1)::float8 score
      from community_votes v join "user" u on u.id = v.user_id where ${APPROVED} group by v.venue_id having count(*) >= 1 order by score desc limit 5000`),
    queryRows(db(), sql`select id, name, image, type, grp, unlock, tease, bonus from stickers order by name`),
    queryRows(db(), sql`select us.sticker_id, count(*)::int holders, sum(us.uses)::int uses from user_stickers us join "user" u on u.id = us.user_id where ${APPROVED} group by us.sticker_id`),
    queryRows(db(), sql`select collection, id, source, name, cc, state, lat, lng, r, meta from sites order by collection, name`),
    queryRows(db(), sql`select s.game, s.user_id, sum(s.score)::int total, max(s.score)::int best, count(*)::int plays, u.handle, u.name, u.is_public
      from game_scores s join "user" u on u.id = s.user_id where ${APPROVED} group by s.game, s.user_id, u.handle, u.name, u.is_public`),
    queryRows(db(), sql`select count(*)::int explorers, coalesce(sum(s.checkins), 0)::bigint checkins, coalesce(sum(s.places), 0)::bigint places
      from "user" u left join user_stats s on s.user_id = u.id where ${APPROVED}`),
  ]);
  const byGame = new Map<string, any[]>();
  for (const b of boards) (byGame.get(b.game) ?? byGame.set(b.game, []).get(b.game)!).push(b);
  return {
    format: "internetadventurer/community-v1", generated_at: new Date().toISOString(),
    about: "Aggregates of Internet Adventurer explorers. Public explorers are named; everyone else only counts toward totals.",
    totals: totals[0],
    explorers: explorers.map(({ user_id: _u, stickers: _s, ...e }) => e),
    countries: countries.map((c) => ({ ...c, country: countryName(c.cc) })),
    best_places: best.map((b) => ({ ...b, country: countryName(b.cc) })),
    stickers: STICKERS_RETIRED ? [] : stickers.map((s) => ({ ...s, ...(rarity.find((r) => r.sticker_id === s.id) ?? { holders: 0, uses: 0 }), sticker_id: undefined })),
    collections: COLLECTIONS.map((c) => ({ key: c.key, title: c.title, group: c.group, section: c.section ?? "wonders", source: c.source,
      places: sites.filter((x) => x.collection === c.key).map(({ collection: _c, ...x }) => x) })),
    games: Object.fromEntries([...byGame].map(([g, rows]) => [g, rows.sort((a, b) => (g === "hl" ? b.best - a.best : b.total - a.total))
      .map((r) => ({ explorer: r.is_public ? { handle: r.handle, name: r.name } : null, total: r.total, best: r.best, plays: r.plays }))])),
  };
}
