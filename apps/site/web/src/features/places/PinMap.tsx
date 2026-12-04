/**
 * One draggable pin on a map: drag it, or tap the map to move it there. MapLibre loads only when the map is near the
 * screen. The coordinates are also plain fields beside it (in the editor), so nothing depends on the map.
 */
import { createEffect, onCleanup, onSettled } from "solid-js";
import type * as maplibregl from "maplibre-gl";
import { whenNearView } from "~/lib/dom";
import { basemapFallback, basemapStyle } from "~/lib/basemap";
import { mapColors } from "~/lib/utils";
import { loadMapLibre } from "~/lib/maplibre";

export function PinMap(props: { lat: number | null; lng: number | null; onMove: (lat: number, lng: number) => void; height?: number; label?: string }) {
  let el!: HTMLDivElement;
  let map: maplibregl.Map | undefined, marker: maplibregl.Marker | undefined, disposed = false, cancel: (() => void) | undefined;
  const has = () => props.lat != null && props.lng != null;
  const place = (ml: typeof maplibregl) => {
    if (!map || !has()) return;
    const at: [number, number] = [props.lng!, props.lat!];
    if (!marker) {
      marker = new ml.Marker({ draggable: true, color: mapColors().been }).setLngLat(at).addTo(map);
      marker.on("dragend", () => { const p = marker!.getLngLat(); props.onMove(round(p.lat), round(p.lng)); });
    } else marker.setLngLat(at);
    if (!map.getBounds().contains(at)) map.easeTo({ center: at, duration: 0 });
  };
  let ml: typeof maplibregl | undefined;
  onSettled(() => {
    cancel = whenNearView(el, () => {
      loadMapLibre().then((m) => {
        if (disposed) return;
        ml = m as unknown as typeof maplibregl;
        map = new m.Map({ container: el, style: basemapStyle(), center: has() ? [props.lng!, props.lat!] : [0, 20], zoom: has() ? 16 : 1.5,
          attributionControl: { compact: true } });
        basemapFallback(map);
        map.addControl(new m.NavigationControl({ showCompass: false }), "top-right");
        map.on("click", (e) => props.onMove(round(e.lngLat.lat), round(e.lngLat.lng)));
        map.on("load", () => place(ml!));
      });
    });
  });
  createEffect(() => [props.lat, props.lng], () => { if (ml) place(ml); });
  onCleanup(() => { disposed = true; cancel?.(); map?.remove(); });
  return <div ref={el} role="application" aria-label={props.label ?? "Map: drag the pin or tap where the place is"} data-testid="pin-map"
    class="w-full overflow-hidden rounded-2xl border" style={{ height: `${props.height ?? 220}px` }} />;
}
const round = (n: number) => Math.round(n * 1e6) / 1e6;
