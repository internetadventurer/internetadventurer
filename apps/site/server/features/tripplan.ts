/**
 * Plan a trip of a given length (1 week to 6 months) from the ranked Next-journey regions: start in a chosen region
 * (or the best one for that length), then keep moving to the nearby region worth the most per day, fitting each
 * region's must-sees into the days left. Every leg, stop and the trip as a whole comes with a plain-language reason,
 * written from the data (what's unseen, the lists a place is on, your saves, the community, distances). No AI, no cost.
 */
import { countryName } from "../geo/taxonomy.js";
import { CONTINENTS } from "./journeys.js";

export const MIN_DAYS = 7, MAX_DAYS = 183;
const LABEL: Record<string, string> = { top50: "one of the 50 greatest wonders", wonders: "a Wonder of the World", nature_regions: "a premier nature region",
  us_national_parks: "a US national park", us_state_parks: "a state park", world_national_parks: "a national park", unesco: "a UNESCO World Heritage site",
  monuments: "a top-100 monument", art_museums: "a top-100 art museum", gardens: "one of the world's best gardens", wd_museums: "a notable art museum",
  wd_gardens: "a notable garden", wd_monuments: "a famous landmark" };
const SHORT: Record<string, string> = { top50: "greatest wonders", wonders: "Wonders of the World", nature_regions: "nature regions", us_national_parks: "national parks",
  us_state_parks: "state parks", world_national_parks: "national parks", unesco: "UNESCO sites", monuments: "monuments", art_museums: "art museums",
  gardens: "gardens", wd_museums: "museums", wd_gardens: "gardens", wd_monuments: "landmarks" };

