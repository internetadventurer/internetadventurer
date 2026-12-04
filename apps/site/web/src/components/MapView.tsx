import { createEffect, onCleanup, onSettled } from "solid-js";
import { venueUrl } from "~/lib/fsq";
import type * as maplibregl from "maplibre-gl";
import { whenNearView } from "~/lib/dom";
import { brand, mapColors, ramp as brandRamp } from "~/lib/utils";
import { basemapFallback, basemapStyle, labelFont } from "~/lib/basemap";
import { loadMapLibre, type MapLibre } from "~/lib/maplibre";
type GeoJSONSource = maplibregl.GeoJSONSource;

type FC = { type: "FeatureCollection"; features: any[] };
export type Bounds = { w: number; s: number; e: number; n: number };
export type Heat = { data?: FC; weight: any; colors: string[]; radius?: number };
export const inBounds = (lng: number, lat: number, b: Bounds) =>
  lat >= b.s && lat <= b.n && (b.w <= b.e ? lng >= b.w && lng <= b.e : lng >= b.w || lng <= b.e);

const ramp = (colors: string[]): any => {
  const stops: any[] = ["interpolate", ["linear"], ["heatmap-density"], 0, "rgba(0,0,0,0)"];
  colors.forEach((c, i) => stops.push(0.15 + (0.85 * i) / Math.max(1, colors.length - 1), c));
  return stops;
};

/**
 * Clustered map of places with an optional heatmap overlay.
 * mode "checkins": bubbles sized by checkin count. mode "places": green = visited, blue = still to go.
 * onBounds fires with the visible area after every pan/zoom so callers can scope tables to the view.
 * Free OpenFreeMap vector tiles (no key).
 */
