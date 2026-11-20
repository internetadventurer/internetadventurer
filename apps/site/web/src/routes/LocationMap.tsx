/**
 * /location: your private location map, built from your points (trackers, file imports, Strava, photo libraries).
 * Layers: points, routes (a line per day or per trip), a heatmap, fog of war (the ~1 km cells you've been in), your named
 * areas with their visit counts; a flat map or a globe; any day replayed; and the countries and cities your points
 * passed through. Privacy zones are applied on the server before anything reaches this page.
 */
import { Link } from "@tanstack/solid-router";
import { createEffect, createMemo, createSignal, For, onCleanup, onSettled, Show } from "solid-js";
import type * as maplibregl from "maplibre-gl";
import { Globe2, Map as MapIcon, Pause, Play, Trash2 } from "@lucide/solid";
import { del, errText, get, post } from "~/lib/api";
import { basemapFallback, basemapStyle, labelFont } from "~/lib/basemap";
import { loadMapLibre, type MapLibre } from "~/lib/maplibre";
import { n, PALETTE } from "~/lib/utils";
import { PageHeader } from "~/components/Stat";
import { Flag } from "~/components/Flag";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";

type P = { t: number; lat: number; lng: number };
type Area = { id: string; name: string; lat: number; lng: number; radius_m: number; visits: number; seconds: number; last: number | null };
type Place = { cc: string; name: string; days: number; first: number; last: number };
const DAY = 86400;
const RANGES = [["7d", "7 days", 7], ["30d", "30 days", 30], ["365d", "A year", 365], ["all", "Everything", 365 * 30]] as const;
const LAYERS = [["points", "Points"], ["routes", "Routes"], ["heat", "Heatmap"], ["fog", "Fog of war"], ["areas", "Areas"]] as const;
type Layer = (typeof LAYERS)[number][0];
const fc = (features: any[]) => ({ type: "FeatureCollection", features }) as any;
const km = (a: P, b: P) => {
  const r = Math.PI / 180, x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r), y = (b.lat - a.lat) * r;
  return Math.sqrt(x * x + y * y) * 6371;
};
const hm = (t: number) => new Date(t * 1000).toISOString().slice(11, 16);
const dayOf = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);
const circle = (lat: number, lng: number, m: number) => {
  const ring: number[][] = [];
  for (let i = 0; i <= 64; i++) {
    const a = (i / 64) * 2 * Math.PI;
    ring.push([lng + (m / (111_320 * Math.cos((lat * Math.PI) / 180))) * Math.cos(a), lat + (m / 110_540) * Math.sin(a)]);
  }
  return ring;
};

/** Lines from time-ordered points, broken where the tracker was off for hours (so a flight isn't drawn as a walk). */
function lines(ps: P[], group: (p: P) => string | null) {
  const out = new Map<string, number[][][]>();
  let last: P | null = null, key: string | null = null;
  for (const p of ps) {
    const k = group(p);
    if (k == null) { last = null; continue; }
    const segs = out.get(k) ?? out.set(k, []).get(k)!;
    if (!last || k !== key || p.t - last.t > 3 * 3600) segs.push([]);
    segs.at(-1)!.push([p.lng, p.lat]);
    last = p; key = k;
  }
  return [...out].map(([k, segs], i) => ({ type: "Feature", properties: { key: k, color: PALETTE[i % (PALETTE.length - 1)] },
    geometry: { type: "MultiLineString", coordinates: segs.filter((s) => s.length > 1) } }));
}

