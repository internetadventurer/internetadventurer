/**
 * Find the place you're at: your places nearest first, then Foursquare's open places and notable places around you,
 * filtered as you type (all local and free). "Search further" asks OpenStreetMap, and Foursquare or Google when Admin
 * allows paid searches, only when pressed. Any result can be used as it is or edited first; or add a new place.
 */
import { createSignal, For, onCleanup, Show } from "solid-js";
import { LocateFixed, Pencil, Plus } from "@lucide/solid";
import { errText } from "~/lib/api";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { draftFrom, places, type Candidate, type Draft, type Found, type Where } from "./api";

export type Picked = { venue_id?: string; place_id?: string; name: string; sub?: string };
type Further = { provider: "osm" | "foursquare" | "google"; places: Candidate[]; credit?: string; blocked?: string };
const LABEL = { osm: "OpenStreetMap", foursquare: "Foursquare", google: "Google" } as const;
const row = "flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm hover:bg-muted focus-visible:bg-muted";

export function PlaceFinder(props: { here: Where; onHere: (w: Where) => void; onPick: (p: Picked) => void; onEdit: (d: Draft) => void }) {
  const [q, setQ] = createSignal(""), [found, setFound] = createSignal<Found | null>(null), [locErr, setLocErr] = createSignal("");
  const [status, setStatus] = createSignal(""), [busy, setBusy] = createSignal(""), [further, setFurther] = createSignal<Further | null>(null);
  let seq = 0, timer: ReturnType<typeof setTimeout> | undefined, said: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => { clearTimeout(timer); clearTimeout(said); });
  const lookup = async (at: Where = props.here) => {
    const mine = ++seq, text = q().trim();
    if (!at && text.length < 2) { setFound(null); return; }
    try {
      const r = await places.find(at, text);
      if (mine !== seq) return;
      setFound(r);
      const n = r.yours.length + r.open.length + r.reference.length;
      clearTimeout(said);   // one announcement once typing settles, not one per keystroke
      said = setTimeout(() => setStatus(n ? `${n} place${n === 1 ? "" : "s"}${text ? ` matching “${text}”` : " near you"}.` : "Nothing found. Search further or add it."), 700);
    } catch (e) { if (mine === seq) setLocErr(errText(e)); }
  };
  const type = (v: string) => { setQ(v); setFurther(null); clearTimeout(timer); timer = setTimeout(() => void lookup(), 250); };
  const locate = () => {
    setLocErr("");
    if (!navigator.geolocation) return setLocErr("This browser can't share its location. Find your place by name instead.");
    navigator.geolocation.getCurrentPosition((p) => { const w = { lat: p.coords.latitude, lng: p.coords.longitude }; props.onHere(w); void lookup(w); },
      () => setLocErr("Location wasn't shared. Find your place by name instead."), { enableHighAccuracy: true, timeout: 10_000 });
  };
  const searchFurther = async (provider: Further["provider"]) => {
    setBusy(provider); setLocErr("");
    try {
      const r = provider === "osm" ? await places.osm(props.here, q()) : await places.paid(provider, props.here, q());
      setFurther({ provider, ...r });
      setStatus(r.blocked ? `${LABEL[provider]}: ${r.blocked}.` : `${r.places.length} from ${LABEL[provider]}.`);
    } catch (e) { setLocErr(errText(e)); } finally { setBusy(""); }
  };
  // a result you check in at as it is becomes one of your places first (Google's need their name and pin checked)
  const use = async (c: Candidate) => {
    if (c.source === "reference") return props.onPick({ place_id: c.ref!, name: c.name, sub: c.category ?? undefined });
    if (c.source === "google") return props.onEdit(draftFrom(c, props.here));
    setBusy(c.ref ?? c.name);
    try { const r = await places.create(draftFrom(c, props.here)); props.onPick({ venue_id: r.id, name: c.name, sub: c.city ?? undefined }); }
    catch (e) { setLocErr(errText(e)); } finally { setBusy(""); }
  };
  const blank = () => props.onEdit({ source: "here", ref: null, name: q().trim(), lat: props.here?.lat ?? null, lng: props.here?.lng ?? null, cc: found()?.city?.cc ?? null, city: found()?.city?.name ?? null });

  const Result = (p: { c: Candidate }) => (
    <li class="flex items-center gap-1">
      <button type="button" class={row} disabled={busy() === (p.c.ref ?? p.c.name)} onClick={() => use(p.c)}>
        <span class="min-w-0 flex-1"><span class="block truncate font-medium">{p.c.name}</span>
          <span class="block truncate text-xs text-muted-foreground">{[p.c.category, p.c.address, p.c.city, p.c.km != null ? `${p.c.km} km` : null].filter(Boolean).join(" · ")}</span></span>
      </button>
      <Show when={p.c.source !== "reference"}>
        <Button type="button" size="icon" variant="ghost" aria-label={`Edit ${p.c.name} first`} onClick={() => props.onEdit(draftFrom(p.c, props.here))}><Pencil class="h-3.5 w-3.5" /></Button></Show>
    </li>);

  return (
    <div class="space-y-3" data-testid="place-finder">
      <div class="flex flex-wrap items-end gap-2">
        <Button type="button" variant="outline" onClick={locate}><LocateFixed class="h-4 w-4" />{props.here ? "Update my location" : "Places near me"}</Button>
        <search class="min-w-48 flex-1">
          <label for="place-q" class="mb-1 block text-xs font-medium">Find a place</label>
          <Input id="place-q" type="search" placeholder="Name of the place" value={q()} onInput={(e) => type(e.currentTarget.value)}
            autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck={false} enterkeyhint="search" />
        </search>
      </div>
      <Show when={locErr()}><p role="alert" class="text-xs text-bad">{locErr()}</p></Show>
      <p role="status" class="sr-only">{status()}</p>

      <Show when={found()}>{(f) => <>
        <Show when={f().yours.length}>
          <section aria-labelledby="pf-yours"><h3 id="pf-yours" class="mb-1 px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Your places</h3>
            <ul><For each={f().yours}>{(v) => <li><button type="button" class={row} onClick={() => props.onPick({ venue_id: v.id, name: v.name, sub: v.city ?? undefined })}>
              <span class="min-w-0 flex-1"><span class="block truncate font-medium">{v.name}</span>
                <span class="block truncate text-xs text-muted-foreground">{[v.category, v.city, v.km != null ? `${v.km} km` : null, v.visits ? `${v.visits} visit${v.visits === 1 ? "" : "s"}` : null].filter(Boolean).join(" · ")}</span></span>
            </button></li>}</For></ul></section>
        </Show>
        <Show when={f().open.length}>
          <section aria-labelledby="pf-open"><h3 id="pf-open" class="mb-1 px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Around you · Foursquare open places</h3>
            <ul><For each={f().open}>{(c) => <Result c={c} />}</For></ul></section>
        </Show>
        <Show when={f().reference.length}>
          <section aria-labelledby="pf-ref"><h3 id="pf-ref" class="mb-1 px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Notable places</h3>
            <ul><For each={f().reference}>{(c) => <Result c={c} />}</For></ul></section>
        </Show>
      </>}</Show>

      <Show when={q().trim().length >= 2}>
        <section aria-labelledby="pf-further" class="rounded-2xl border p-3">
          <h3 id="pf-further" class="mb-2 text-xs font-semibold">Not here? Search further for “{q().trim()}”</h3>
          <div class="flex flex-wrap gap-2">
            <For each={["osm", "foursquare", "google"] as const}>{(p) =>
              <Button type="button" size="sm" variant="outline" disabled={busy() === p} onClick={() => searchFurther(p)}>{LABEL[p]}</Button>}</For>
          </div>
          <Show when={further()}>{(r) => <div class="mt-2">
            <Show when={r().blocked}><p class="text-xs text-muted-foreground">{LABEL[r().provider]} isn't available: {r().blocked}.</p></Show>
            <Show when={!r().blocked && !r().places.length}><p class="text-xs text-muted-foreground">{LABEL[r().provider]} found nothing.</p></Show>
            <ul><For each={r().places}>{(c) => <Result c={c} />}</For></ul>
            <Show when={r().credit}><p class="mt-1 text-[11px] text-muted-foreground">{r().credit}</p></Show>
          </div>}</Show>
        </section>
      </Show>

      <Button type="button" variant="ghost" onClick={blank}><Plus class="h-4 w-4" />Add a new place{q().trim() ? `: “${q().trim()}”` : ""}</Button>
    </div>
  );
}
