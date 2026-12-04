import { createEffect, onCleanup, onSettled } from "solid-js";
import type * as maplibregl from "maplibre-gl";
import { whenNearView } from "~/lib/dom";
import { basemapFallback, basemapStyle } from "~/lib/basemap";
import { mapColors } from "~/lib/utils";
import { loadMapLibre, type MapLibre } from "~/lib/maplibre";

type Pt = { id: string; lat: number; lng: number; venue?: string; at?: string; city?: string };

/**
 * A route on a map: its checkins in order, with the first and last stops marked. With `active` (a stop's index), that
 * stop is ringed and the route so far is drawn solid, and the map follows it when it leaves the view (the day replay).
 */
export function TripMap(props: { checkins: Pt[]; height?: number; active?: number | null }) {
  let el!: HTMLDivElement;
  let map: maplibregl.Map | undefined;
  let ml: MapLibre | undefined;
  let ready = false;
  let disposed = false;
  let cancel: (() => void) | undefined;

  const draw = () => {
    if (!map || !ready) return;
    const pts = props.checkins.filter((c) => c.lat != null && c.lng != null);
    const line = { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: pts.map((c) => [c.lng, c.lat]) } };
    const stops = pts.map((c, i) => ({ type: "Feature", properties: { ...c, n: i + 1, edge: i === 0 ? 1 : i === pts.length - 1 ? 2 : 0 },
      geometry: { type: "Point", coordinates: [c.lng, c.lat] } }));
    (map.getSource("route") as maplibregl.GeoJSONSource).setData({ type: "FeatureCollection", features: [line] } as any);
    drawActive();
    (map.getSource("stops") as maplibregl.GeoJSONSource).setData({ type: "FeatureCollection", features: stops } as any);
    if (pts.length) {
      const b = new ml!.LngLatBounds();
      pts.forEach((c) => b.extend([c.lng, c.lat]));
      map.fitBounds(b, { padding: 48, maxZoom: 13, duration: 0 });
    }
  };

  /** The replay's current stop and the route walked so far. */
  const drawActive = () => {
    if (!map || !ready || !map.getSource("now")) return;
    const pts = props.checkins.filter((c) => c.lat != null && c.lng != null), i = props.active;
    const cur = i != null && i >= 0 ? pts[Math.min(i, pts.length - 1)] : null;
    (map.getSource("now") as maplibregl.GeoJSONSource).setData({ type: "FeatureCollection",
      features: cur ? [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [cur.lng, cur.lat] } }] : [] } as any);
    (map.getSource("walked") as maplibregl.GeoJSONSource).setData({ type: "FeatureCollection", features: cur ? [{ type: "Feature", properties: {},
      geometry: { type: "LineString", coordinates: pts.slice(0, Math.min(i!, pts.length - 1) + 1).map((c) => [c.lng, c.lat]) } }] : [] } as any);
    if (cur && !map.getBounds().contains([cur.lng, cur.lat])) map.easeTo({ center: [cur.lng, cur.lat], duration: 600 });
  };

  const init = () => {
    map = new ml!.Map({ container: el, style: basemapStyle(), center: [10, 30], zoom: 1.3,
      attributionControl: { compact: true } });
    basemapFallback(map);
    map.addControl(new ml!.NavigationControl({ showCompass: false }), "top-right");
    map.on("load", () => {
      const mc = mapColors();
      map!.addSource("route", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map!.addLayer({ id: "route", type: "line", source: "route", layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": mc.route, "line-width": 3, "line-opacity": 0.75, "line-dasharray": [2, 1.4] } });
      map!.addSource("walked", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map!.addLayer({ id: "walked", type: "line", source: "walked", layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": mc.route, "line-width": 4 } });
      map!.addSource("stops", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map!.addLayer({ id: "stops", type: "circle", source: "stops",
        paint: { "circle-color": ["match", ["get", "edge"], 2, mc.navy, mc.been],   // stops are waypoints; the last one is navy
          "circle-radius": ["match", ["get", "edge"], 0, 5, 8], "circle-stroke-width": 2, "circle-stroke-color": mc.beenEdge } });
      map!.addSource("now", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map!.addLayer({ id: "now", type: "circle", source: "now",
        paint: { "circle-color": mc.todo, "circle-radius": 11, "circle-opacity": 0.9, "circle-stroke-width": 3, "circle-stroke-color": mc.halo } });
      map!.on("click", "stops", (e: any) => {
        const p = e.features[0].properties;
        new ml!.Popup({ closeButton: false, offset: 10 }).setLngLat(e.features[0].geometry.coordinates)
          .setHTML(`<b>${p.n}. ${p.venue ?? ""}</b><br><span style="opacity:.7">${p.city ?? ""} · ${p.at ?? ""}</span>`).addTo(map!);
      });
      map!.on("mouseenter", "stops", () => (map!.getCanvas().style.cursor = "pointer"));
      map!.on("mouseleave", "stops", () => (map!.getCanvas().style.cursor = ""));
      ready = true;
      draw();
    });
  };
  onSettled(() => { cancel = whenNearView(el, () => { loadMapLibre().then((m) => { if (disposed) return; ml = m; init(); }); }); });
  createEffect(() => props.checkins, () => draw());
  createEffect(() => props.active, () => drawActive());
  onCleanup(() => { disposed = true; cancel?.(); map?.remove(); });
  return <div ref={el} class="w-full overflow-hidden rounded-xl" style={{ height: `${props.height ?? 380}px` }} />;
}