/** @public (loaded by name from the router) */
export default function LocationMap() {
  const [range, setRange] = createSignal<(typeof RANGES)[number][0]>("30d");
  const [on, setOn] = createSignal<Record<Layer, boolean>>({ points: true, routes: true, heat: false, fog: false, areas: true });
  const [by, setBy] = createSignal<"day" | "trip">("day");
  const [globe, setGlobe] = createSignal(false);
  const [pts, setPts] = createSignal<P[] | null>(null), [heat, setHeat] = createSignal<any[]>([]), [cells, setCells] = createSignal<any[]>([]);
  const [areas, setAreas] = createSignal<Area[]>([]), [trips, setTrips] = createSignal<any[]>([]);
  const [places, setPlaces] = createSignal<{ days: number; countries: Place[]; cities: Place[] } | null>(null);
  const [days, setDays] = createSignal<{ day: string; n: number }[]>([]);
  const [err, setErr] = createSignal(""), [msg, setMsg] = createSignal("");
  const span = () => { const to = Math.floor(Date.now() / 1000); return { from: to - RANGES.find((r) => r[0] === range())![2] * DAY, to }; };
  const toggle = (l: Layer) => setOn({ ...on(), [l]: !on()[l] });

  const load = async () => {
    setErr(""); setPts(null);
    const s = span();
    try {
      const [h, d, pl] = await Promise.all([get("/api/v1/points/history", s), get("/api/v1/points/days", s), get("/api/v1/points/places", s)]);
      setPts(h.points); setDays([...d.days].reverse()); setPlaces(pl);
    } catch (e) { setErr(errText(e)); setPts([]); }
  };
  const loadAreas = () => get("/api/v1/location/areas").then((r) => setAreas(r.areas)).catch(() => setAreas([]));
  createEffect(range, () => { void load(); });
  createEffect(() => [range(), on().heat] as const, ([, h]) => { if (h) get("/api/v1/points/heat", span()).then((r) => setHeat(r.cells)).catch(() => setHeat([])); });
  createEffect(() => on().fog, (f) => {   // the fog is every cell you've ever been in, whatever the range
    if (f) get("/api/v1/points/cells", { from: Math.floor(Date.now() / 1000) - 30 * 365 * DAY, to: Math.floor(Date.now() / 1000) }).then((r) => setCells(r.cells)).catch(() => setCells([]));
  });
  createEffect(by, (b) => { if (b === "trip" && !trips().length) get("/api/v1/trips").then((r) => setTrips(r.trips ?? [])).catch(() => setTrips([])); });
  onSettled(() => { void loadAreas(); });

  const stats = createMemo(() => {
    const ps = pts() ?? [];
    let d = 0;
    for (let i = 1; i < ps.length; i++) if (ps[i].t - ps[i - 1].t < 3 * 3600) d += km(ps[i - 1], ps[i]);
    return { points: ps.length, km: Math.round(d) };
  });

  // ------------------------------------------------------------------------------------------------- replay
  const [replayDay, setReplayDay] = createSignal(""), [dayPts, setDayPts] = createSignal<P[]>([]);
  const [t, setT] = createSignal(0), [playing, setPlaying] = createSignal(false), [speed, setSpeed] = createSignal(3600);
  const openDay = async (d: string) => {
    setReplayDay(d); setPlaying(false);
    if (!d) { setDayPts([]); return; }
    const lo = Date.parse(`${d}T00:00:00Z`) / 1000;
    const r = await get("/api/v1/points/history", { from: lo, to: lo + DAY - 1, every: 1 }).catch(() => ({ points: [] }));
    setDayPts(r.points); setT(r.points[0]?.t ?? lo);
  };
  const here = createMemo(() => {   // where you were at the replay clock, between the two points around it
    const ps = dayPts();
    if (!ps.length) return null;
    let i = 0;
    while (i < ps.length - 1 && ps[i + 1].t <= t()) i++;
    const a = ps[i], b = ps[Math.min(i + 1, ps.length - 1)], f = b.t > a.t ? Math.min(1, Math.max(0, (t() - a.t) / (b.t - a.t))) : 0;
    return { i, lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f };
  });
  let raf = 0, prev = 0;
  const frame = (now: number) => {
    if (!playing()) return;
    const ps = dayPts(), end = ps.at(-1)?.t ?? 0, dt = prev ? (now - prev) / 1000 : 0; prev = now;
    const next = t() + dt * speed();
    if (next >= end) { setT(end); setPlaying(false); return; }
    setT(next); raf = requestAnimationFrame(frame);
  };
  const play = () => {
    if (playing()) { setPlaying(false); return; }
    const ps = dayPts(); if (!ps.length) return;
    if (t() >= ps.at(-1)!.t) setT(ps[0].t);
    prev = 0; setPlaying(true); raf = requestAnimationFrame(frame);
  };
  onCleanup(() => cancelAnimationFrame(raf));

  // --------------------------------------------------------------------------------------------------- areas
  const [areaName, setAreaName] = createSignal(""), [radius, setRadius] = createSignal("250"), [pick, setPick] = createSignal<{ lat: number; lng: number } | null>(null);
  const addArea = async (e: Event) => {
    e.preventDefault();
    const c = pick() ?? (map ? { lat: map.getCenter().lat, lng: map.getCenter().lng } : null);
    if (!c) return;
    try { await post("/api/v1/location/areas", { name: areaName(), lat: c.lat, lng: c.lng, radius_m: Number(radius()) }); setAreaName(""); setPick(null); setMsg("Area added."); await loadAreas(); }
    catch (x) { setMsg(errText(x)); }
  };
  const [sure, setSure] = createSignal("");
  const removeArea = async (id: string) => {
    if (sure() !== id) { setSure(id); return; }
    await del(`/api/v1/location/areas/${id}`).catch(() => null); setSure(""); await loadAreas();
  };

  // ----------------------------------------------------------------------------------------------------- map
  let el!: HTMLDivElement;
  let map: maplibregl.Map | undefined, ml: MapLibre | undefined, ready = false, fitted = false, disposed = false;
  const src = (id: string, data: any) => (map?.getSource(id) as maplibregl.GeoJSONSource | undefined)?.setData(data);
  const vis = (ids: string[], v: boolean) => { for (const id of ids) if (map?.getLayer(id)) map.setLayoutProperty(id, "visibility", v ? "visible" : "none"); };
  const drawPoints = () => {
    if (!ready) return;
    const ps = pts() ?? [];
    src("pts", fc(ps.map((p) => ({ type: "Feature", properties: { t: p.t }, geometry: { type: "Point", coordinates: [p.lng, p.lat] } }))));
    const trip = (p: P) => trips().find((x) => p.t >= x.start_ts && p.t <= x.end_ts)?.name ?? null;
    src("routes", fc(lines(ps, by() === "trip" ? trip : (p) => dayOf(p.t))));
    if (ps.length && !fitted) {
      const b = new ml!.LngLatBounds();
      ps.forEach((p) => b.extend([p.lng, p.lat]));
      map!.fitBounds(b, { padding: 40, maxZoom: 14, duration: 0 }); fitted = true;
    }
  };
  const drawFog = () => {
    if (!ready) return;
    const holes = cells().slice(0, 20_000).map((c) => { const h = 0.005; return [[c.lng - h, c.lat - h], [c.lng - h, c.lat + h], [c.lng + h, c.lat + h], [c.lng + h, c.lat - h], [c.lng - h, c.lat - h]]; });
    src("fog", fc([{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]], ...holes] } }]));
  };
  const drawAreas = () => {
    if (!ready) return;
    src("areas", fc(areas().map((a) => ({ type: "Feature", properties: { label: `${a.name} · ${a.visits} ${a.visits === 1 ? "visit" : "visits"}` },
      geometry: { type: "Polygon", coordinates: [circle(a.lat, a.lng, a.radius_m)] } }))));
    const p = pick();
    src("pick", fc(p ? [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [circle(p.lat, p.lng, Number(radius()) || 250)] } }] : []));
  };
  const drawReplay = () => {
    if (!ready) return;
    const ps = dayPts(), h = here();
    src("day", fc(ps.length > 1 ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: ps.map((p) => [p.lng, p.lat]) } }] : []));
    src("walked", fc(h && ps.length > 1 ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [...ps.slice(0, h.i + 1).map((p) => [p.lng, p.lat]), [h.lng, h.lat]] } }] : []));
    src("now", fc(h ? [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [h.lng, h.lat] } }] : []));
    if (h && playing() && !map!.getBounds().contains([h.lng, h.lat])) map!.easeTo({ center: [h.lng, h.lat], duration: 400 });
  };
  const applyLayers = () => {
    if (!ready) return;
    const o = on(), replaying = dayPts().length > 0;
    vis(["pts"], o.points && !replaying); vis(["routes"], o.routes && !replaying); vis(["heat"], o.heat); vis(["fog"], o.fog);
    vis(["areas-fill", "areas-line", "areas-label"], o.areas);
  };
  const init = () => {
    map = new ml!.Map({ container: el, style: basemapStyle(), center: [10, 30], zoom: 1.3, attributionControl: { compact: true } });
    basemapFallback(map);
    map.addControl(new ml!.NavigationControl({ showCompass: false }), "top-right");
    map.on("click", (e) => setPick({ lat: e.lngLat.lat, lng: e.lngLat.lng }));
    map.on("load", () => {
      const m = map!, empty = fc([]);
      for (const id of ["fog", "heat", "routes", "pts", "areas", "pick", "day", "walked", "now"]) m.addSource(id, { type: "geojson", data: empty });
      m.addLayer({ id: "fog", type: "fill", source: "fog", layout: { visibility: "none" }, paint: { "fill-color": "#0B1F4D", "fill-opacity": 0.6 } });
      m.addLayer({ id: "heat", type: "heatmap", source: "heat", layout: { visibility: "none" },
        paint: { "heatmap-weight": ["interpolate", ["linear"], ["get", "n"], 1, 0.2, 50, 1], "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 0, 6, 12, 22],
          "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"], 0, "rgba(0,0,0,0)", 0.2, "#C9C2FF", 0.5, "#3D7BE0", 0.8, "#5B4BFF", 1, "#0B1F4D"], "heatmap-opacity": 0.85 } });
      m.addLayer({ id: "routes", type: "line", source: "routes", layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": ["get", "color"], "line-width": 3, "line-opacity": 0.8 } });
      m.addLayer({ id: "pts", type: "circle", source: "pts", paint: { "circle-color": "#0A5CFF", "circle-radius": 3, "circle-opacity": 0.6, "circle-stroke-width": 0.5, "circle-stroke-color": "#fff" } });
      m.addLayer({ id: "areas-fill", type: "fill", source: "areas", paint: { "fill-color": "#12B76A", "fill-opacity": 0.18 } });
      m.addLayer({ id: "areas-line", type: "line", source: "areas", paint: { "line-color": "#12B76A", "line-width": 2 } });
      m.addLayer({ id: "areas-label", type: "symbol", source: "areas", layout: { "text-field": ["get", "label"], "text-size": 12, "text-font": labelFont() },
        paint: { "text-color": "#0B1F4D", "text-halo-color": "#fff", "text-halo-width": 1.5 } });
      m.addLayer({ id: "pick", type: "line", source: "pick", paint: { "line-color": "#F79009", "line-width": 2, "line-dasharray": [2, 1] } });
      m.addLayer({ id: "day", type: "line", source: "day", paint: { "line-color": "#0A5CFF", "line-width": 3, "line-opacity": 0.5, "line-dasharray": [2, 1.4] } });
      m.addLayer({ id: "walked", type: "line", source: "walked", paint: { "line-color": "#0A5CFF", "line-width": 4 } });
      m.addLayer({ id: "now", type: "circle", source: "now", paint: { "circle-color": "#FFD36E", "circle-radius": 9, "circle-stroke-width": 3, "circle-stroke-color": "#0B1F4D" } });
      ready = true;
      drawPoints(); drawFog(); drawAreas(); drawReplay(); src("heat", heatData()); applyLayers(); setProjection();
    });
  };
  const heatData = () => fc(heat().map((c) => ({ type: "Feature", properties: { n: c.n }, geometry: { type: "Point", coordinates: [c.lng, c.lat] } })));
  const setProjection = () => { if (ready) map!.setProjection({ type: globe() ? "globe" : "mercator" }); };
  onSettled(() => { loadMapLibre().then((m) => { if (disposed) return; ml = m; init(); }); });
  onCleanup(() => { disposed = true; map?.remove(); });
  createEffect(() => [pts(), by(), trips()] as const, () => drawPoints());
  createEffect(heat, () => { if (ready) src("heat", heatData()); });
  createEffect(cells, () => drawFog());
  createEffect(() => [areas(), pick(), radius()] as const, () => drawAreas());
  createEffect(() => [dayPts(), here()] as const, () => drawReplay());
  createEffect(() => [on(), dayPts()] as const, () => applyLayers());
  createEffect(globe, () => setProjection());

  const pill = (active: boolean) => `rounded-full px-3 py-1.5 text-xs ring-1 ring-border ${active ? "bg-primary text-primary-foreground ring-primary" : "hover:bg-muted"}`;
  return (
    <>
      <PageHeader title={<>Your location <span class="vibrant-text">map</span></>}
        subtitle="Everywhere your trackers, imports and Strava took you: points, routes, a heatmap, fog of war, your areas, and any day replayed. Only you see it, and your privacy zones stay hidden." />
      <div class="mb-3 flex flex-wrap items-center gap-2" data-testid="location-controls">
        <For each={RANGES}>{([k, l]) => <button type="button" class={pill(range() === k)} aria-pressed={range() === k ? "true" : "false"} onClick={() => { setRange(k); fitted = false; }}>{l}</button>}</For>
        <span class="mx-1 h-5 w-px bg-border" />
        <For each={LAYERS}>{([k, l]) => <button type="button" class={pill(on()[k])} aria-pressed={on()[k] ? "true" : "false"} onClick={() => toggle(k)}>{l}</button>}</For>
        <Show when={on().routes}>
          <select aria-label="Routes by" class="rounded-full border bg-card px-2 py-1 text-xs" value={by()} onChange={(e) => setBy(e.currentTarget.value as any)}>
            <option value="day">A line per day</option><option value="trip">A line per trip</option></select>
        </Show>
        <span class="mx-1 h-5 w-px bg-border" />
        <button type="button" class={pill(!globe())} aria-pressed={!globe() ? "true" : "false"} onClick={() => setGlobe(false)}><MapIcon class="mr-1 inline h-3.5 w-3.5" />Map</button>
        <button type="button" class={pill(globe())} aria-pressed={globe() ? "true" : "false"} onClick={() => setGlobe(true)}><Globe2 class="mr-1 inline h-3.5 w-3.5" />Globe</button>
      </div>
      <Show when={err()}><p role="alert" class="mb-3 rounded-xl bg-bad/10 px-3 py-2 text-sm text-bad">{err()}</p></Show>
      <div class="grid gap-4 xl:grid-cols-[1fr_340px]">
        <Card class="overflow-hidden">
          <div ref={el} class="w-full" style={{ height: "560px" }} data-testid="location-map" />
          <CardContent class="flex flex-wrap items-center gap-x-6 gap-y-1 pt-3 text-sm tabular-nums" data-testid="location-stats">
            <Show when={pts()} fallback={<span class="text-muted-foreground">Loading your points…</span>}>
              <span><b>{n(stats().points)}</b> points</span><span><b>{n(days().length)}</b> days</span><span><b>{n(stats().km)}</b> km</span>
              <span><b>{n(places()?.countries.length ?? 0)}</b> countries</span><span><b>{n(places()?.cities.length ?? 0)}</b> cities</span>
              <Show when={pts()!.length === 0}><span class="text-muted-foreground">No points in this range. Add a tracker or import a file on your <Link to="/account" class="text-primary">Account</Link> page.</span></Show>
            </Show>
          </CardContent>
        </Card>

        <div class="space-y-4">
          <Card data-testid="replay"><CardHeader title="Replay a day" subtitle="Walk any day of your points as the clock runs (UTC)." />
            <CardContent class="space-y-2 text-sm">
              <select aria-label="Day to replay" class="w-full rounded-full border bg-card px-3 py-1.5" value={replayDay()} onChange={(e) => openDay(e.currentTarget.value)}>
                <option value="">Choose a day…</option>
                <For each={days()}>{(d) => <option value={d.day}>{d.day} · {n(d.n)} points</option>}</For>
              </select>
              <Show when={dayPts().length}>
                <div class="flex items-center gap-3">
                  <Button size="sm" onClick={play}>{playing() ? <><Pause class="h-4 w-4" />Pause</> : <><Play class="h-4 w-4" />Play</>}</Button>
                  <span class="font-display text-xl font-semibold tabular-nums" data-testid="replay-clock">{hm(t())}</span>
                  <select aria-label="Replay speed" class="ml-auto rounded-full border bg-card px-2 py-1 text-xs" value={speed()} onChange={(e) => setSpeed(Number(e.currentTarget.value))}>
                    <option value={900}>15 min a second</option><option value={3600}>an hour a second</option><option value={14400}>4 hours a second</option></select>
                </div>
                <input type="range" aria-label="Time of day" class="w-full" min={dayPts()[0].t} max={dayPts().at(-1)!.t} step={30} value={t()}
                  onInput={(e) => { setPlaying(false); setT(Number(e.currentTarget.value)); }} />
                <button type="button" class="text-xs text-primary hover:underline" onClick={() => openDay("")}>Back to the whole range</button>
              </Show>
            </CardContent></Card>

          <Card data-testid="areas"><CardHeader title="Areas" subtitle="Name a place on the map and see how often you've been. Click the map to place it." />
            <CardContent class="space-y-2 text-sm">
              <form class="flex flex-wrap items-end gap-2" onSubmit={addArea}>
                <Input aria-label="Area name" placeholder="The gym" class="min-w-0 flex-1" value={areaName()} onInput={(e) => setAreaName(e.currentTarget.value)} />
                <Input aria-label="Radius in metres" type="number" min="50" max="20000" class="w-24" value={radius()} onInput={(e) => setRadius(e.currentTarget.value)} />
                <Button size="sm" type="submit" disabled={!areaName().trim()}>Add area</Button>
              </form>
              <p class="text-xs text-muted-foreground">{pick() ? `At ${pick()!.lat.toFixed(4)}, ${pick()!.lng.toFixed(4)}.` : "At the map's centre (or click the map)."}</p>
              <Show when={msg()}><p role="status" class="text-xs">{msg()}</p></Show>
              <ul class="divide-y">
                <For each={areas()}>{(a) => (
                  <li class="flex items-center gap-2 py-1.5" data-testid="area">
                    <button type="button" class="min-w-0 flex-1 truncate text-left font-medium hover:text-primary" onClick={() => map?.flyTo({ center: [a.lng, a.lat], zoom: 14 })}>{a.name}</button>
                    <span class="text-xs tabular-nums text-muted-foreground">{a.visits} {a.visits === 1 ? "visit" : "visits"}{a.seconds ? ` · ${(a.seconds / 3600).toFixed(1)} h` : ""}</span>
                    <button type="button" aria-label={sure() === a.id ? `Remove ${a.name}?` : `Remove ${a.name}`} onBlur={() => setSure("")} onClick={() => removeArea(a.id)}
                      class={sure() === a.id ? "text-xs font-semibold text-bad" : "text-muted-foreground hover:text-bad"}>{sure() === a.id ? "Remove?" : <Trash2 class="h-3.5 w-3.5" />}</button>
                  </li>)}</For>
              </ul>
            </CardContent></Card>

          <Card data-testid="visited"><CardHeader title="Countries and cities" subtitle="Where your points went in this range, by days there." />
            <CardContent class="space-y-3 text-sm">
              <Show when={places()} fallback={<p class="text-muted-foreground">Loading…</p>}>{(p) => <>
                <Show when={p().countries.length} fallback={<p class="text-muted-foreground">No countries yet in this range.</p>}>
                  <ul class="space-y-1"><For each={p().countries}>{(c) => <li class="flex items-center gap-2"><Flag cc={c.cc} /><span class="flex-1">{c.name}</span><span class="text-xs tabular-nums text-muted-foreground">{c.days} {c.days === 1 ? "day" : "days"}</span></li>}</For></ul>
                </Show>
                <Show when={p().cities.length}>
                  <div class="flex flex-wrap gap-1.5" data-testid="visited-cities"><For each={p().cities.slice(0, 60)}>{(c) => <span class="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs"><Flag cc={c.cc} />{c.name}<span class="tabular-nums text-muted-foreground">{c.days}d</span></span>}</For></div>
                </Show>
              </>}</Show>
            </CardContent></Card>
        </div>
      </div>
    </>
  );
}
