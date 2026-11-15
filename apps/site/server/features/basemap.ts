/**
 * Which map tiles the app draws on. Like a TV with three inputs, the picture (MapLibre) stays the same and
 * only the source changes:
 *   openfreemap: free hosted vector tiles, no key (the default)
 *   protomaps:   our own planet PMTiles file on R2, served by Cloudflare's CDN with HTTP range requests
 *                (env PMTILES_URL, e.g. https://tiles.internetadventurer.com/planet.pmtiles)
 *   mapbox:      Mapbox raster tiles (env MAPBOX_TOKEN, a public pk.* token restricted to our domain)
 * A provider that isn't configured is never offered; the browser also falls back to OpenFreeMap on load errors.
 */
import { env } from "../env.js";
import { stateGet, stateSet } from "./settings.js";

export const PROVIDERS = ["openfreemap", "protomaps", "mapbox"] as const;
export type Provider = (typeof PROVIDERS)[number];
const KEY = "map_settings";

export function available(): Provider[] {
  return PROVIDERS.filter((p) => p === "openfreemap" || (p === "protomaps" ? !!env("PMTILES_URL") : !!env("MAPBOX_TOKEN")));
}

export async function chosen(): Promise<Provider> {
  const s = await stateGet<{ provider?: string }>(KEY, {}).catch(() => ({}) as { provider?: string });
  return (available() as string[]).includes(s.provider ?? "") ? (s.provider as Provider) : "openfreemap";
}

export async function save(provider: unknown): Promise<Provider> {
  if (typeof provider !== "string" || !(available() as string[]).includes(provider)) throw Object.assign(new Error("That map provider isn't set up."), { status: 400 });
  await stateSet(KEY, { provider });
  return provider as Provider;
}

/** What the browser needs to draw the map: never more than the chosen provider's public settings. */
export async function publicConfig() {
  const provider = await chosen();
  return {
    provider,
    ...(provider === "protomaps" ? { pmtiles_url: env("PMTILES_URL"), glyphs: env("PMTILES_GLYPHS") ?? null } : {}),
    ...(provider === "mapbox" ? { mapbox_token: env("MAPBOX_TOKEN") } : {}),
  };
}
