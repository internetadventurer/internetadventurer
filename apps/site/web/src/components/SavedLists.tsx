/**
 * Account › Google saved lists: choose Takeout's "Saved Places.json" or saved-list CSVs (several at once), see what each
 * holds, then import them into your lists (each list in parts; importing the same list again replaces it).
 */
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { Link } from "@tanstack/solid-router";
import { createSignal, For, Show } from "solid-js";
import { Bookmark } from "@lucide/solid";
import { del, errText, get, post } from "~/lib/api";
import { parseSaved, type SavedList } from "~/lib/saved-lists";
import { n } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";

const PART = 500;

export function SavedListsCard() {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["saved-lists"], queryFn: () => get("/api/v1/saved-lists") }));
  const [ready, setReady] = createSignal<SavedList[]>([]), [busy, setBusy] = createSignal(""), [msg, setMsg] = createSignal(""), [sure, setSure] = createSignal("");
  const read = async (files: FileList) => {
    setMsg(""); setReady([]);
    const out: SavedList[] = [], skipped: string[] = [];
    for (const f of Array.from(files)) { const l = parseSaved(f.name, await f.text()); if (l && l.items.length) out.push(l); else skipped.push(f.name); }
    setReady(out);
    if (skipped.length) setMsg(`Not a Google saved list: ${skipped.join(", ")}. Use Takeout's "Saved Places.json" or the CSVs in its Saved folder.`);
  };
  const send = async () => {
    try {
      for (const l of ready()) {
        setBusy(`Importing ${l.name}…`);
        const parts = Math.max(1, Math.ceil(l.items.length / PART));
        for (let i = 0; i < parts; i++)
          await post("/api/v1/saved-lists", { name: l.name, source: l.source, part: i, last: i === parts - 1, items: l.items.slice(i * PART, (i + 1) * PART) });
      }
      const total = ready().reduce((a, l) => a + l.items.length, 0);
      setMsg(`Imported ${n(total)} places into ${ready().length} ${ready().length === 1 ? "list" : "lists"}.`);
      setReady([]);
    } catch (e) { setMsg(errText(e)); }
    finally { setBusy(""); qc.invalidateQueries({ queryKey: ["saved-lists"] }); }
  };
  const remove = async (id: string) => {
    if (sure() !== id) { setSure(id); return; }
    await del(`/api/v1/saved-lists/${encodeURIComponent(id)}`).catch((e) => setMsg(errText(e)));
    setSure(""); qc.invalidateQueries({ queryKey: ["saved-lists"] });
  };
  return (
    <Card data-testid="saved-lists"><CardHeader title={<><Bookmark class="mr-1.5 inline h-4 w-4" />Google saved lists</>}
      subtitle={'From Google Takeout: "Saved Places.json" (your starred places) or the CSV for each saved list. Read in your browser; you see each list before it comes in.'} />
      <CardContent class="space-y-3 text-sm">
        <label class="inline-flex cursor-pointer items-center gap-2 rounded-full border px-4 py-2 hover:bg-muted">
          <Bookmark class="h-4 w-4" />Choose files
          <input type="file" multiple class="sr-only" aria-label="Google saved list files" accept=".json,.geojson,.csv"
            onChange={(e) => { const f = e.currentTarget.files; if (f?.length) void read(f); e.currentTarget.value = ""; }} /></label>
        <Show when={ready().length}>
          <div class="rounded-xl bg-muted p-3" data-testid="saved-preview">
            <ul class="space-y-1"><For each={ready()}>{(l) => { const placed = l.items.filter((i) => i.lat != null).length;
              return <li><b>{l.name}</b> · {n(l.items.length)} places{placed < l.items.length ? `, ${n(placed)} with a location (the rest stay on the list, off maps)` : ""}
                <span class="block truncate text-xs text-muted-foreground">{l.items.slice(0, 4).map((i) => i.name).join(" · ")}{l.items.length > 4 ? " …" : ""}</span></li>; }}</For></ul>
            <p class="mt-1 text-xs text-muted-foreground">They become lists of yours, next to your Foursquare lists. Importing the same list again replaces it.</p>
            <div class="mt-2 flex gap-2"><Button size="sm" disabled={!!busy()} onClick={send}>Import {ready().length === 1 ? "this list" : `${ready().length} lists`}</Button>
              <Button size="sm" variant="ghost" onClick={() => setReady([])}>Cancel</Button></div>
          </div>
        </Show>
        <Show when={busy() || msg()}><p role="status" class="rounded-xl bg-muted px-3 py-2">{busy() || msg()}</p></Show>
        <Show when={q.data?.lists?.length}>
          <ul class="divide-y text-xs"><For each={q.data.lists}>{(l: any) => (
            <li class="flex flex-wrap items-center gap-2 py-1.5">
              <Link to="/lists/$listId" params={{ listId: l.id }} class="font-medium hover:text-primary">{l.name}</Link>
              <span class="text-muted-foreground">{n(l.item_count)} places · {n(l.placed)} on the map</span>
              <button type="button" class={`ml-auto hover:underline ${sure() === l.id ? "font-semibold text-bad" : "text-muted-foreground"}`} onBlur={() => setSure("")}
                onClick={() => remove(l.id)}>{sure() === l.id ? `Remove ${l.name}?` : "Remove"}</button>
            </li>)}</For></ul>
        </Show>
      </CardContent></Card>
  );
}