export function MapView(props: {
  data?: FC; mode: "checkins" | "places"; height?: number; onPick?: (id: string) => void;
  heat?: Heat; showPoints?: boolean; onBounds?: (b: Bounds) => void; onView?: (v: { lat: number; lng: number; zoom: number }) => void; flyTo?: { lng: number; lat: number; zoom?: number; key?: unknown };
  fitOnData?: boolean;
  /** draw numbered pins (1–10) for the best-ranked places in view; features need a numeric `rank` (1 = best) */
  ranked?: boolean;
}) {
  let el!: HTMLDivElement;
  let map: maplibregl.Map | undefined;
  let ml: MapLibre | undefined;
  let ready = false;
  let fitted = false;
  let cancel: (() => void) | undefined;
  const emitBounds = () => {
    setRanked();
    if (map && props.onView) { const c = map.getCenter(); props.onView({ lat: c.lat, lng: c.lng, zoom: map.getZoom() }); }
    if (!map || !props.onBounds) return;
    const b = map.getBounds();
    props.onBounds({ w: b.getWest(), s: b.getSouth(), e: b.getEast(), n: b.getNorth() });
  };
  const setRanked = () => {
    if (!map || !ready || !props.ranked) return;
    const b = map.getBounds();
    const box = { w: b.getWest(), s: b.getSouth(), e: b.getEast(), n: b.getNorth() };
    const top = (props.data?.features ?? [])
      .filter((f) => f.properties?.rank && inBounds(f.geometry.coordinates[0], f.geometry.coordinates[1], box))
      .sort((a, b2) => a.properties.rank - b2.properties.rank).slice(0, 10)
      .map((f, i) => ({ ...f, properties: { ...f.properties, vr: i + 1 } }));
    (map.getSource("ranked") as GeoJSONSource)?.setData({ type: "FeatureCollection", features: top.reverse() } as any);
  };
  const fit = (fc: FC) => {
    if (!map || !fc.features.length) return;
    const b = new ml!.LngLatBounds();
    fc.features.slice(0, 8000).forEach((f) => b.extend(f.geometry.coordinates));
    map.fitBounds(b, { padding: 40, maxZoom: 13, duration: 600 });
  };
  const setPoints = () => {
    if (!map || !ready || !props.data) return;
    (map.getSource("pts") as GeoJSONSource)?.setData(props.data as any);
    if (props.fitOnData !== false || !fitted) { fit(props.data); fitted = true; }
    setRanked();
  };
  const setHeat = () => {
    if (!map || !ready || !props.heat?.data) return;
    (map.getSource("heat") as GeoJSONSource)?.setData(props.heat.data as any);
  };
  const applyStyle = () => {
    if (!map || !ready) return;
    const vis = props.showPoints === false ? "none" : "visible";
    for (const l of ["clusters", "cluster-count", "pt"]) map.setLayoutProperty(l, "visibility", vis);
    if (props.heat) {
      map.setLayoutProperty("heat", "visibility", "visible");
      map.setPaintProperty("heat", "heatmap-weight", props.heat.weight);
      map.setPaintProperty("heat", "heatmap-color", ramp(props.heat.colors));
      map.setPaintProperty("heat", "heatmap-radius", ["interpolate", ["linear"], ["zoom"], 0, (props.heat.radius ?? 14) * 0.6, 6, props.heat.radius ?? 14, 12, (props.heat.radius ?? 14) * 2.2]);
    } else if (map.getLayer("heat")) map.setLayoutProperty("heat", "visibility", "none");
  };
  const init = () => {
    map = new ml!.Map({
      container: el, style: basemapStyle(), center: [10, 30], zoom: 1.3,
      attributionControl: { compact: true },
    });
    basemapFallback(map);
    map.on("moveend", emitBounds);   // attached now, not on "load": pan/zoom still report if the base map can't load
    map.addControl(new ml!.NavigationControl({ showCompass: false }), "top-right");
    map.on("load", () => {
      const mc = mapColors();   // read once per map: the theme showing when it was drawn
      map!.addSource("heat", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map!.addLayer({ id: "heat", type: "heatmap", source: "heat", layout: { visibility: "none" },
        paint: { "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 0, 0.6, 9, 2.2], "heatmap-opacity": 0.85,
          "heatmap-weight": 1, "heatmap-color": ramp(brandRamp("sky").slice(1)), "heatmap-radius": 14 } });
      map!.addSource("pts", {
        type: "geojson", data: { type: "FeatureCollection", features: [] }, cluster: true, clusterRadius: 44, clusterMaxZoom: 14,
        clusterProperties: props.mode === "checkins" ? { total: ["+", ["get", "n"]] } : { visited: ["+", ["get", "visited"]] },
      });
      map!.addLayer({ id: "clusters", type: "circle", source: "pts", filter: ["has", "point_count"],
        paint: { "circle-color": ["step", ["get", "point_count"], mc.area, 50, mc.areaEdge, 500, mc.navy],
          "circle-radius": ["step", ["get", "point_count"], 14, 25, 18, 200, 24, 2000, 32], "circle-opacity": 0.85,
          "circle-stroke-width": 3, "circle-stroke-color": mc.halo, "circle-stroke-opacity": 0.6 } });
      map!.addLayer({ id: "cluster-count", type: "symbol", source: "pts", filter: ["has", "point_count"],
        layout: { "text-field": ["get", "point_count_abbreviated"], "text-size": 11, "text-font": labelFont() },
        paint: { "text-color": ["step", ["get", "point_count"], brand("on-sky"), 50, mc.paper, 500, brand("on-navy")] } });
      map!.addLayer({ id: "pt", type: "circle", source: "pts", filter: ["!", ["has", "point_count"]],
        paint: props.mode === "checkins"
          ? { "circle-color": ["case", ["==", ["get", "private"], 1], mc.quiet, mc.been],
              "circle-radius": ["interpolate", ["linear"], ["get", "n"], 1, 4, 10, 7, 100, 12, 1000, 18],
              "circle-opacity": 0.85, "circle-stroke-width": 1.5, "circle-stroke-color": mc.beenEdge }
          : { "circle-color": ["case", ["==", ["get", "visited"], 1], mc.been, mc.todo],
              "circle-radius": ["case", ["==", ["get", "top"], 1], 7, 5], "circle-stroke-width": 1.5,
              "circle-stroke-color": ["case", ["==", ["get", "visited"], 1], mc.beenEdge, mc.todoEdge] } });
      map!.addSource("ranked", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map!.addLayer({ id: "ranked-pin", type: "circle", source: "ranked",
        paint: { "circle-color": ["case", ["==", ["get", "visited"], 1], mc.been, mc.todo], "circle-radius": 11,
          "circle-stroke-width": 2.5, "circle-stroke-color": ["case", ["==", ["get", "visited"], 1], mc.beenEdge, mc.todoEdge] } });
      map!.addLayer({ id: "ranked-num", type: "symbol", source: "ranked",
        layout: { "text-field": ["to-string", ["get", "vr"]], "text-size": 11, "text-font": labelFont(),
          "text-allow-overlap": true, "icon-allow-overlap": true },
        paint: { "text-color": ["case", ["==", ["get", "visited"], 1], brand("on-beacon"), brand("on-action")] } });
      map!.on("click", "clusters", async (e: any) => {
        const f = e.features![0] as any;
        const zoom = await (map!.getSource("pts") as GeoJSONSource).getClusterExpansionZoom(f.properties.cluster_id);
        map!.easeTo({ center: f.geometry.coordinates, zoom });
      });
      const popup = (f: any) => {
        const p = f.properties;
        const head = p.vr ? `<span class="font-bold text-sky-ink">#${p.vr} in view</span><br>` : "";
        const html = props.mode === "checkins"
          ? `<b>${p.name}</b><br><span style="opacity:.7">${p.category} · ${p.city}</span><br>${p.n} checkins`
          : `${head}<b>${p.name}</b><br><span style="opacity:.7">${p.category} · ${p.city}</span><br>★ ${p.rating} · ${p.ratings} ratings · ${p.visited ? '<span class="text-beacon-ink">✓ visited</span>' : "to go"}`;
        new ml!.Popup({ closeButton: false, offset: 12 }).setLngLat(f.geometry.coordinates)
          // only venues link to Foursquare (country, region and trip pins carry other ids)
          .setHTML(html + (/^[0-9a-f]{24}$/i.test(String(p.id)) ? `<br><a href="${venueUrl(String(p.id))}" target="_blank" rel="noopener">Open on Foursquare ↗</a>`
            + ` · <a href="/api/v1/gmaps/${String(p.id)}" target="_blank" rel="noopener">Google Maps ↗</a>` : "")).addTo(map!);
        props.onPick?.(p.id);
      };
      map!.on("click", "pt", (e: any) => popup(e.features![0]));
      map!.on("click", "ranked-pin", (e: any) => popup(e.features![0]));
      for (const l of ["clusters", "pt", "ranked-pin"]) {
        map!.on("mouseenter", l, () => (map!.getCanvas().style.cursor = "pointer"));
        map!.on("mouseleave", l, () => (map!.getCanvas().style.cursor = ""));
      }
      ready = true;
      applyStyle();
      setPoints();
      setHeat();
      emitBounds();
    });
  };
  let disposed = false;
  // load MapLibre only when a map is actually on screen
  onSettled(() => { cancel = whenNearView(el, () => { loadMapLibre().then((m) => { if (disposed) return; ml = m; init(); }); }); });
  // Solid 2 effects: compute (tracked) → apply (side effects)
  createEffect(() => props.data, () => setPoints());
  createEffect(() => props.heat?.data, () => setHeat());
  createEffect(() => [props.heat?.weight, props.heat?.colors, props.showPoints], () => applyStyle());
  createEffect(() => props.flyTo, (t) => {
    if (t && map && ready) map.flyTo({ center: [t.lng, t.lat], zoom: t.zoom ?? 11, duration: 1200 });
  });
  onCleanup(() => { disposed = true; cancel?.(); map?.remove(); });
  return <div ref={el} class="w-full overflow-hidden rounded-xl" style={{ height: `${props.height ?? 420}px` }} />;
}
