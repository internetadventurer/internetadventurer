/** Share a route to Google Maps: open directions (split into ≤10-stop links) or add it as a layer in Google My Maps (KML import). */
import { createSignal, For, Show } from "solid-js";
import { Layers, Map as MapIcon, Navigation } from "@lucide/solid";
import { directionLinks, download, kml, MY_MAPS, type Pt } from "~/lib/gmaps";

export function GoogleMapsShare(props: { name: string; groups: { name: string; points: Pt[] }[]; kmlUrl?: string; mode?: "driving" | "walking" | "transit" }) {
  const [open, setOpen] = createSignal(false);
  const [layered, setLayered] = createSignal(false);
  const pts = () => props.groups.flatMap((g) => g.points);
  const file = () => `${props.name.replace(/[^\w\- ]+/g, "").trim() || "route"}.kml`;
  const addLayer = () => {
    if (props.kmlUrl) { const a = document.createElement("a"); a.href = props.kmlUrl; a.download = file(); a.click(); }
    else download(file(), kml(props.name, props.groups));
    window.open(MY_MAPS, "_blank", "noopener");
    setLayered(true);
  };
  return (
    <div class="relative inline-block" data-testid="gmaps-share">
      <button onClick={() => setOpen(!open())} aria-expanded={open() ? "true" : "false"}
        class="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium ring-1 ring-border hover:bg-muted">
        <MapIcon class="h-4 w-4" />Route in Google Maps</button>
      <Show when={open()}>
        <div class="absolute right-0 z-30 mt-2 w-80 rounded-2xl border bg-card p-3 text-sm shadow-xl">
          <button onClick={addLayer} class="flex w-full items-start gap-2 rounded-xl p-2 text-left hover:bg-muted">
            <Layers class="mt-0.5 h-4 w-4 text-primary" />
            <span><span class="font-medium">Add as a layer in My Maps</span>
              <span class="block text-xs text-muted-foreground">Downloads {file()} with all {pts().length} places and opens Google My Maps.</span></span>
          </button>
          <Show when={layered()}>
            <p role="status" class="mx-2 mb-2 rounded-lg bg-primary/5 p-2 text-xs">In My Maps: <b>Create a new map</b> → <b>Import</b> → choose
              <b> {file()}</b>. The places appear as a layer you can share, and they show in the Google Maps app under Saved → Maps.</p>
          </Show>
          <div class="mt-1 border-t pt-2">
            <div class="mb-1 flex items-center gap-1.5 px-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground"><Navigation class="h-3.5 w-3.5" />Directions</div>
            <For each={directionLinks(pts(), props.mode)}>{(l) => (
              <a href={l.url} target="_blank" rel="noopener" class="block truncate rounded-lg px-2 py-1.5 hover:bg-muted">{l.label}</a>
            )}</For>
          </div>
        </div>
      </Show>
    </div>
  );
}
