/**
 * /map: the map home. Where you are, with switchable layers: places you've been, saved, still to visit and rated (yours
 * only); the community's places nearby; where people check in (last 30 days) and right now (last 3 hours, fuzzy, never a
 * single person); your circles' check-ins. A list of what's in view sits beside it, and one button checks you in.
 */
import { Link, useNavigate } from "@tanstack/solid-router";
import { createSignal, For, onCleanup, onSettled, Show } from "solid-js";
import type * as maplibregl from "maplibre-gl";
import { Crosshair, Layers, MapPin } from "@lucide/solid";
import { get } from "~/lib/api";
import { basemapFallback, basemapStyle } from "~/lib/basemap";
import { loadMapLibre, type MapLibre } from "~/lib/maplibre";
import { approved, useSession } from "~/lib/session";
import { brand, mapColors, n } from "~/lib/utils";
import { Button } from "~/components/ui/button";

type Key = "visited" | "saved" | "todo" | "rated" | "discover" | "activity" | "circles" | "live";
const LAYERS: { key: Key; label: string; mine?: boolean; hint: string }[] = [
  { key: "visited", label: "Been", mine: true, hint: "Places you've checked in at" },
  { key: "todo", label: "To visit", mine: true, hint: "Saved, never visited" },
  { key: "saved", label: "Saved", mine: true, hint: "On your saved, liked and own lists" },
  { key: "rated", label: "Rated", mine: true, hint: "Your places with a rating" },
  { key: "discover", label: "Nearby", hint: "Places at least 2 explorers have been" },
  { key: "activity", label: "Active areas", hint: "Last 30 days, where at least 3 people checked in" },
  { key: "circles", label: "Your circles", mine: true, hint: "Your circles' check-ins, last 30 days" },
  { key: "live", label: "Live", hint: "Last 3 hours: busy areas and places, at least 3 people" },
];
type Pt = { id?: string; name?: string | null; category?: string | null; lat: number; lng: number; n?: number; rating?: number | null };
const fc = (pts: Pt[] = []) => ({ type: "FeatureCollection", features: pts.map((p) => ({ type: "Feature", geometry: { type: "Point", coordinates: [p.lng, p.lat] },
  properties: { id: p.id ?? "", name: p.name ?? "", category: p.category ?? "", n: p.n ?? 1, rating: p.rating ?? 0 } })) });

