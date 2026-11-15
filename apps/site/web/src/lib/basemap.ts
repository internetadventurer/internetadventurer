/**
 * One place that decides what every map draws underneath its own layers (see server/features/basemap.ts).
 * Layout hands us the server's choice; maps ask for `basemapStyle()` when they're created and call
 * `basemapFallback(map)` so a provider that fails to load quietly swaps to OpenFreeMap.
 */
import type * as ML from "maplibre-gl";

export type MapConfig = { provider: "openfreemap" | "protomaps" | "mapbox"; pmtiles_url?: string; glyphs?: string | null; mapbox_token?: string };
export const OPENFREEMAP = "https://tiles.openfreemap.org/styles/positron";
const ASSETS = "https://protomaps.github.io/basemaps-assets";

let cfg: MapConfig = { provider: "openfreemap" };
let settle: (() => void) | undefined;
const told = new Promise<void>((r) => { settle = r; });
let style: string | ML.StyleSpecification = OPENFREEMAP;

export function setBasemap(c?: MapConfig | null) {
  if (c) cfg = c;
  settle?.();
}

/** Called once from loadMapLibre: waits briefly for the config, then prepares the chosen provider's style. */
export async function prepareBasemap(ml: typeof ML) {
  await Promise.race([told, new Promise((r) => setTimeout(r, 1500))]);
  try {
    if (cfg.provider === "protomaps" && cfg.pmtiles_url) {
      const [{ Protocol }, { layers, namedFlavor }] = await Promise.all([import("pmtiles"), import("@protomaps/basemaps")]);
      ml.addProtocol("pmtiles", new Protocol({ metadata: true }).tile);
      style = {
        version: 8,
        glyphs: cfg.glyphs || `${ASSETS}/fonts/{fontstack}/{range}.pbf`,
        sprite: `${ASSETS}/sprites/v4/light`,
        sources: { protomaps: { type: "vector", url: `pmtiles://${cfg.pmtiles_url}`,
          attribution: '<a href="https://protomaps.com">Protomaps</a> © <a href="https://openstreetmap.org/copyright">OpenStreetMap</a>' } },
        layers: layers("protomaps", namedFlavor("light"), { lang: "en" }) as ML.LayerSpecification[],
      };
    } else if (cfg.provider === "mapbox" && cfg.mapbox_token) {
      style = {
        version: 8,
        glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
        sources: { mapbox: { type: "raster", tileSize: 512,
          tiles: [`https://api.mapbox.com/styles/v1/mapbox/light-v11/tiles/512/{z}/{x}/{y}@2x?access_token=${encodeURIComponent(cfg.mapbox_token)}`],
          attribution: '© <a href="https://www.mapbox.com/about/maps/">Mapbox</a> © <a href="https://openstreetmap.org/copyright">OpenStreetMap</a>' } },
        layers: [{ id: "mapbox", type: "raster", source: "mapbox" }],
      };
    } else style = OPENFREEMAP;
  } catch { style = OPENFREEMAP; }
}

export const basemapStyle = () => style;
/** Font for our own labels (cluster counts, ranks); it must exist in the active style's glyph set. */
export const labelFont = () => [basemapProvider() === "protomaps" ? "Noto Sans Medium" : "Noto Sans Bold"];
export const basemapProvider = () => (style === OPENFREEMAP ? "openfreemap" : cfg.provider);

/** If the chosen tiles error before the map first loads, switch to OpenFreeMap once. */
export function basemapFallback(map: ML.Map) {
  if (style === OPENFREEMAP) return;
  let swapped = false, up = false;
  map.once("load", () => { up = true; });
  map.on("error", () => {
    if (swapped || up) return;
    swapped = true;
    map.setStyle(OPENFREEMAP);
  });
}