const rad = (d: number) => (d * Math.PI) / 180;
const km = (a: number, b: number, c: number, d: number) => {
  const x = Math.sin(rad(c - a) / 2) ** 2 + Math.cos(rad(a)) * Math.cos(rad(c)) * Math.sin(rad(d - b) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
};
const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
const plural = (n: number, w: string) => `${n} ${n === 1 ? w : w.endsWith("y") && !/[aeiou]y$/.test(w) ? `${w.slice(0, -1)}ies` : `${w}s`}`;
const list = (xs: string[]) => xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;

/** Getting between regions: drive under 500 km, train or short flight under 1,500, fly beyond. Travel days count. */
function hop(d: number): { by: "drive" | "train or short flight" | "flight"; days: number } {
  if (d < 500) return { by: "drive", days: d < 200 ? 0 : 0.5 };
  if (d < 1500) return { by: "train or short flight", days: 1 };
  return { by: "flight", days: d < 6000 ? 1 : 1.5 };
}

function stopWhy(s: any, r: any): string[] {
  const why: string[] = [];
  const c = s.collections as { collection: string; rank: number | null }[];
  const main = c[0];
  why.push(`${main.rank && ["top50", "monuments", "art_museums", "gardens"].includes(main.collection) ? `#${main.rank}: ` : ""}${LABEL[main.collection] ?? "a must-see"}`);
  const others = [...new Set(c.slice(1).map((x) => SHORT[x.collection]).filter((x) => x && x !== SHORT[main.collection]))];
  if (others.length) why.push(`also on the ${list(others)} list${others.length > 1 ? "s" : ""}`);
  if (s.days >= 1.5) why.push(`big enough for ${s.days >= 2 ? `${Math.round(s.days)} days` : "a day and a half"}`);
  else if (s.days <= 0.5) why.push("half a day is enough");
  void r;
  return why;
}

function legWhy(r: any, prev: { name: string; lat: number; lng: number } | null, home: boolean): string[] {
  const why = [`${plural(r.left, "unseen must-see")} here${r.seen ? `, and you've seen only ${r.seen_pct}% of what this area is known for` : ", none of which you've seen"}`];
  if (r.saved) why.push(`${plural(r.saved, "place")} you saved on Foursquare ${r.saved === 1 ? "is" : "are"} in the area`);
  if (r.community) why.push(`${plural(r.community, "favourite")} of other explorers nearby`);
  if (prev) why.push(`${fmt(km(prev.lat, prev.lng, r.lat, r.lng))} km from ${prev.name}, the closest strong next stop`);
  else if (home && r.distance_km != null) why.push(`${fmt(r.distance_km)} km from home`);
  if (r.continent_pick) why.push(`the best journey in ${CONTINENTS[r.continent] ?? r.continent}`);
  return why;
}

export type PlanInput = { days: number; start?: string | null };

export function plan(regions: any[], input: PlanInput, home: { name: string; lat: number; lng: number } | null) {
  const days = Math.max(MIN_DAYS, Math.min(MAX_DAYS, Math.round(input.days)));
  if (!regions.length) throw new Error("No journeys to plan from yet");
  const value = (r: any) => r.score / Math.max(2, r.days);
  // start: the region asked for, or the best region that fits (for short trips) / the top-ranked region (for long ones)
  const fits = regions.filter((r) => r.days <= days);
  const start = (input.start && regions.find((r) => r.id === input.start))
    ?? (days <= 21 ? [...(fits.length ? fits : regions)].sort((a, b) => value(b) * (b.days <= days ? 1 : 0.5) - value(a) * (a.days <= days ? 1 : 0.5))[0]
      : regions[0]);
  const maxHop = days <= 14 ? 1200 : days <= 31 ? 2500 : days <= 90 ? 5000 : 9000;
  const legs: any[] = [];
  let left = days, cur: any = start, prev: any = null, totalKm = 0;
  const used = new Set<string>();
  while (cur && left >= 2) {
    used.add(cur.id);
    const travel = prev ? hop(km(prev.lat, prev.lng, cur.lat, cur.lng)) : null;
    const dist = prev ? km(prev.lat, prev.lng, cur.lat, cur.lng) : 0;
    left -= travel?.days ?? 0;
    // fit the region's stops (most valuable first) into what's left, then keep them in route order
    const budget = Math.min(left, cur.days_range ? cur.days_range[1] : cur.days);
    const byValue = [...cur.stops].sort((a, b) => b.weight - a.weight);
    const keep = new Set<number>(); let need = 0;
    for (const s of byValue) { if (need + s.days > budget && keep.size) continue; keep.add(s.order); need += s.days; }
    const stops = cur.stops.filter((s: any) => keep.has(s.order));
    const routeKm = stops.slice(1).reduce((a: number, s: any, i: number) => a + km(stops[i].lat, stops[i].lng, s.lat, s.lng), 0);
    const legDays = Math.max(2, Math.min(budget, Math.ceil(need + routeKm / 350)));
    totalKm += dist + routeKm;
    const prevName = prev ? (prev.areas?.at(-1)?.name ?? prev.stops.at(-1)?.name ?? prev.where) : null;
    legs.push({
      region_id: cur.id, where: cur.where, cc: cur.cc, continent: cur.continent, days: legDays, fuzzy: !!cur.fuzzy,
      arrive: travel ? { by: travel.by, km: Math.round(dist), days: travel.days, from: prevName } : null,
      why: legWhy(cur, prev ? { name: prevName!, lat: prev.lat, lng: prev.lng } : null, true),
      dropped: cur.stops.length - stops.length,
      areas: cur.fuzzy && cur.areas ? cur.areas.filter((a: any) => a.stops.some((i: number) => keep.has(cur.stops[i].order)))
        .map((a: any) => ({ name: a.name, days: a.days, lat: a.lat, lng: a.lng })) : null,
      stops: stops.map((s: any) => ({ name: s.name, cc: s.cc, country: s.country, state: s.state, lat: s.lat, lng: s.lng, days: s.days,
        collections: s.collections, why: stopWhy(s, cur) })),
      eat: cur.eat.slice(0, 4), stay: cur.stay.slice(0, 2),
    });
    left -= legDays;
    prev = cur;
    // next: the unused region worth the most per day of travel + visiting, within a sensible hop
    const here = cur;
    cur = regions.filter((r) => !used.has(r.id) && r.days >= 1 && km(here.lat, here.lng, r.lat, r.lng) <= maxHop)
      .map((r) => { const d = km(here.lat, here.lng, r.lat, r.lng), h = hop(d);
        return { r, v: r.score / (Math.min(r.days, left) + h.days + 1) * (r.continent === here.continent ? 1 : 0.8) * (1 - Math.min(0.5, d / (maxHop * 2))) }; })
      .filter((x) => x.r.days <= left + 3 || x.r.fuzzy)
      .sort((a, b) => b.v - a.v)[0]?.r ?? null;
  }
  const used_days = legs.reduce((a, l) => a + l.days + (l.arrive?.days ?? 0), 0);
  const ccs = [...new Set(legs.flatMap((l) => l.stops.map((s: any) => s.cc)).filter(Boolean))];
  const stops = legs.reduce((a, l) => a + l.stops.length, 0);
  const flights = legs.filter((l) => l.arrive?.by === "flight").length;
  const names = ccs.slice(0, 5).map((c) => countryName(c));
  const months = Math.round(days / 30.4);
  const title = `${days >= 28 ? plural(months, "month") : plural(Math.round(days / 7), "week")} in ${list(names.slice(0, 3))}${names.length > 3 ? " and more" : ""}`;
  const summary = [
    `${plural(stops, "must-see")} across ${plural(legs.length, "region")} and ${plural(ccs.length, "country")}, about ${fmt(totalKm)} km in all${flights ? ` with ${plural(flights, "flight")}` : ""}.`,
    `It starts in ${legs[0].where} because ${input.start ? "you chose it" : days <= 21 ? "it packs the most unseen wonders into a trip this length" : "it is your top-ranked journey"}.`,
    legs.length > 1 ? `Each next region is the nearby one worth the most per day, counting travel days, so the route keeps moving forward instead of doubling back.` : `A trip this length is best spent going deep in one region rather than rushing between several.`,
    `Days are split by what each place needs (a big national park gets a day or two, a museum or garden half a day) plus time on the road between them.`,
    ...(legs.some((l) => l.fuzzy) ? ["Large regions are planned loosely: pick a base in each area and decide the details as you go."] : []),
    ...(used_days < days - 1 ? [`That leaves about ${plural(Math.round(days - used_days), "free day")} for rest, weather or detours.`] : []),
  ];
  return { title, days, used_days: Math.round(used_days), km: Math.round(totalKm), countries: ccs, stops, legs, summary,
    start: { id: legs[0].region_id, where: legs[0].where }, home: home?.name ?? null };
}
