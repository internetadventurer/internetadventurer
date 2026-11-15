/** Download buttons for an export (CSV, JSON, GeoJSON, KML), with Google Earth and Google Drive hand-offs next to GeoJSON. */
import { createSignal, For, Show } from "solid-js";
import { Download, Earth, HardDriveUpload } from "@lucide/solid";
import { ButtonLink } from "~/components/ui/button";
import { saveToDrive } from "~/lib/drive";

const EARTH = "https://earth.google.com/web/";
const fileName = (href: string) => decodeURIComponent(href.split("?")[0].split("/").pop() ?? "export.geojson");

export function ExportLinks(props: { href: (fmt: string) => string; formats?: readonly string[]; name?: string }) {
  const formats = () => props.formats ?? ["csv", "json", "geojson", "kml"];
  const [note, setNote] = createSignal<{ text: string; link?: string; earth?: boolean } | null>(null);
  const [busy, setBusy] = createSignal(false);
  const geo = () => props.href("geojson");
  const name = () => props.name ? `${props.name.replace(/[^\w\- ]+/g, "").trim() || "export"}.geojson` : fileName(geo());
  /** Google Earth can't open a link: download the GeoJSON, open Earth, and say how to import it. */
  const toEarth = () => {
    const a = document.createElement("a"); a.href = geo(); a.download = name(); a.click();
    window.open(EARTH, "_blank", "noopener");
    setNote({ text: `In Google Earth: New → Import file → Upload from device → ${name()}.` });
  };
  const toDrive = async () => {
    setBusy(true); setNote({ text: "Saving to your Google Drive…" });
    try {
      const r = await fetch(geo());
      if (!r.ok) throw new Error(`export failed (${r.status})`);
      const f = await saveToDrive(name(), await r.blob(), "application/geo+json");
      setNote({ text: `Saved ${name()} to your Drive. In Google Earth: New → Import file → Import from Drive.`, link: f.url, earth: true });
    } catch (e: any) { setNote({ text: String(e?.message ?? e) }); }
    finally { setBusy(false); }
  };
  return (
    <div class="flex flex-col items-end gap-1.5" data-testid="export-links">
      <div class="flex flex-wrap items-center gap-1.5">
        <For each={formats()}>{(f) => (
          <span class="inline-flex items-center gap-1">
            <ButtonLink variant="outline" size="sm" href={props.href(f)}><Download class="h-3.5 w-3.5" />{f === "geojson" ? "GeoJSON" : f.toUpperCase()}</ButtonLink>
            <Show when={f === "geojson"}>
              <button type="button" onClick={toEarth} title="Open in Google Earth" aria-label="Open in Google Earth"
                class="grid h-8 w-8 place-items-center rounded-full ring-1 ring-border hover:bg-muted"><Earth class="h-4 w-4" /></button>
              <button type="button" onClick={toDrive} disabled={busy()} title="Save to Google Drive (then open in Google Earth)" aria-label="Save to Google Drive"
                class="grid h-8 w-8 place-items-center rounded-full ring-1 ring-border hover:bg-muted disabled:opacity-50"><HardDriveUpload class="h-4 w-4" /></button>
            </Show>
          </span>)}</For>
      </div>
      <Show when={note()}>{(n) => <p role="status" class="max-w-md text-right text-xs">{n().text}
        <Show when={n().link}> <a href={n().link} target="_blank" rel="noopener" class="underline">Open in Drive</a></Show>
        <Show when={n().earth}> · <a href={EARTH} target="_blank" rel="noopener" class="underline">Open Google Earth</a></Show></p>}</Show>
    </div>
  );
}
