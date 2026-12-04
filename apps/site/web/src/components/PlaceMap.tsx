/**
 * The map on a place page: its outline when we may keep one (drawn from open boundaries, credited under the map), and
 * pins for what's in it. Green pins are places you've been. MapLibre loads only when the map scrolls into view.
 */
import { createEffect, onCleanup, onSettled } from "solid-js";
import type * as maplibregl from "maplibre-gl";
import { whenNearView } from "~/lib/dom";
import { basemapFallback, basemapStyle } from "~/lib/basemap";
import { mapColors } from "~/lib/utils";
import { loadMapLibre, type MapLibre } from "~/lib/maplibre";
import { track } from "~/lib/track";

export type Pin = { id: string; name: string; lat: number; lng: number; slug?: string | null; visited?: boolean; label?: string | null };

export function PlaceMap(props: { outline?: any | null; pins: Pin[]; center?: { lat: number; lng: number } | null; zoom?: number; height?: number }) {
  let el!: HTMLDivElement;
  let map: maplibregl.Map | undefined, ml: MapLibre | undefined, ready = false, disposed = false, cancel: (() => void) | undefined;
  const pinsFc = () => ({ type: "FeatureCollection", features: props.pins.filter((p) => p.lat != null && p.lng != null).map((p) => ({ type: "Feature",
    geometry: { type: "Point", coordinates: [p.lng, p.lat] }, properties: { id: p.id, name: p.name, slug: p.slug ?? "", visited: p.visited ? 1 : 0, label: p.label ?? "" } })) });
  const outlineFc = () => ({ type: "FeatureCollection", features: props.outline ? [{ type: "Feature", geometry: props.outline, properties: {} }] : [] });
  const fit = () => {
    if (!map || !ml) return;
    const b = new ml.LngLatBounds();
    let any = false;
    const add = (c: number[]) => { b.extend(c as [number, number]); any = true; };
    if (props.outline) for (const ring of (props.outline.type === "Polygon" ? [props.outline.coordinates] : props.outline.coordinates).flat()) for (const c of ring) add(c);
    else for (const f of pinsFc().features) add(f.geometry.coordinates);
    if (any) map.fitBounds(b, { padding: 40, maxZoom: 15, duration: 0 });
    else if (props.center) map.jumpTo({ center: [props.center.lng, props.center.lat], zoom: props.zoom ?? 11 });
  };
  const sync = () => {
    if (!map || !ready) return;
    (map.getSource("outline") as maplibregl.GeoJSONSource)?.setData(outlineFc() as any);
    (map.getSource("pins") as maplibregl.GeoJSONSource)?.setData(pinsFc() as any);
    fit();
  };
  const init = () => {
    map = new ml!.Map({ container: el, style: basemapStyle(), center: props.center ? [props.center.lng, props.center.lat] : [0, 20], zoom: props.zoom ?? 2,
      attributionControl: { compact: true } });
    basemapFallback(map);
    map.addControl(new ml!.NavigationControl({ showCompass: false }), "top-right");
    map.on("load", () => {
      map!.addSource("outline", { type: "geojson", data: outlineFc() as any });
      const mc = mapColors();
      map!.addLayer({ id: "outline-fill", type: "fill", source: "outline", paint: { "fill-color": mc.area, "fill-opacity": 0.15 } });
      map!.addLayer({ id: "outline-line", type: "line", source: "outline", paint: { "line-color": mc.areaEdge, "line-width": 2 } });
      map!.addSource("pins", { type: "geojson", data: pinsFc() as any });
      map!.addLayer({ id: "pin", type: "circle", source: "pins", paint: { "circle-color": ["case", ["==", ["get", "visited"], 1], mc.been, mc.todo],
        "circle-radius": 6, "circle-stroke-width": 1.5, "circle-stroke-color": ["case", ["==", ["get", "visited"], 1], mc.beenEdge, mc.todoEdge] } });
      track("map_open");
      let panned = false;   // one "moved" per map: a reader exploring, not every frame of a drag
      map!.on("dragend", () => { if (!panned) { panned = true; track("map_pan"); } });
      map!.on("click", "pin", (e: any) => {
        track("pin_click");
        const p = e.features![0].properties;
        const box = document.createElement("div");
        const b = document.createElement("b"); b.textContent = p.name; box.append(b);
        if (p.label) { box.append(document.createElement("br")); const s = document.createElement("span"); s.style.opacity = ".7"; s.textContent = p.label; box.append(s); }
        if (p.slug) { box.append(document.createElement("br")); const a = document.createElement("a"); a.href = `/place/${p.slug}`; a.textContent = "Open its page →"; box.append(a); }
        new ml!.Popup({ closeButton: false, offset: 10 }).setLngLat(e.features![0].geometry.coordinates).setDOMContent(box).addTo(map!);
      });
      map!.on("mouseenter", "pin", () => (map!.getCanvas().style.cursor = "pointer"));
      map!.on("mouseleave", "pin", () => (map!.getCanvas().style.cursor = ""));
      ready = true;
      sync();
    });
  };
  onSettled(() => { cancel = whenNearView(el, () => { loadMapLibre().then((m) => { if (disposed) return; ml = m; init(); }); }); });
  createEffect(() => [props.outline, props.pins], () => sync());
  onCleanup(() => { disposed = true; cancel?.(); map?.remove(); });
  return <div ref={el} data-testid="place-map" class="w-full overflow-hidden rounded-2xl border" style={{ height: `${props.height ?? 340}px` }} />;
}
