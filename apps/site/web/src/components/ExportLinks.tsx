/**
 * Rich export for a view: Google Earth and Google Maps first (look at the area right away, or bring every place in as
 * a layer), Google Drive, then the files (CSV, KML, JSON, GeoJSON).
 */
import { errText } from "../lib/api";
import { createSignal, For, onCleanup, Show } from "solid-js";
import { Portal } from "@solidjs/web";
import { ChevronDown, Download, Earth, HardDriveUpload, Layers, Map as MapIcon, Navigation } from "@lucide/solid";
import { ButtonLink } from "~/components/ui/button";
import { saveToDrive } from "~/lib/drive";
import { MY_MAPS } from "~/lib/gmaps";

const EARTH = "https://earth.google.com/web/";
const LABEL: Record<string, string> = { csv: "CSV", kml: "KML", json: "JSON", geojson: "GeoJSON", gpx: "GPX" };
export type View = { lat: number; lng: number; zoom?: number; name?: string };

/** Google Earth at a place, from above (zoom ~ map zoom). */
const earthAt = (v: View) => `${EARTH}@${v.lat.toFixed(5)},${v.lng.toFixed(5)},0a,${Math.round(40_000_000 / 2 ** (v.zoom ?? 5))}d,35y,0h,0t,0r`;
/** Google Maps at a place: the named place when there is one, else the area. */
const mapsAt = (v: View) => v.name
  ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(v.name)}`
  : `https://www.google.com/maps/@${v.lat.toFixed(5)},${v.lng.toFixed(5)},${Math.round(v.zoom ?? 5)}z`;

/** Google Maps over an area (MapLibre's 512 px tiles sit one zoom level below Google's 256 px ones). */
const mapsArea = (v: View) => `https://www.google.com/maps/@${v.lat.toFixed(5)},${v.lng.toFixed(5)},${Math.min(21, Math.max(2, Math.round((v.zoom ?? 4) + 1)))}z`;

/** The centre and a zoom that fits a set of points. */
export function viewOf(points: { lat?: number | null; lng?: number | null }[], name?: string): View | undefined {
  const ps = points.filter((p) => p.lat != null && p.lng != null) as { lat: number; lng: number }[];
  if (!ps.length) return undefined;
  const lats = ps.map((p) => p.lat), lngs = ps.map((p) => p.lng);
  const span = Math.max(Math.max(...lats) - Math.min(...lats), Math.max(...lngs) - Math.min(...lngs), 0.01);
  return { lat: (Math.max(...lats) + Math.min(...lats)) / 2, lng: (Math.max(...lngs) + Math.min(...lngs)) / 2,
    zoom: Math.max(2, Math.min(15, Math.round(Math.log2(360 / span)))), name };
}

function Menu(props: { icon: any; label: string; children: any; testid?: string }) {
  const [open, setOpen] = createSignal(false);
  const [pos, setPos] = createSignal({ top: 0, right: 0 });
  let btn!: HTMLButtonElement, panel: HTMLDivElement | undefined;
  // close on a press anywhere else (not on blur: that fires before a menu item's click lands)
  const outside = (e: PointerEvent) => { if (!btn.contains(e.target as Node) && !panel?.contains(e.target as Node)) setOpen(false); };
  document.addEventListener("pointerdown", outside);
  onCleanup(() => document.removeEventListener("pointerdown", outside));
  const toggle = () => { const r = btn.getBoundingClientRect(); setPos({ top: r.bottom + 8, right: Math.max(8, innerWidth - r.right) }); setOpen(!open()); };
  return (
    <span class="relative">
      <button ref={btn} type="button" onClick={toggle} aria-expanded={open() ? "true" : "false"} aria-label={props.label} title={props.label}
        class="inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-sm ring-1 ring-border hover:bg-muted"><props.icon class="h-4 w-4" />
        <span class="hidden sm:inline">{props.label.replace(/^Google /, "")}</span><ChevronDown class="h-3 w-3 opacity-60" /></button>
      <Show when={open()}>
        {/* in a portal: page headers clip their overflow */}
        <Portal>
          <div ref={panel} style={{ position: "fixed", top: `${pos().top}px`, right: `${pos().right}px` }}
            class="z-50 w-72 rounded-2xl border bg-card p-1.5 text-left text-sm text-foreground shadow-xl" data-testid={props.testid}
            onClick={() => setOpen(false)}>{props.children}</div>
        </Portal>
      </Show>
    </span>
  );
}
const Item = (p: { icon: any; title: string; sub?: string; href?: string; onClick?: () => void; download?: boolean }) => (
  <a href={p.href ?? "#"} target={p.href && !p.download ? "_blank" : undefined} rel="noopener" download={p.download ? "" : undefined}
    onClick={(e) => { if (p.onClick) { e.preventDefault(); p.onClick(); } }} class="flex items-start gap-2 rounded-xl p-2 hover:bg-muted">
    <p.icon class="mt-0.5 h-4 w-4 shrink-0 text-primary" /><span><span class="font-medium">{p.title}</span>
      <Show when={p.sub}><span class="block text-xs text-muted-foreground">{p.sub}</span></Show></span></a>
);

