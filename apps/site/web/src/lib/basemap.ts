/**
 * One place that decides what every map draws underneath its own layers (see server/features/basemap.ts).
 * Layout hands us the server's choice; maps ask for `basemapStyle()` when they're created and call
 * `basemapFallback(map)` so a provider that fails to load quietly swaps to OpenFreeMap.
 */
import type * as ML from "maplibre-gl";

export type MapConfig = { provider: "openfreemap" | "protomaps" | "mapbox"; pmtiles_url?: string; glyphs?: string | null; mapbox_token?: string; mapbox_style?: string };
const OPENFREEMAP = "https://tiles.openfreemap.org/styles/positron";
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
        sources: { protomaps: { type: "vector", url: `pmtiles://${new URL(cfg.pmtiles_url, location.origin).href}`,
          attribution: '<a href="https://protomaps.com">Protomaps</a> © <a href="https://openstreetmap.org/copyright">OpenStreetMap</a>' } },
        layers: layers("protomaps", namedFlavor("light"), { lang: "en" }) as ML.LayerSpecification[],
      };
    } else if (cfg.provider === "mapbox" && cfg.mapbox_token) {
      style = await mapboxStyle(cfg.mapbox_style ?? "light-v11", cfg.mapbox_token);
    } else style = OPENFREEMAP;
  } catch { style = OPENFREEMAP; }
}

export const basemapStyle = () => style;

/**
 * A Mapbox style, made readable by MapLibre: Mapbox's docs note MapLibre doesn't resolve mapbox:// URIs, so sources,
 * sprites and glyphs are pointed at Mapbox's HTTPS endpoints, and the few Mapbox-only properties are dropped.
 */
async function mapboxStyle(id: string, token: string): Promise<ML.StyleSpecification> {
  const t = `access_token=${encodeURIComponent(token)}`;
  const r = await fetch(`https://api.mapbox.com/styles/v1/mapbox/${encodeURIComponent(id)}?${t}`);
  if (!r.ok) throw new Error(`Mapbox style ${r.status}`);
  const st: any = await r.json();
  const https = (u: string) => {
    if (typeof u !== "string" || !u.startsWith("mapbox://")) return u;
    if (u.startsWith("mapbox://sprites/")) return `https://api.mapbox.com/styles/v1/${u.slice("mapbox://sprites/".length)}/sprite?${t}`;
    if (u.startsWith("mapbox://fonts/")) return `https://api.mapbox.com/fonts/v1/${u.slice("mapbox://fonts/".length)}?${t}`;
    return `https://api.mapbox.com/v4/${u.slice("mapbox://".length)}.json?secure&${t}`;   // a tileset → its TileJSON
  };
  for (const src of Object.values<any>(st.sources ?? {})) if (src.url) src.url = https(src.url);
  if (typeof st.sprite === "string") st.sprite = https(st.sprite);
  if (st.glyphs) st.glyphs = https(st.glyphs);
  const mapboxOnly = /emissive|occlusion|z-elevate|-lut$|shadow|cast-shadows|flood-light|ground-attenuation|-use-theme$/;
  const clean = (o: any) => { if (o) for (const k of Object.keys(o)) if (mapboxOnly.test(k)) delete o[k]; };
  st.layers = (st.layers ?? []).map((l: any) => { delete l.slot; clean(l.paint); clean(l.layout); return l; });
  for (const k of ["fog", "lights", "imports", "schema", "models", "camera", "featuresets", "iconsets", "color-theme", "terrain", "projection"]) delete st[k];
  return st as ML.StyleSpecification;
}
/** Font for our own labels (cluster counts, ranks); it must exist in the active style's glyph set. */
export const labelFont = () => {
  const p = basemapProvider();
  return p === "protomaps" ? ["Noto Sans Medium"] : p === "mapbox" ? ["DIN Pro Bold", "Arial Unicode MS Bold"] : ["Noto Sans Bold"];
};
const basemapProvider = () => (style === OPENFREEMAP ? "openfreemap" : cfg.provider);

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
