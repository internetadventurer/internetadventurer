import { createEffect, onCleanup, onSettled } from "solid-js";
import type * as maplibregl from "maplibre-gl";
import { loadShapes } from "~/components/Globe";
import { whenNearView } from "~/lib/dom";
import { loadMapLibre, type MapLibre } from "~/lib/maplibre";
import { night } from "~/lib/utils";

export type Pt = { lat: number; lng: number };
export type GlobeApi = { spinTo: (p: Pt, ms?: number) => Promise<void>; fly: (p: Pt, zoom?: number) => void; reset: () => void };

/** Points along the great circle between two places (so the line from your guess bends the right way on the globe). */
function arc(a: Pt, b: Pt, n = 64): number[][] {
  const r = Math.PI / 180, toV = (p: Pt) => [Math.cos(p.lat * r) * Math.cos(p.lng * r), Math.cos(p.lat * r) * Math.sin(p.lng * r), Math.sin(p.lat * r)];
  const va = toV(a), vb = toV(b);
  const d = Math.acos(Math.min(1, Math.max(-1, va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2])));
  if (d < 1e-6) return [[a.lng, a.lat], [b.lng, b.lat]];
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, A = Math.sin((1 - t) * d) / Math.sin(d), B = Math.sin(t * d) / Math.sin(d);
    const x = A * va[0] + B * vb[0], y = A * va[1] + B * vb[1], z = A * va[2] + B * vb[2];
    return [Math.atan2(y, x) / r, Math.atan2(z, Math.hypot(x, y)) / r];
  });
}

/**
 * The game board: a label-free globe of country shapes (no tiles, nothing to give the answer away, works offline).
 * Click to drop your pin; after the reveal it draws the answer and the arc from each guess. `onApi` hands over
 * spinTo (a dramatic spin that lands on a place) and fly.
 */
export function GameGlobe(props: { height?: number; pick?: boolean; guess?: Pt | null; answer?: (Pt & { name?: string }) | null;
  others?: (Pt & { label: string; color?: string })[]; onPick?: (p: Pt) => void; onApi?: (api: GlobeApi) => void; testid?: string }) {
  let el!: HTMLDivElement;
  let map: maplibregl.Map | undefined;
  let ml: MapLibre | undefined;
  let disposed = false, cancel: (() => void) | undefined;
  const markers: maplibregl.Marker[] = [];
  const pin = (color: string, label?: string) => {
    const d = document.createElement("div");
    d.className = "game-pin";
    d.style.cssText = `width:18px;height:18px;border-radius:9999px;background:${color};border:3px solid ${night("ink")}`;
    if (label) d.title = label;
    return d;
  };
  const draw = () => {
    if (!map || !ml || !map.isStyleLoaded()) return;
    markers.splice(0).forEach((m) => m.remove());
    const lines: any[] = [];
    if (props.guess) markers.push(new ml.Marker({ element: pin(night("beacon"), "Your guess") }).setLngLat([props.guess.lng, props.guess.lat]).addTo(map));
    for (const o of props.others ?? []) markers.push(new ml.Marker({ element: pin(o.color ?? night("sky"), o.label) }).setLngLat([o.lng, o.lat]).addTo(map));
    if (props.answer) {
      markers.push(new ml.Marker({ element: pin(night("sea"), props.answer.name) }).setLngLat([props.answer.lng, props.answer.lat]).addTo(map));
      for (const g of [props.guess, ...(props.others ?? [])]) if (g) lines.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: arc(g, props.answer) } });
    }
    (map.getSource("arcs") as maplibregl.GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features: lines } as any);
  };
  const api: GlobeApi = {
    spinTo: (p, ms = 2600) => new Promise((resolve) => {
      if (!map) return resolve();
      const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduced) { map.jumpTo({ center: [p.lng, p.lat], zoom: 2.4 }); return resolve(); }
      const start = map.getCenter(), t0 = performance.now(), turns = 2;
      const to = p.lng + 360 * turns, from = start.lng;
      const ease = (t: number) => 1 - Math.pow(1 - t, 3);
      const step = (now: number) => {
        if (!map || disposed) return resolve();
        const t = Math.min(1, (now - t0) / ms), e = ease(t);
        const lng = from + (to - from) * e, lat = start.lat + (p.lat - start.lat) * e;
        map.jumpTo({ center: [((lng + 540) % 360) - 180, lat], zoom: 1.2 + 1.3 * e });
        if (t < 1) requestAnimationFrame(step); else resolve();
      };
      requestAnimationFrame(step);
    }),
    fly: (p, zoom = 2.6) => map?.flyTo({ center: [p.lng, p.lat], zoom, speed: 0.9 }),
    reset: () => map?.easeTo({ center: [10, 25], zoom: 1.2 }),
  };
  const init = async () => {
    const fc = await loadShapes();
    if (disposed || !ml) return;
    map = new ml.Map({
      container: el, attributionControl: false, center: [10, 25], zoom: 1.2, minZoom: 0.8, maxZoom: 7, dragRotate: false, pitchWithRotate: false,
      style: {
        version: 8, projection: { type: "globe" },
        sky: { "atmosphere-blend": 1, "sky-color": night("navy"), "horizon-color": night("sky"), "fog-color": night("navy") } as any,
        sources: { countries: { type: "geojson", data: fc as any }, arcs: { type: "geojson", data: { type: "FeatureCollection", features: [] } as any } },
        layers: [
          { id: "ocean", type: "background", paint: { "background-color": night("paper") } },
          { id: "land", type: "fill", source: "countries", paint: { "fill-color": night("navy"), "fill-opacity": 0.95 } },
          { id: "borders", type: "line", source: "countries", paint: { "line-color": "rgba(255,255,255,0.28)", "line-width": 0.6 } },
          { id: "arcs", type: "line", source: "arcs", paint: { "line-color": night("beacon"), "line-width": 2.2, "line-dasharray": [2, 1.5] } },
        ],
      } as any,
    });
    map.on("click", (e) => { if (props.pick) props.onPick?.({ lat: e.lngLat.lat, lng: ((e.lngLat.lng + 540) % 360) - 180 }); });
    map.on("load", () => { draw(); props.onApi?.(api); });
  };
  onSettled(() => {
    cancel = whenNearView(el, () => { loadMapLibre().then((m) => { if (!disposed) { ml = m; init(); } }); });
    createEffect(() => [props.guess, props.answer, props.others], () => draw());
    createEffect(() => props.pick, (p) => { if (map) map.getCanvas().style.cursor = p ? "crosshair" : ""; });
  });
  onCleanup(() => { disposed = true; cancel?.(); markers.forEach((m) => m.remove()); map?.remove(); });
  return <div ref={el} data-testid={props.testid ?? "game-globe"} class="w-full overflow-hidden rounded-2xl"
    style={{ height: `${props.height ?? 420}px`, cursor: props.pick ? "crosshair" : "" }} />;
}
