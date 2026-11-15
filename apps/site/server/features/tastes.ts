/**
 * Tastes in your own cities: the best-rated places of each kind around the cities you've explored, from what the sync
 * already knows (Foursquare discovery around your cities, your saves and likes, and your checkins). No extra API calls.
 */
import { sql } from "drizzle-orm";
import { queryRows, type Tx } from "../db/client.js";
import { SAVED_OR_LIKED } from "../fsq/lists.js";
import { countryName } from "../geo/taxonomy.js";

const TASTES: Record<string, { label: string; re: RegExp }> = {
  stay: { label: "Stay", re: /hotel|resort|\binn\b|boutique|ryokan|lodge|guest ?house|b&b|bed and breakfast/i },
  eat: { label: "Eat", re: /restaurant|bistro|brasserie|trattoria|steakhouse|sushi|tapas|taqueria|ramen|osteria|izakaya|diner|grill|kitchen|food/i },
  drink: { label: "Drink", re: /cocktail|\bbar\b|speakeasy|wine bar|pub|brewery|beer|lounge|whisky/i },
  night: { label: "Night", re: /night ?club|nightlife|music venue|jazz|club|karaoke|dance|live music|comedy/i },
  play: { label: "Play", re: /theme park|amusement|water park|resort|zoo|aquarium|arcade|bowling|casino|ski|golf|spa/i },
  stroll: { label: "Stroll", re: /plaza|square|pedestrian|promenade|boardwalk|pier|waterfront|harbor|harbour|street|market|park/i },
  culture: { label: "Culture", re: /theater|theatre|opera|concert|museum|gallery|performing arts|cultural|historic|library/i },
};

export async function local(tx: Tx, taste: string, perCity = 4, cities = 24) {
  const t = TASTES[taste];
  if (!t) return null;
  const rows = await queryRows(tx, sql`select v.id, v.name, v.category, v.city, v.cc, v.lat, v.lng, v.rating, v.rating_signals, v.score,
      exists(select 1 from checkins k where k.venue_id = v.id) visited,
      exists(select 1 from list_items s where s.venue_id = v.id and s.list_id in ${sql.raw(SAVED_OR_LIKED)}) saved
    from venues v where v.is_private = 0 and v.lat is not null and v.city is not null and coalesce(v.closed, 0) = 0
      and (v.id in (select venue_id from list_items where list_id in (select id from lists where kind = 'discovered') or list_id in ${sql.raw(SAVED_OR_LIKED)})
        or v.id in (select venue_id from checkins))
      and (coalesce(v.rating, 0) >= 8 or coalesce(v.score, 0) >= 5)`);
  const by = new Map<string, any[]>();
  for (const r of rows) {
    if (!t.re.test(r.category ?? "")) continue;
    const k = `${r.city}\u0000${r.cc}`;
    (by.get(k) ?? by.set(k, []).get(k)!).push(r);
  }
  const rank = (r: any) => (r.rating ?? 0) * 10 + Math.log10(1 + (r.rating_signals ?? 0)) + (r.score ?? 0) + (r.saved ? 2 : 0);
  return { taste, label: t.label, cities: [...by].map(([k, xs]) => { const [city, cc] = k.split("\u0000");
      const places = xs.sort((a, b) => rank(b) - rank(a)).slice(0, perCity).map((r) => ({ id: r.id, name: r.name, category: r.category,
        rating: r.rating, lat: r.lat, lng: r.lng, visited: Boolean(r.visited), saved: Boolean(r.saved) }));
      return { city, cc, country: countryName(cc), count: xs.length, places, best: rank(places[0]) }; })
    .sort((a, b) => b.count - a.count || b.best - a.best).slice(0, cities) };
}