export function ExportLinks(props: { href: (fmt: string) => string; formats?: readonly string[]; name?: string; view?: View }) {
  const formats = () => props.formats ?? ["csv", "kml", "json", "geojson"];
  const [note, setNote] = createSignal<{ text: string; link?: string; earth?: boolean } | null>(null);
  const [busy, setBusy] = createSignal(false);
  const base = () => (props.name ?? decodeURIComponent(props.href("geojson").split("?")[0].split("/").pop() ?? "export").replace(/\.\w+$/, ""))
    .replace(/[^\w\- ]+/g, "").trim() || "export";
  const fetchTo = (fmt: string) => { const a = document.createElement("a"); a.href = props.href(fmt); a.download = `${base()}.${fmt}`; a.click(); };
  const toEarth = () => { fetchTo("kml"); window.open(EARTH, "_blank", "noopener");
    setNote({ text: `In Google Earth: New → Import file → Upload from device → ${base()}.kml` }); };
  const toMyMaps = () => { fetchTo("kml"); window.open(MY_MAPS, "_blank", "noopener");
    setNote({ text: `In My Maps: Create a new map → Import → ${base()}.kml. The layer shows in Google Maps under Saved → Maps.` }); };
  const toDrive = async () => {
    setBusy(true); setNote({ text: "Saving to your Google Drive…" });
    try {
      const r = await fetch(props.href("kml"));
      if (!r.ok) throw new Error(`export failed (${r.status})`);
      const f = await saveToDrive(`${base()}.kml`, await r.blob(), "application/vnd.google-earth.kml+xml");
      setNote({ text: `Saved ${base()}.kml to your Drive. In Google Earth: New → Import file → Import from Drive.`, link: f.url, earth: true });
    } catch (e: any) { setNote({ text: errText(e) }); }
    finally { setBusy(false); }
  };
  return (
    <div class="flex flex-col items-end gap-1.5" data-testid="export-links">
      <div class="flex flex-wrap items-center justify-end gap-1.5">
        <Menu icon={Earth} label="Google Earth" testid="earth-menu">
          <Show when={props.view}>{(v) => <Item icon={Navigation} title="Fly there in Google Earth" sub="Opens Earth over this area" href={earthAt(v())} />}</Show>
          <Item icon={Layers} title="Bring every place into Google Earth" sub="Downloads a KML and opens Earth to import it" onClick={toEarth} />
        </Menu>
        <Menu icon={MapIcon} label="Google Maps" testid="maps-menu">
          <Show when={props.view}>{(v) => <Item icon={Navigation} title={v().name ? `Search “${v().name}” in Google Maps` : "Open this area in Google Maps"} href={mapsAt(v())} />}</Show>
          <Item icon={Layers} title="Add as a My Maps layer" sub="Downloads a KML and opens My Maps to import it" onClick={toMyMaps} />
        </Menu>
        <button type="button" onClick={toDrive} disabled={busy()} title="Save to Google Drive (then open in Google Earth)" aria-label="Save to Google Drive"
          class="grid h-8 w-8 place-items-center rounded-full ring-1 ring-border hover:bg-muted disabled:opacity-50"><HardDriveUpload class="h-4 w-4" /></button>
        <For each={formats()}>{(f) => (
          <ButtonLink variant="outline" size="sm" href={props.href(f)}><Download class="h-3.5 w-3.5" />{LABEL[f] ?? f.toUpperCase()}</ButtonLink>)}</For>
      </div>
      <Show when={note()}>{(n) => <p role="status" class="max-w-md text-right text-xs">{n().text}
        <Show when={n().link}> <a href={n().link} target="_blank" rel="noopener" class="underline">Open in Drive</a></Show>
        <Show when={n().earth}> · <a href={EARTH} target="_blank" rel="noopener" class="underline">Open Google Earth</a></Show></p>}</Show>
    </div>
  );
}

/** "Open this area in Google Maps": the map's current view when it has moved, else the scope's own extent. */
export function OpenAreaInMaps(props: { view?: View; fallback?: View; class?: string }) {
  const v = () => props.view ?? props.fallback;
  return (
    <Show when={v()}>{(x) => (
      <a href={mapsArea(x())} target="_blank" rel="noopener" data-testid="open-area-maps"
        class={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ring-1 ring-border transition hover:bg-muted ${props.class ?? ""}`}>
        <MapIcon class="h-3.5 w-3.5" />Open this area in Google Maps</a>)}</Show>);
}
