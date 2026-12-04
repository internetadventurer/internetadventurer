import { createEffect, onCleanup, onSettled } from "solid-js";
import type * as maplibregl from "maplibre-gl";
import { whenNearView } from "~/lib/dom";
import { basemapFallback, basemapStyle, labelFont } from "~/lib/basemap";
import { loadMapLibre, type MapLibre } from "~/lib/maplibre";
import { brand, mapColors } from "~/lib/utils";

type FC = { type: "FeatureCollection"; features: any[] };
export type ChoroMode = "been" | "best";

/**
 * Shaded boundaries: green = been there (deeper green = more of its best places seen),
 * blues = not yet (ice → navy by how many best places are waiting). Click an area to drill in.
 * Optional `points` draw numbered pins for the best places (top 10 by `rank`).
 */
export function ChoroplethMap(props: {
  shapes?: FC; mode?: ChoroMode; height?: number; onSelect?: (key: string, props: any) => void; points?: FC; selected?: string;
  /** what the map shows after every pan, zoom or fit (for "Open this area in Google Maps") */
  onView?: (v: { lat: number; lng: number; zoom: number }) => void;
}) {
  let el!: HTMLDivElement;
  let map: maplibregl.Map | undefined;
  let ready = false;
  let cancel: (() => void) | undefined;
  let hovered: number | string | undefined;
  let ml: MapLibre | undefined;
  let popup: maplibregl.Popup | undefined;

  const maxBest = () => Math.max(1, ...(props.shapes?.features ?? []).map((f) => f.properties.best_total || 0));
  const fill = (): any => {
    const m = maxBest();
    const blue = ["interpolate", ["linear"], ["sqrt", ["coalesce", ["get", "best_total"], 0]],
      0, brand("navy-soft"), Math.sqrt(m) * 0.25, brand("contour"), Math.sqrt(m) * 0.6, brand("field-border"), Math.sqrt(m), brand("navy-ink")];
    const green = props.mode === "best"
      ? ["interpolate", ["linear"], ["coalesce", ["get", "best_pct"], 0], 0, brand("sky-soft"), 50, brand("sky"), 100, brand("sky-ink")]
      : ["interpolate", ["linear"], ["coalesce", ["get", "best_pct"], 0], 0, brand("sky"), 100, brand("sky-ink")];
    return ["case", ["==", ["get", "been"], 1], green, blue];
  };
  const fit = () => {
    if (!map || !props.shapes?.features.length) return;
    const b = new ml!.LngLatBounds();
    const walk = (c: any) => (typeof c[0] === "number" ? b.extend(c as [number, number]) : c.forEach(walk));
    props.shapes.features.forEach((f) => walk(f.geometry.coordinates));
    map.fitBounds(b, { padding: 30, maxZoom: 9, duration: 600 });
  };
  const setShapes = () => {
    if (!map || !ready || !props.shapes) return;
    (map.getSource("areas") as maplibregl.GeoJSONSource).setData(props.shapes as any);
    map.setPaintProperty("area-fill", "fill-color", fill());
    fit();
  };
  const setPoints = () => {
    if (!map || !ready) return;
    const top = (props.points?.features ?? []).filter((f) => f.properties.rank <= 10)
      .map((f) => ({ ...f, properties: { ...f.properties, vr: f.properties.rank } })).reverse();
    (map.getSource("pins") as maplibregl.GeoJSONSource).setData({ type: "FeatureCollection", features: top } as any);
  };
  const init = () => {
    map = new ml!.Map({ container: el, style: basemapStyle(), center: [10, 30],
      zoom: 1.3, attributionControl: { compact: true } });
    basemapFallback(map);
    map.on("moveend", () => { const c = map!.getCenter(); props.onView?.({ lat: c.lat, lng: c.lng, zoom: map!.getZoom() }); });
    map.addControl(new ml!.NavigationControl({ showCompass: false }), "top-right");
    map.on("load", () => {
      const firstLabel = map!.getStyle().layers.find((l) => l.type === "symbol")?.id;
      map!.addSource("areas", { type: "geojson", data: { type: "FeatureCollection", features: [] }, generateId: true });
      map!.addLayer({ id: "area-fill", type: "fill", source: "areas",
        paint: { "fill-color": fill(), "fill-opacity": ["case", ["boolean", ["feature-state", "hover"], false], 0.92, 0.72] } }, firstLabel);
      map!.addLayer({ id: "area-line", type: "line", source: "areas",
        paint: { "line-color": ["case", ["boolean", ["feature-state", "hover"], false], brand("ink"), brand("paper")],
          "line-width": ["case", ["boolean", ["feature-state", "hover"], false], 2.5, 0.8] } }, firstLabel);
      map!.addSource("pins", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map!.addLayer({ id: "pin", type: "circle", source: "pins",
        paint: { "circle-color": ["case", ["==", ["get", "visited"], 1], mapColors().been, mapColors().todo], "circle-radius": 11,
          "circle-stroke-width": 2.5, "circle-stroke-color": ["case", ["==", ["get", "visited"], 1], mapColors().beenEdge, mapColors().todoEdge] } });
      map!.addLayer({ id: "pin-num", type: "symbol", source: "pins",
        layout: { "text-field": ["to-string", ["get", "vr"]], "text-size": 11, "text-font": labelFont(), "text-allow-overlap": true },
        paint: { "text-color": ["case", ["==", ["get", "visited"], 1], brand("on-beacon"), brand("on-action")] } });
      map!.on("mousemove", "area-fill", (e: any) => {
        const f = e.features[0];
        if (hovered !== undefined) map!.setFeatureState({ source: "areas", id: hovered }, { hover: false });
        hovered = f.id;
        map!.setFeatureState({ source: "areas", id: hovered! }, { hover: true });
        map!.getCanvas().style.cursor = "pointer";
        const p = f.properties;
        popup!.setLngLat(e.lngLat).setHTML(
          `<b>${p.name}</b><br>` +
          (p.been ? `<span class="font-semibold text-sky-ink">✓ Been there</span> · ${p.checkins} checkins` : `<span class="font-semibold text-muted">Not yet</span>`) +
          `<br>${p.best_total ? `${p.best_seen}/${p.best_total} best places seen` : "no best places listed"}` +
          (p.saved_left ? ` · ${p.saved_left} saved to go` : "") + (p.top && p.top !== "null" ? `<br><span style="opacity:.7">#1 ${p.top}</span>` : "")).addTo(map!);
      });
      map!.on("mouseleave", "area-fill", () => {
        if (hovered !== undefined) map!.setFeatureState({ source: "areas", id: hovered }, { hover: false });
        hovered = undefined; map!.getCanvas().style.cursor = ""; popup?.remove();
      });
      map!.on("click", "area-fill", (e: any) => { popup?.remove(); props.onSelect?.(e.features[0].properties.key, e.features[0].properties); });
      ready = true;
      setShapes();
      setPoints();
    });
  };
  let disposed = false;
  // load MapLibre only when a map is actually on screen
  onSettled(() => { cancel = whenNearView(el, () => { loadMapLibre().then((m) => { if (disposed) return; ml = m; popup = new m.Popup({ closeButton: false, closeOnClick: false, offset: 8, className: "choro-pop" }); init(); }); }); });
  createEffect(() => [props.shapes, props.mode], () => setShapes());
  createEffect(() => props.points, () => setPoints());
  onCleanup(() => { disposed = true; cancel?.(); popup?.remove(); map?.remove(); });
  return <div ref={el} class="w-full overflow-hidden rounded-xl" style={{ height: `${props.height ?? 480}px` }} />;
}

/** legend chips for the choropleth */
export function ChoroLegend(props: { mode?: ChoroMode }) {
  return (
    <div class="flex flex-wrap items-center gap-3 text-[11px] text-muted">
      <span class="inline-flex items-center gap-1.5"><span class="h-2.5 w-5 rounded-sm" style={{ background: `linear-gradient(90deg,${brand("sky-soft")},${brand("sky")},${brand("sky-ink")})` }} />Been there{props.mode === "best" ? " (by % of best places seen)" : ""}</span>
      <span class="inline-flex items-center gap-1.5"><span class="h-2.5 w-5 rounded-sm" style={{ background: `linear-gradient(90deg,${brand("navy-soft")},${brand("contour")},${brand("field-border")},${brand("navy-ink")})` }} />not yet · darker = more best places waiting</span>
      <span class="inline-flex items-center gap-1.5"><span class="grid h-4 w-4 place-items-center rounded-full bg-action text-[9px] font-bold text-on-action">1</span>top 10 places</span>
    </div>
  );
}
