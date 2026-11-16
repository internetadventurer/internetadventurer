/**
 * MapLibre (~800 kB) loads on first use, not with the app shell: pages without a map never download it,
 * and every map shares one copy (and one worker) once loaded.
 */
import type * as ML from "maplibre-gl";
import { prepareBasemap } from "./basemap";
export type MapLibre = typeof ML;

let loading: Promise<MapLibre> | undefined;
export function loadMapLibre(): Promise<MapLibre> {
  return (loading ??= Promise.all([
    import("maplibre-gl"),
    import("maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url"),
    import("maplibre-gl/dist/maplibre-gl.css"),   // with the map, not in every page's render-blocking CSS
  ]).then(([ml, worker]) => {
    // MapLibre 6 ships its worker as a separate ES module; let Vite bundle it and point MapLibre at it.
    ml.setWorkerUrl(worker.default);
    return prepareBasemap(ml).then(() => ml);
  }));
}
