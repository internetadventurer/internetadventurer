/** Links into the Foursquare web app (app.foursquare.com): place pages, your profile and history, and Explore
 * searches opened in the same context you're looking at (a city, region, country, category or a point on a map). */
const APP = "https://app.foursquare.com";

/** A place's Foursquare page (the app adds the name slug itself). */
export const venueUrl = (id: string) => `${APP}/v/${encodeURIComponent(id)}`;

/** A Foursquare user's profile, and your own checkin history. */
export const userUrl = (fsqId: string | number) => `${APP}/user/${fsqId}`;
export const historyUrl = (fsqId: string | number) => `${APP}/user/${fsqId}/history`;

export type ExploreCat = "topPicks" | "trending" | "food" | "coffee" | "drinks" | "arts" | "shops";

/** Foursquare Explore: "near" a named place ("Kyoto, Japan", "Portugal") or at coordinates, optionally with a search
 * term (a category or place type) or one of Explore's own sections. */
export function exploreUrl(o: { near?: string | null; ll?: [number, number] | null; q?: string | null; cat?: ExploreCat }): string {
  const p = new URLSearchParams({ mode: "url" });
  if (o.ll) p.set("ll", `${o.ll[0].toFixed(4)},${o.ll[1].toFixed(4)}`);
  else if (o.near) p.set("near", o.near);
  if (o.q) p.set("q", o.q);
  else p.set("cat", o.cat ?? "topPicks");
  return `${APP}/explore?${p}`;
}

/** "City, Region, Country" without blanks or repeats. */
export const nearOf = (...parts: (string | null | undefined)[]) =>
  [...new Set(parts.filter((x): x is string => Boolean(x && x.trim())))].join(", ");