export default function MapHome() {
  const ses = useSession();
  const navigate = useNavigate();
  const member = () => approved(ses.data);
  const [on, setOn] = createSignal<Set<Key>>(new Set(["visited", "todo", "discover", "live"]));
  const [data, setData] = createSignal<Record<string, Pt[]>>({});
  const [panel, setPanel] = createSignal(false), [busy, setBusy] = createSignal(false), [err, setErr] = createSignal("");
  let el!: HTMLDivElement, map: maplibregl.Map | undefined, ml: MapLibre | undefined, timer: any, seq = 0;

  const visible = () => LAYERS.filter((l) => !l.mine || member());
  const load = async () => {
    if (!map) return;
    const b = map.getBounds(), mine = ++seq;
    const wanted = [...on()].filter((k) => visible().some((l) => l.key === k));
    const layers = wanted.flatMap((k) => (k === "live" ? ["live", "hot"] : [k]));
    setBusy(true);
    try {
      const r = await get("/api/v1/public/map", { bbox: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].map((x) => x.toFixed(4)).join(","), layers: layers.join(",") });
      if (mine !== seq) return;
      setData(r.layers); setErr("");
      for (const k of ["visited", "saved", "todo", "rated", "discover", "activity", "circles", "live", "hot"])
        (map.getSource(k) as maplibregl.GeoJSONSource | undefined)?.setData(fc(r.layers[k]) as any);
    } catch (e: any) { setErr(e?.message ?? "Couldn't load the map's layers."); }
    finally { if (mine === seq) setBusy(false); }
  };
  const later = () => { clearTimeout(timer); timer = setTimeout(load, 250); };
  const toggle = (k: Key) => {
    const s = new Set(on()); s.has(k) ? s.delete(k) : s.add(k); setOn(s);
    for (const id of ids[k] ?? [k]) if (map?.getLayer(id)) map.setLayoutProperty(id, "visibility", s.has(k) ? "visible" : "none");
    later();
  };
  const ids: Partial<Record<Key, string[]>> = { live: ["live", "hot", "hot-label"], activity: ["activity"], circles: ["circles"] };
  const locate = () => navigator.geolocation?.getCurrentPosition((p) => map?.flyTo({ center: [p.coords.longitude, p.coords.latitude], zoom: 14 }), () => setErr("Your browser didn't share your location."));

  onSettled(() => {
    let disposed = false;
    loadMapLibre().then((m) => {
      if (disposed) return;
      ml = m;
      map = new ml.Map({ container: el, style: basemapStyle(), center: [-30, 30], zoom: 1.6, attributionControl: { compact: true } });
      basemapFallback(map);
      map.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
      map.on("load", () => {
        const c = mapColors();
        const src = (k: string) => map!.addSource(k, { type: "geojson", data: fc() as any });
        for (const k of ["activity", "circles", "live", "hot", "discover", "rated", "saved", "todo", "visited"]) src(k);
        // soft heat for areas: community activity in sky, your circles in beacon, live as wide fuzzy bubbles
        map!.addLayer({ id: "activity", type: "heatmap", source: "activity", paint: { "heatmap-weight": ["min", 1, ["/", ["get", "n"], 10]], "heatmap-radius": 40, "heatmap-opacity": 0.55,
          "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"], 0, "rgba(0,0,0,0)", 0.3, brand("sky-soft"), 0.7, brand("sky"), 1, brand("sky-ink")] } });
        map!.addLayer({ id: "circles", type: "heatmap", source: "circles", paint: { "heatmap-radius": 30, "heatmap-opacity": 0.5,
          "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"], 0, "rgba(0,0,0,0)", 0.4, brand("beacon-soft"), 1, brand("beacon")] } });
        map!.addLayer({ id: "live", type: "circle", source: "live", paint: { "circle-color": brand("beacon"), "circle-opacity": 0.25, "circle-blur": 0.9,
          "circle-radius": ["interpolate", ["linear"], ["get", "n"], 3, 30, 20, 70] } });
        map!.addLayer({ id: "discover", type: "circle", source: "discover", paint: { "circle-color": c.navy, "circle-radius": 4, "circle-stroke-width": 1, "circle-stroke-color": c.paper } });
        map!.addLayer({ id: "rated", type: "circle", source: "rated", paint: { "circle-color": brand("chart-3"), "circle-radius": ["interpolate", ["linear"], ["get", "rating"], 6, 3, 10, 8],
          "circle-stroke-width": 1, "circle-stroke-color": c.paper } });
        map!.addLayer({ id: "saved", type: "circle", source: "saved", paint: { "circle-color": c.todo, "circle-radius": 5, "circle-stroke-width": 1.5, "circle-stroke-color": c.todoEdge } });
        map!.addLayer({ id: "todo", type: "circle", source: "todo", paint: { "circle-color": c.paper, "circle-radius": 6, "circle-stroke-width": 2.5, "circle-stroke-color": c.todo } });
        map!.addLayer({ id: "visited", type: "circle", source: "visited", paint: { "circle-color": c.been, "circle-radius": 5, "circle-stroke-width": 1.5, "circle-stroke-color": c.beenEdge } });
        map!.addLayer({ id: "hot", type: "circle", source: "hot", paint: { "circle-color": brand("beacon"), "circle-radius": 9, "circle-stroke-width": 2, "circle-stroke-color": brand("beacon-ink") } });
        map!.addLayer({ id: "hot-label", type: "symbol", source: "hot", layout: { "text-field": ["get", "name"], "text-size": 12, "text-offset": [0, 1.4], "text-anchor": "top" },
          paint: { "text-color": c.ink, "text-halo-color": c.paper, "text-halo-width": 1.5 } });
        for (const l of LAYERS) for (const id of ids[l.key] ?? [l.key]) if (map!.getLayer(id)) map!.setLayoutProperty(id, "visibility", on().has(l.key) ? "visible" : "none");
        for (const id of ["visited", "todo", "saved", "rated", "discover", "hot"]) map!.on("click", id, (e: any) => {
          const p = e.features[0].properties, box = document.createElement("div"), b = document.createElement("b");
          b.textContent = p.name || "A place"; box.append(b);
          const more = [p.category, id === "hot" ? `${p.n} people in the last 3 hours` : id === "discover" ? `${p.n} explorers have been` : id === "visited" ? `${p.n} check-ins` : ""].filter(Boolean).join(" · ");
          if (more) { const s = document.createElement("div"); s.style.opacity = ".75"; s.textContent = more; box.append(s); }
          new ml!.Popup({ closeButton: false, offset: 10 }).setLngLat(e.features[0].geometry.coordinates).setDOMContent(box).addTo(map!);
        });
        map!.on("moveend", later);
        // start where you are, if you've already allowed it; otherwise the world
        navigator.permissions?.query({ name: "geolocation" as PermissionName }).then((s) => { if (s.state === "granted") locate(); }).catch(() => {});
        load();
      });
    });
    onCleanup(() => { disposed = true; clearTimeout(timer); map?.remove(); });
  });

  const list = () => [...(data().hot ?? []).map((p) => ({ ...p, why: `${p.n} here now` })), ...(data().todo ?? []).map((p) => ({ ...p, why: "To visit" })),
    ...(data().discover ?? []).map((p) => ({ ...p, why: `${p.n} explorers` }))].slice(0, 60);

  return (
    <div class="-mx-6 -my-6 flex h-[calc(100dvh-57px)] md:-mx-10 md:h-[calc(100dvh-53px)]" data-testid="map-home">
      <div class="relative min-w-0 flex-1">
        <div ref={el} class="absolute inset-0" role="region" aria-label="Map of what's around you" />
        <div class="absolute left-3 top-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => setPanel(!panel())} aria-expanded={String(panel()) as "true" | "false"} class="inline-flex items-center gap-1.5 rounded-full border bg-paper px-3 py-2 text-sm font-medium shadow-[var(--shadow-lift)]"><Layers class="h-4 w-4" />Layers</button>
          <button type="button" onClick={locate} class="inline-flex items-center gap-1.5 rounded-full border bg-paper px-3 py-2 text-sm font-medium shadow-[var(--shadow-lift)]"><Crosshair class="h-4 w-4" />Near me</button>
          <Show when={busy()}><span role="status" class="rounded-full bg-paper px-3 py-2 text-xs text-muted">Loading…</span></Show>
        </div>
        <Show when={panel()}>
          <fieldset class="absolute left-3 top-16 w-64 space-y-1 rounded-2xl border bg-paper p-3 text-sm shadow-[var(--shadow-lift)]" data-testid="map-layers">
            <legend class="sr-only">Layers</legend>
            <For each={visible()}>{(l) => (
              <label class="flex cursor-pointer items-start gap-2 rounded-lg px-1 py-1 hover:bg-surface">
                <input type="checkbox" class="mt-0.5" checked={on().has(l.key)} onChange={() => toggle(l.key)} />
                <span><span class="font-medium">{l.label}</span><span class="block text-xs text-muted">{l.hint}</span></span></label>)}</For>
            <Show when={!member()}><p class="pt-1 text-xs text-muted"><a href="/authentication/login" class="text-sky-ink hover:underline">Sign in</a> to see your own places.</p></Show>
          </fieldset>
        </Show>
        <Show when={member()}>
          <div class="absolute inset-x-0 bottom-6 flex justify-center">
            <Button class="shadow-[var(--shadow-lift)]" onClick={() => { const c = map?.getCenter(); navigate({ to: "/check-in", search: c ? { lat: c.lat.toFixed(5), lng: c.lng.toFixed(5) } as any : undefined }); }}
              data-testid="map-check-in"><MapPin class="h-4 w-4" />Check in</Button>
          </div>
        </Show>
        <Show when={err()}><p role="alert" class="absolute bottom-20 left-3 rounded-xl bg-paper px-3 py-2 text-sm text-danger">{err()}</p></Show>
      </div>
      <aside class="hidden w-80 shrink-0 overflow-y-auto border-l bg-paper p-4 lg:block" aria-label="In view">
        <h1 class="font-display text-lg font-semibold">In view</h1>
        <Show when={list().length} fallback={<p class="mt-2 text-sm text-muted">Nothing here on the layers you've chosen. Zoom in, or turn on another layer.</p>}>
          <ul class="mt-2 divide-y text-sm"><For each={list()}>{(p) => (
            <li><button type="button" class="w-full py-2 text-left hover:text-sky-ink" onClick={() => map?.flyTo({ center: [p.lng, p.lat], zoom: Math.max(map.getZoom(), 15) })}>
              <span class="font-medium">{p.name}</span><span class="block text-xs text-muted">{[p.category, p.why].filter(Boolean).join(" · ")}</span></button></li>)}</For></ul>
        </Show>
        <p class="mt-4 text-xs text-muted">Your layers are yours alone. Community layers count people who share their activity, and show an area or place only when at least
          {" "}{n(3)} different people stand behind it. <Link to="/popular" class="text-sky-ink hover:underline">What's popular</Link> · <Link to="/privacy-center" class="text-sky-ink hover:underline">Your privacy</Link></p>
      </aside>
    </div>
  );
}
