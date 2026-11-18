/** Find a place to add to a tour or a trip: the place reference, the landmark collections and your own places, each
 * with coordinates. Typing a name with no match still lets you add it as a note. */
import { createSignal, For, onCleanup, Show } from "solid-js";
import { MapPin, Search } from "@lucide/solid";
import { get } from "~/lib/api";
import { Flag } from "~/components/Flag";

export type Picked = { name: string; lat: number | null; lng: number | null; cc?: string | null; ref?: string | null };

export function PlaceSearch(props: { onPick: (p: Picked) => void; placeholder?: string; allowText?: boolean; label?: string }) {
  const [q, setQ] = createSignal(""), [hits, setHits] = createSignal<any[]>([]), [busy, setBusy] = createSignal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(timer));
  const search = (v: string) => {
    setQ(v); clearTimeout(timer);
    if (v.trim().length < 2) { setHits([]); return; }
    timer = setTimeout(async () => {
      setBusy(true);
      try { setHits((await get("/api/v1/plan/places", { q: v.trim() })).places ?? []); } catch { setHits([]); } finally { setBusy(false); }
    }, 250);
  };
  const pick = (p: Picked) => { props.onPick(p); setQ(""); setHits([]); };
  return (
    <div class="relative" data-testid="place-search">
      <label class="flex items-center gap-2 rounded-full border bg-card px-3.5 py-1.5 text-sm focus-within:ring-4 focus-within:ring-ring">
        <Search class="h-4 w-4 text-muted-foreground" />
        <input aria-label={props.label ?? "Find a place"} class="min-w-0 flex-1 bg-transparent outline-none" placeholder={props.placeholder ?? "Find a place"} value={q()}
          onInput={(e) => search(e.currentTarget.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && props.allowText && q().trim() && !hits().length) { e.preventDefault(); pick({ name: q().trim(), lat: null, lng: null }); } }} />
        <Show when={busy()}><span class="text-xs text-muted-foreground">…</span></Show>
      </label>
      <Show when={q().trim().length >= 2 && (hits().length || props.allowText)}>
        <ul class="absolute z-30 mt-1 max-h-72 w-full overflow-auto rounded-2xl border bg-card p-1 text-sm shadow-xl" role="listbox">
          <For each={hits()}>{(h: any) => (
            <li><button type="button" role="option" aria-selected="false" class="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left hover:bg-muted"
              onClick={() => pick({ name: h.name, lat: h.lat, lng: h.lng, cc: h.cc, ref: h.ref })}>
              <Flag cc={h.cc} /><span class="min-w-0 flex-1 truncate font-medium">{h.name}</span><span class="shrink-0 text-xs text-muted-foreground">{h.what}</span></button></li>)}</For>
          <Show when={props.allowText}>
            <li><button type="button" class="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-muted-foreground hover:bg-muted"
              onClick={() => pick({ name: q().trim(), lat: null, lng: null })}><MapPin class="h-4 w-4" />Add “{q().trim()}” as a note</button></li>
          </Show>
        </ul>
      </Show>
    </div>
  );
}
