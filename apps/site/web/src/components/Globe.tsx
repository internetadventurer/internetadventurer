import { createEffect, onCleanup, onSettled } from "solid-js";
import type * as maplibregl from "maplibre-gl";
import countriesUrl from "~/data/countries-globe.json?url";
import { whenNearView } from "~/lib/dom";
import { loadMapLibre, type MapLibre } from "~/lib/maplibre";
import { night } from "~/lib/utils";

type GlobeCountry = { cc: string; iso_n3: string | null; name: string; checkins: number; places: number;
  best_total: number; best_seen: number; saved_left: number; first: number | null };

/**
 * World countries: Natural Earth 1:50m (world-atlas), simplified to 15% of its points with every shape kept, so small
 * islands still show (58 KB compressed instead of 236 KB). Regenerate with
 *   npx mapshaper node_modules/world-atlas/countries-50m.json -simplify 15% keep-shapes \
 *     -o src/data/countries-globe.json format=topojson quantization=100000 target=countries
 * Fetched with the globe, never with the app shell.
 */
let shapes: Promise<any> | undefined;
// fetched as a plain JSON file (cached, compressed, and parsed far faster than a 750 kB JavaScript module)
export const loadShapes = () => (shapes ??= Promise.all([fetch(countriesUrl).then((r) => r.json()), import("topojson-client")])
  .then(([topo, tc]) => tc.feature(topo, topo.objects.countries)));

const fmt = new Intl.NumberFormat();

/**
 * 3D globe hero: countries you've been to glow green (brighter = more checkins), countries where best places
 * are still waiting glow blue (deeper = more of them), everything else stays dark. Spins slowly until touched;
 * click a country to open it in the Atlas.
 */
export function Globe(props: { countries?: GlobeCountry[]; height?: number; onPick?: (cc: string) => void }) {
  let el!: HTMLDivElement;
  let map: maplibregl.Map | undefined;
  let ml: MapLibre | undefined;
  let popup: maplibregl.Popup | undefined;
  let cancel: (() => void) | undefined;
  let disposed = false;
  let spin = true;
  let idleTimer: number | undefined;
  let raf = 0;
  const reduced = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  const data = async () => {
    const fc = await loadShapes();
    const by = new Map((props.countries ?? []).filter((c) => c.iso_n3).map((c) => [c.iso_n3!, c]));
    const maxCk = Math.max(1, ...(props.countries ?? []).map((c) => c.checkins));
    const maxBest = Math.max(1, ...(props.countries ?? []).map((c) => c.best_total - c.best_seen));
    return { type: "FeatureCollection", features: fc.features.map((f: any, i: number) => {
      const c = by.get(String(f.id).padStart(3, "0"));
      return { ...f, id: i, properties: { name: c?.name ?? f.properties.name, cc: c?.cc ?? "",
        been: c && c.checkins > 0 ? 1 : 0,
        heat: c?.checkins ? Math.log1p(c.checkins) / Math.log1p(maxCk) : 0,
        waiting: c ? Math.sqrt(Math.max(0, c.best_total - c.best_seen)) / Math.sqrt(maxBest) : 0,
        checkins: c?.checkins ?? 0, places: c?.places ?? 0, best_total: c?.best_total ?? 0, best_seen: c?.best_seen ?? 0,
        saved_left: c?.saved_left ?? 0, first: c?.first ?? null } };
    }) };
  };

  const rotate = () => {
    if (!map || !spin || reduced || disposed) return;
    const c = map.getCenter();
    map.setCenter([((c.lng + 0.06 + 540) % 360) - 180, c.lat]);
    raf = requestAnimationFrame(rotate);
  };
  const pause = () => {
    spin = false; cancelAnimationFrame(raf); clearTimeout(idleTimer);
    idleTimer = window.setTimeout(() => { spin = true; rotate(); }, 6000);
  };

  const init = async () => {
    const fc = await data();
    if (disposed || !ml) return;
    map = new ml.Map({
      container: el, attributionControl: false, center: [10, 28], zoom: 1.35, minZoom: 0.8, maxZoom: 5,
      scrollZoom: false, dragRotate: false, pitchWithRotate: false,
      style: {
        version: 8, projection: { type: "globe" },
        sky: { "atmosphere-blend": 1, "sky-color": night("navy"), "horizon-color": night("sky"), "fog-color": night("navy") } as any,
        sources: { countries: { type: "geojson", data: fc as any } },
        layers: [
          { id: "ocean", type: "background", paint: { "background-color": night("paper") } },
          { id: "land", type: "fill", source: "countries", paint: {
            "fill-color": ["case",
              ["==", ["get", "been"], 1], ["interpolate", ["linear"], ["get", "heat"], 0, night("sky"), 1, night("sky-ink")],
              [">", ["get", "waiting"], 0], ["interpolate", ["linear"], ["get", "waiting"], 0, night("navy"), 1, night("beacon-soft")],
              night("contour")],
            "fill-opacity": ["case", ["boolean", ["feature-state", "hover"], false], 1, 0.92] } },
          { id: "borders", type: "line", source: "countries", paint: { "line-color": "rgba(255,255,255,0.18)", "line-width": 0.5 } },
          { id: "hover", type: "line", source: "countries", paint: { "line-color": night("ink"),
            "line-width": ["case", ["boolean", ["feature-state", "hover"], false], 1.6, 0] } },
        ],
      } as any,
    });
    popup = new ml.Popup({ closeButton: false, closeOnClick: false, offset: 10, className: "globe-pop" });
    let hovered: number | undefined;
    map.on("mousemove", "land", (e: any) => {
      const f = e.features[0];
      if (hovered !== undefined) map!.setFeatureState({ source: "countries", id: hovered }, { hover: false });
      hovered = f.id; map!.setFeatureState({ source: "countries", id: hovered! }, { hover: true });
      map!.getCanvas().style.cursor = f.properties.cc ? "pointer" : "";
      const p = f.properties;
      const lines = p.been
        ? `${fmt.format(p.checkins)} checkins · ${fmt.format(p.places)} places${p.first ? ` · since ${new Date(p.first * 1000).getFullYear()}` : ""}`
        : p.best_total ? `not yet · ${fmt.format(p.best_total - p.best_seen)} best places waiting` : "not yet";
      popup!.setLngLat(e.lngLat).setHTML(`<b>${p.name}</b><br><span style="opacity:.75">${lines}</span>`).addTo(map!);
    });
    map.on("mouseleave", "land", () => {
      if (hovered !== undefined) map!.setFeatureState({ source: "countries", id: hovered }, { hover: false });
      hovered = undefined; popup?.remove(); map!.getCanvas().style.cursor = "";
    });
    map.on("click", "land", (e: any) => { const cc = e.features[0].properties.cc; if (cc) props.onPick?.(cc); });
    for (const ev of ["mousedown", "touchstart", "wheel"] as const) map.on(ev, pause);
    map.on("load", () => rotate());
  };

  onSettled(() => {
    cancel = whenNearView(el, () => { loadMapLibre().then((m) => { if (!disposed) { ml = m; init(); } }); });
    createEffect(() => props.countries, () => {
      if (!map?.isStyleLoaded()) return;
      void data().then((fc) => (map?.getSource("countries") as maplibregl.GeoJSONSource | undefined)?.setData(fc as any));
    });
  });
  onCleanup(() => { disposed = true; cancelAnimationFrame(raf); clearTimeout(idleTimer); cancel?.(); popup?.remove(); map?.remove(); });
  return <div ref={el} class="h-full w-full" style={{ height: props.height ? `${props.height}px` : "100%" }} />;
}
