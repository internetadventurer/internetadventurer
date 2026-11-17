/**
 * Tastes in your own cities: the best-rated places of each kind around the cities you've explored, from what the sync
 * already knows (Foursquare discovery around your cities, your saves and likes, and your checkins). No extra API calls.
 */
import { sql } from "drizzle-orm";
import { queryRows, type Tx } from "../db/client.js";
import { SAVED_OR_LIKED } from "../fsq/lists.js";
import { countryName } from "../geo/taxonomy.js";
import { discoveryOn, ratingsOn } from "./switches.js";

const TASTES: Record<string, { label: string; re: RegExp }> = {
  // Stay & play
  stay: { label: "Hotels", re: /hotel|\binn\b|boutique|ryokan|lodge|guest ?house|b&b|bed and breakfast|hostel/i },
  resorts: { label: "Resorts & spas", re: /resort|\bspa\b|onsen|hot spring|thermal/i },
  play: { label: "Theme & water parks", re: /theme park|amusement|water park|zoo|aquarium|arcade|bowling|casino|ski|golf/i },
  // Eat
  eat: { label: "Restaurants", re: /restaurant|bistro|brasserie|trattoria|steakhouse|sushi|tapas|taqueria|ramen|osteria|izakaya|diner|grill|kitchen/i },
  cafes: { label: "Cafés & tea houses", re: /caf[eé]|coffee|tea ?room|tea ?house|patisserie|bakery/i },
  markets: { label: "Food markets & halls", re: /market|food hall|food court|street food|food truck/i },
  // Drinks
  drink: { label: "Cocktail bars", re: /cocktail|speakeasy|hotel bar|\bbar\b/i },
  wine: { label: "Wine bars & wineries", re: /wine|winery|vineyard|enoteca/i },
  beer: { label: "Beer bars & breweries", re: /beer|brewery|brewpub|biergarten|taproom|gastropub/i },
  // Nightlife
  night: { label: "Nightclubs", re: /night ?club|disco|dance club|\bclub\b/i },
  lounges: { label: "Lounges & jazz clubs", re: /lounge|jazz|piano bar|hookah|music venue|live music/i },
  pubs: { label: "Pubs", re: /\bpub\b|irish pub|tavern|sports bar/i },
  comedy: { label: "Comedy clubs & cabarets", re: /comedy|cabaret|burlesque|karaoke/i },
  circus: { label: "Circuses & shows", re: /circus|cirque|show venue|performing arts/i },
  party: { label: "Nightlife spots", re: /nightlife|entertainment|beer garden|rooftop|bar crawl/i },
  // Wonders › Culture and Strolls (moved there; the same per-city panel)
  stroll: { label: "Strolls", re: /plaza|square|pedestrian|promenade|boardwalk|pier|waterfront|harbor|harbour|street|market|park/i },
  culture: { label: "Culture", re: /theater|theatre|opera|concert|museum|gallery|performing arts|cultural|historic|library/i },
};

export async function local(tx: Tx, taste: string, perCity = 4, cities = 24) {
  const t = TASTES[taste];
  if (!t) return null;
  const rows = await queryRows(tx, sql`select v.id, v.name, v.category, v.city, v.cc, v.lat, v.lng, v.rating, v.rating_signals, v.score,
      exists(select 1 from checkins k where k.venue_id = v.id) visited,
      exists(select 1 from list_items s where s.venue_id = v.id and s.list_id in ${sql.raw(SAVED_OR_LIKED)}) saved
    from venues v where v.is_private = 0 and v.lat is not null and v.city is not null and coalesce(v.closed, 0) = 0
      and (v.id in (select venue_id from list_items where list_id in (select id from lists where kind = 'discovered' and ${discoveryOn()}) or list_id in ${sql.raw(SAVED_OR_LIKED)})
        or v.id in (select venue_id from checkins))
      and ((${ratingsOn()} and coalesce(v.rating, 0) >= 8) or coalesce(v.score, 0) >= 5)`);
  const by = new Map<string, any[]>();
  for (const r of rows) {
    if (!t.re.test(r.category ?? "")) continue;
    const k = `${r.city}\u0000${r.cc}`;
    (by.get(k) ?? by.set(k, []).get(k)!).push(r);
  }
  const rank = (r: any) => (ratingsOn() ? r.rating ?? 0 : 0) * 10 + Math.log10(1 + (r.rating_signals ?? 0)) + (r.score ?? 0) + (r.saved ? 2 : 0);
  return { taste, label: t.label, cities: [...by].map(([k, xs]) => { const [city, cc] = k.split("\u0000");
      const places = xs.sort((a, b) => rank(b) - rank(a)).slice(0, perCity).map((r) => ({ id: r.id, name: r.name, category: r.category,
        rating: r.rating, lat: r.lat, lng: r.lng, visited: Boolean(r.visited), saved: Boolean(r.saved) }));
      return { city, cc, country: countryName(cc), count: xs.length, places, best: rank(places[0]) }; })
    .sort((a, b) => b.count - a.count || b.best - a.best).slice(0, cities) };
}
