/**
 * Which map tiles the app draws on. Like a TV with three inputs, the picture (MapLibre) stays the same and
 * only the source changes:
 *   openfreemap: free hosted vector tiles, no key (the default)
 *   protomaps:   our own planet PMTiles file on R2. the tiles path setting (/tiles/planet.pmtiles) serves it from internetadventurer.com
 *                itself (routes/assets.ts streams byte ranges from R2: no public bucket, no extra host in the CSP); a full
 *                https:// URL points at another host instead (that host is then added to the CSP at deploy). In minimal
 *                cost mode self-hosted tiles step down to OpenFreeMap, which costs us nothing to serve.
 *   mapbox:      Mapbox vector styles rendered by MapLibre (env MAPBOX_PUBLIC_TOKEN, a public pk.* token restricted to our domain);
 *                billed per vector tile (200,000 a month free, then about $0.25 per 1,000). The administrator picks the style.
 * A provider that isn't configured is never offered; the browser also falls back to OpenFreeMap on load errors.
 */
import { key } from "../env.js";
import { setting } from "../config.js";
import { effectsNow } from "./costs.js";
import { stateGet, stateSet } from "./settings.js";

export const PROVIDERS = ["openfreemap", "protomaps", "mapbox"] as const;
export type Provider = (typeof PROVIDERS)[number];
const KEY = "map_settings";

export function available(): Provider[] {
  return PROVIDERS.filter((p) => p === "openfreemap" || (p === "protomaps" ? !!setting("map.tiles_path") : !!key("MAPBOX_PUBLIC_TOKEN")));
}

/** Mapbox's own styles that render in MapLibre (classic styles; the "Standard" style needs Mapbox GL JS). */
export const MAPBOX_STYLES = [["light-v11", "Light"], ["streets-v12", "Streets"], ["outdoors-v12", "Outdoors"],
  ["dark-v11", "Dark"], ["satellite-streets-v12", "Satellite streets"]] as const;
type Saved = { provider?: string; mapbox_style?: string };
const settings = () => stateGet<Saved>(KEY, {}).catch(() => ({}) as Saved);

export async function chosen(): Promise<Provider> {
  const s = await settings();
  return (available() as string[]).includes(s.provider ?? "") ? (s.provider as Provider) : "openfreemap";
}
export async function mapboxStyle(): Promise<string> {
  const s = await settings();
  return MAPBOX_STYLES.some(([id]) => id === s.mapbox_style) ? s.mapbox_style! : "light-v11";
}

export async function save(provider: unknown, style?: unknown): Promise<Provider> {
  if (typeof provider !== "string" || !(available() as string[]).includes(provider)) throw Object.assign(new Error("That map provider isn't set up."), { status: 400 });
  if (style != null && !MAPBOX_STYLES.some(([id]) => id === style)) throw Object.assign(new Error("Unknown Mapbox style."), { status: 400 });
  const s = await settings();
  await stateSet(KEY, { ...s, provider, ...(style ? { mapbox_style: style } : {}) });
  return provider as Provider;
}

/** What the browser needs to draw the map: never more than the chosen provider's public settings. */
export async function publicConfig() {
  let provider = await chosen();
  const selfHosted = setting("map.tiles_path").startsWith("/");
  if (provider === "protomaps" && selfHosted && effectsNow().snapshots) provider = "openfreemap";   // minimal mode: our bandwidth is spent first
  return {
    provider,
    ...(provider === "protomaps" ? { pmtiles_url: setting("map.tiles_path"), glyphs: null } : {}),
    ...(provider === "mapbox" ? { mapbox_token: key("MAPBOX_PUBLIC_TOKEN"), mapbox_style: await mapboxStyle() } : {}),
  };
}
