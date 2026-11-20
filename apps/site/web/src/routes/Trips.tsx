import { ExportLinks, viewOf } from "~/components/ExportLinks";
import { GoogleMapsShare } from "~/components/GoogleMapsShare";
import { revealSoon } from "~/components/Reveal";
import { HomesTimeline } from "~/components/Homes";
import { Flag } from "~/components/Flag";
import { useMutation, useQuery, useQueryClient } from "@tanstack/solid-query";
import { exploreUrl } from "~/lib/fsq";
import { StoryTeaser } from "~/components/StoryTeaser";
import { Link, useNavigate, useSearch } from "@tanstack/solid-router";
import { createMemo, createSignal, For, Show } from "solid-js";
import { BookOpen, Camera, ChevronLeft, Compass, ChevronRight, Download, EyeOff, Eye, Home, Link2, Merge, Pencil, Plane, Scissors, Search, SlidersHorizontal, X } from "@lucide/solid";
import { get, post, errText } from "~/lib/api";
import { n } from "~/lib/utils";
import { startJob } from "~/lib/jobs";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Badge } from "~/components/ui/badge";
import { Skeleton } from "~/components/ui/skeleton";
import { PageHeader, Stat } from "~/components/Stat";
import { TripMap } from "~/components/TripMap";
import { Journal } from "~/components/Journal";
import { MapView } from "~/components/MapView";

const fmtRange = (a: string, b: string) => (a === b ? a : `${a} → ${b}`);
const photoUrl = (id: string, thumb?: boolean) => `/api/v1/photos/${encodeURIComponent(id)}${thumb ? "?thumb=1" : ""}`;

/** Private: trips inferred from the member's checkins, with journals, maps, edits and downloads. */
export default function Trips() {
  const search = useSearch({ from: "/trips" }) as () => { id?: string; year?: string };
  const navigate = useNavigate();
  const go = (s: Record<string, string | undefined>) => navigate({ to: "/trips", search: { ...search(), ...s } as any });
  /** Open a trip: select it and bring its full-width detail into view. */
  const open = (id: string) => {
    go({ id });
    revealSoon("#trip-detail");   // the detail mounts after the route update: then scroll to it and highlight it
  };
  const q = useQuery(() => ({ queryKey: ["trips"], queryFn: () => get("/api/v1/trips") }));
  const [showHidden, setShowHidden] = createSignal(false);
  const [showSettings, setShowSettings] = createSignal(false);
  const year = () => (search().year ? Number(search().year) : null);
  const [filter, setFilter] = createSignal("");
  const [sort, setSort] = createSignal<"recent" | "longest" | "farthest" | "countries">("recent");
  const SORTS = { recent: (a: any, b: any) => b.start_ts - a.start_ts, longest: (a: any, b: any) => b.days - a.days,
    farthest: (a: any, b: any) => b.km - a.km, countries: (a: any, b: any) => b.countries.length - a.countries.length || b.days - a.days };
  const list = createMemo(() => {
    const f = filter().trim().toLowerCase();
    return (q.data?.trips ?? []).filter((t: any) => (showHidden() || !t.hidden) && (!year() || t.year === year())
      && (!f || [t.name, ...t.countries, ...t.cities].some((s: string) => s?.toLowerCase().includes(f)))).sort(SORTS[sort()]);
  });
  // the selected trip's neighbours in the current list, for prev / next
  const neighbours = createMemo(() => { const i = list().findIndex((t: any) => t.id === search().id);
    return { prev: i > 0 ? list()[i - 1] : null, next: i >= 0 && i < list().length - 1 ? list()[i + 1] : null }; });
  const maxDays = createMemo(() => Math.max(1, ...list().map((t: any) => t.days)));
  const maxYearDays = createMemo(() => Math.max(1, ...(q.data?.years ?? []).map((y: any) => y.days)));
  // every stop of every listed trip on one map: bubble size = checkins, click opens the trip
  const overview = createMemo(() => ({ type: "FeatureCollection", features: list().flatMap((t: any) => t.stops.map((s: any) => ({
    type: "Feature", geometry: { type: "Point", coordinates: [s.lng, s.lat] },
    properties: { id: t.id, name: s.name, category: t.name, city: `${t.start} · ${t.days} days`, n: s.checkins, private: 0 } }))) }));
  const ySum = () => (q.data?.years ?? []).find((y: any) => y.year === year());
  return (
    <>
      <PageHeader title={<><Plane class="mr-2 inline h-7 w-7 text-primary" />Trips</>}
        subtitle="Every trip you've taken, found automatically in your checkins, visits and photos: where you went, from which home, for how long. Open one for its journal, photos and route, or send it to Google Maps. Only you see these."
        actions={<div class="flex gap-2">
          <Link to="/journeys" class="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium vibrant text-primary-foreground"><Compass class="h-4 w-4" />Plan your next trip</Link>
          <Button variant="outline" onClick={() => setShowSettings(!showSettings())}><SlidersHorizontal class="h-4 w-4" />Detection</Button>
          <a href="/trips/export.kml" class="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium ring-1 ring-border hover:bg-muted"><Download class="h-4 w-4" />All trips (KML)</a>
        </div>} />
      <Show when={q.data} fallback={<Skeleton class="h-96" />}>
        <Show when={showSettings()}><Settings data={q.data} /></Show>
        <StoryTeaser show="cities" class="mb-6" />
        <HomesTimeline homes={q.data.homes} class="mb-6" />
        <div class="mb-4 flex flex-wrap gap-2">
          <button onClick={() => go({ year: undefined })} class={`rounded-full px-3 py-1 text-sm ring-1 ring-border ${!year() ? "bg-primary text-primary-foreground ring-primary" : "hover:bg-muted"}`}>All years</button>
        </div>
        <div class="mb-6 flex h-28 items-end gap-1 overflow-x-auto rounded-3xl border bg-card px-3 pb-2 pt-3" aria-label="Days away per year">
          <For each={[...q.data.years].sort((a: any, b: any) => a.year - b.year)}>{(y: any) => (
            <button onClick={() => go({ year: year() === y.year ? undefined : String(y.year) })} title={`${y.year}: ${y.trips} trips · ${y.days} days away`}
              class="group flex h-full min-w-8 flex-1 flex-col items-center justify-end gap-1">
              <span class="text-[10px] tabular-nums text-muted-foreground opacity-0 group-hover:opacity-100">{y.days}d</span>
              <span class={`w-full rounded-t-md transition ${year() === y.year ? "vibrant" : "bg-primary/25 group-hover:bg-primary/50"}`}
                style={{ height: `${Math.max(4, (70 * y.days) / maxYearDays())}%` }} />
              <span class={`text-[10px] tabular-nums ${year() === y.year ? "font-bold text-primary" : "text-muted-foreground"}`}>{String(y.year).slice(2)}</span>
            </button>)}</For>
        </div>
        <div class="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
          <Show when={ySum()} fallback={<>
            <Stat big label="Trips" value={n(q.data.totals.trips)} />
            <Stat label="Days away" value={n(q.data.totals.days)} />
            <Stat label="Countries on trips" value={n(q.data.totals.countries)} />
            <Stat label="Years travelled" value={n(q.data.years.length)} />
          </>}>{(y) => <>
            <Stat big label={`Trips in ${y().year}`} value={n(y().trips)} />
            <Stat label="Days away" value={n(y().days)} hint={`${n(y().km)} km`} />
            <Stat label="Countries" value={n(y().countries.length)} hint={y().countries.slice(0, 4).join(", ")} />
            <Stat label="Top destinations" value={<span class="text-base">{y().top.join(" · ") || "—"}</span>}
              hint={y().longest ? `Longest: ${y().longest.name} (${y().longest.days} days)` : undefined} />
          </>}</Show>
        </div>
        <div class="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <Card><CardHeader title={`${list().length} trip${list().length === 1 ? "" : "s"}`}
              action={<label class="flex items-center gap-1.5 text-xs text-muted-foreground"><input type="checkbox" checked={showHidden()}
                onChange={(e) => setShowHidden(e.currentTarget.checked)} />Show hidden</label>} />
            <div class="flex flex-wrap items-center gap-2 border-b px-5 pb-3">
              <label class="flex min-w-40 flex-1 items-center gap-2 rounded-full bg-muted px-3 py-1.5 text-sm">
                <Search class="h-3.5 w-3.5 text-muted-foreground" /><input value={filter()} onInput={(e) => setFilter(e.currentTarget.value)}
                  placeholder="City, country or trip" aria-label="Filter trips" class="min-w-0 flex-1 bg-transparent outline-none" /></label>
              <select value={sort()} onChange={(e) => setSort(e.currentTarget.value as any)} aria-label="Sort trips"
                class="rounded-full bg-transparent px-3 py-1.5 text-xs ring-1 ring-border">
                <option value="recent">Most recent</option><option value="longest">Longest</option>
                <option value="farthest">Farthest</option><option value="countries">Most countries</option></select>
            </div>
            <CardContent class="max-h-[70vh] divide-y overflow-auto p-0">
              <For each={list()} fallback={<p class="p-6 text-sm text-muted-foreground">No trips yet. They appear once your history shows time away from home.</p>}>{(t: any) => (
                <button onClick={() => open(t.id)} data-testid={`trip-${t.start}`}
                  class={`block w-full px-5 py-3 text-left hover:bg-muted/50 ${search().id === t.id ? "bg-primary/5 shadow-[inset_3px_0_0_var(--emerald)]" : ""} ${t.hidden ? "opacity-60" : ""}`}>
                  <div class="flex items-center gap-2 font-medium">{t.name}
                    <Show when={t.hidden}><Badge>hidden</Badge></Show><Show when={t.shared}><Badge variant="ok">shared</Badge></Show><Show when={t.edited}><Badge variant="blue">edited</Badge></Show></div>
                  <div class="text-xs text-muted-foreground">{fmtRange(t.start, t.end)} · {t.days} day{t.days === 1 ? "" : "s"} · {t.checkins} checkins · {n(t.km)} km</div>
                  <Show when={t.home}><div class="mt-0.5 inline-flex items-center gap-1 text-[11px] text-muted-foreground"><Home class="h-3 w-3" />from {t.home}</div></Show>
                  <div class="mt-0.5 flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                    <span class="inline-flex shrink-0 gap-0.5">{(t.ccs ?? []).map((cc: string) => <Flag cc={cc} />)}</span><span class="truncate">{t.cities.slice(0, 6).join(" · ")}</span></div>
                  <div class="mt-1.5 h-1 rounded-full bg-muted"><div class="h-1 rounded-full vibrant" style={{ width: `${Math.max(3, (100 * t.days) / maxDays())}%` }} /></div>
                </button>
              )}</For>
            </CardContent></Card>
          <Card><CardHeader title="Where your trips went" subtitle="Every stop of the trips listed · bubble size = checkins · click a stop to open its trip" />
            <CardContent><MapView data={overview() as any} mode="checkins" height={560} fitOnData onPick={(id) => open(id)} /></CardContent></Card>
        </div>
        <Show when={search().id}>{(id) => (
          <section id="trip-detail" class="reveal-target mt-6 scroll-mt-4">
            <div class="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-full border bg-card px-2 py-1 text-sm">
              <Button size="sm" variant="ghost" disabled={!neighbours().prev} onClick={() => open(neighbours().prev?.id)}><ChevronLeft class="h-4 w-4" />{neighbours().prev?.name ?? "Previous"}</Button>
              <Button size="sm" variant="ghost" onClick={() => { go({ id: undefined }); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Back to all trips</Button>
              <Button size="sm" variant="ghost" disabled={!neighbours().next} onClick={() => open(neighbours().next?.id)}>{neighbours().next?.name ?? "Next"}<ChevronRight class="h-4 w-4" /></Button>
            </div>
            <TripDetail id={id()} onGone={() => go({ id: undefined })} />
          </section>)}
        </Show>
      </Show>
    </>
  );
}

function Settings(props: { data: any }) {
  const qc = useQueryClient();
  const [s, setS] = createSignal({ ...props.data.settings });
  const save = useMutation(() => ({ mutationFn: (body: any) => post("/api/v1/trips/settings", { settings: body }),
    onSuccess: (d: any) => { qc.setQueryData(["trips"], d); setS({ ...d.settings }); } }));
  const rows: [string, string, string][] = [["away_km", "Away from home beyond", "km"], ["merge_km", "Group cities within", "km"],
    ["gap_days", "A trip ends after", "days without checkins"]];
  return (
    <Card class="mb-6"><CardHeader title="Detection" subtitle="How trips are inferred. Changes recompute everything; your edits are kept." />
      <CardContent class="space-y-4 text-sm">
        <For each={rows}>{([k, label, unit]) => {
          const [lo, hi] = props.data.limits[k];
          return (
            <label class="flex flex-wrap items-center gap-3">
              <span class="w-48">{label}</span>
              <input type="range" min={lo} max={hi} step={k === "gap_days" ? 1 : 10} value={(s() as any)[k]} aria-label={label}
                onInput={(e) => setS({ ...s(), [k]: Number(e.currentTarget.value) })} class="w-64 accent-[var(--primary)]" />
              <span class="tabular-nums"><b>{(s() as any)[k]}</b> {unit}</span>
            </label>
          );
        }}</For>
        <div class="flex gap-2">
          <Button disabled={save.isPending} onClick={() => save.mutate(s())}>{save.isPending ? "Recomputing…" : "Apply"}</Button>
          <Button variant="outline" onClick={() => save.mutate(null)}>Reset to defaults</Button>
        </div>
      </CardContent></Card>
  );
}

function TripDetail(props: { id: string; onGone: () => void }) {
  const nav = useNavigate();
  const [pubErr, setPubErr] = createSignal("");
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["trip", props.id], queryFn: () => get(`/api/v1/trips/${encodeURIComponent(props.id)}`), retry: false }));
  const [tab, setTab] = createSignal<"journal" | "map">("journal");
  const [renaming, setRenaming] = createSignal(false);
  const [name, setName] = createSignal("");
  const [note, setNote] = createSignal<string | null>(null);
  const edit = useMutation(() => ({
    mutationFn: (a: { action: string; body?: any }) => post(`/api/v1/trips/${encodeURIComponent(props.id)}/${a.action}`, a.body ?? {}),
    onSuccess: (d: any, a) => {
      if (a.action === "share") { qc.invalidateQueries({ queryKey: ["trips"] }); qc.invalidateQueries({ queryKey: ["trip", props.id] }); return; }
      qc.setQueryData(["trips"], d);
      if (!d.trips.some((t: any) => t.id === props.id)) props.onGone();
      else qc.invalidateQueries({ queryKey: ["trip", props.id] });
      setRenaming(false); setNote(null);
    },
    onError: (e: any) => setNote(errText(e)),
  }));
  const photos = useMutation(() => ({
    mutationFn: () => startJob("Trip photos", { kind: "photos", scope: { trip: props.id }, name: `trip-${q.data.trip.start}-photos` }),
    onError: (e: any) => setNote(String(e?.message ?? e).slice(0, 120)),
  }));
  const share = () => q.data?.share ? `${location.origin}${q.data.share}` : null;
  return (
    <div>
    <Show when={!q.isError} fallback={<Card class="p-6 text-sm">This trip changed. Pick it again from the list.</Card>}>
    <Show when={q.data} fallback={<Skeleton class="h-96" />}>
      {(d) => (
        <Card data-testid="trip-detail">
          <CardContent class="space-y-4 pt-5">
            <div class="flex flex-wrap items-start gap-3">
              <Show when={renaming()} fallback={
                <div class="min-w-0 flex-1"><h2 class="font-display text-2xl font-semibold">{d().trip.name}</h2>
                  <p class="text-sm text-muted-foreground">{fmtRange(d().trip.start, d().trip.end)} · {d().trip.days} day{d().trip.days === 1 ? "" : "s"} · {d().trip.countries.join(", ")}
                    <Show when={d().trip.renamed}> · auto: {d().trip.auto_name}</Show></p>
                  <Show when={d().trip.sources && (d().trip.sources.visits || d().trip.sources.photos)}>
                    <p class="text-xs text-muted-foreground" data-testid="trip-sources">Found in {[d().trip.sources.checkins && `${d().trip.sources.checkins} checkins`,
                      d().trip.sources.visits && `${d().trip.sources.visits} visits from your location history`, d().trip.sources.photos && `${d().trip.sources.photos} photo days`].filter(Boolean).join(", ")}</p></Show></div>}>
                <form class="flex flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); edit.mutate({ action: "rename", body: { name: name() } }); }}>
                  <input value={name()} onInput={(e) => setName(e.currentTarget.value)} aria-label="Trip name" maxlength={120}
                    class="min-w-0 flex-1 rounded-lg border bg-background px-3 py-1.5" placeholder={d().trip.auto_name} />
                  <Button type="submit" size="sm">Save</Button><Button type="button" size="sm" variant="ghost" onClick={() => setRenaming(false)}><X class="h-4 w-4" /></Button>
                </form>
              </Show>
            </div>
            <div class="grid grid-cols-3 gap-2 sm:grid-cols-6">
              <For each={[["Days", d().trip.days], ["Nights", d().trip.nights], ["Checkins", d().trip.checkins], ["Cities", d().trip.cities.length],
                ["Countries", d().trip.countries.length], ["Km", n(d().trip.km)]] as [string, any][]}>{([l, v]) =>
                <div class="rounded-xl bg-muted/60 px-3 py-2"><div class="text-[10px] uppercase tracking-wider text-muted-foreground">{l}</div>
                  <div class="font-display text-lg font-semibold tabular-nums">{v}</div></div>}</For>
            </div>
            <Show when={d().trip.stops?.length > 1}>
              <ol class="flex flex-wrap items-center gap-1 text-xs text-muted-foreground" aria-label="Route">
                <Show when={d().trip.home}><li class="rounded-full bg-muted px-2 py-0.5"><Home class="inline h-3 w-3" /> {d().trip.home}</li><li>→</li></Show>
                <For each={d().trip.stops}>{(s: any, i) => <><li class="rounded-full bg-primary/10 px-2 py-0.5 text-primary"><a href={exploreUrl({ ll: [s.lat, s.lng] })} target="_blank" rel="noopener" class="inline-flex items-center gap-1 hover:underline"><Flag cc={s.cc} />{s.name}</a>
                  <span class="opacity-60"> {s.first === s.last ? s.first.slice(5) : `${s.first.slice(5)}–${s.last.slice(5)}`}</span></li>
                  <Show when={i() < d().trip.stops.length - 1}><li>→</li></Show></>}</For>
              </ol>
            </Show>
            <div class="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => { setName(d().trip.renamed ? d().trip.name : ""); setRenaming(true); }}><Pencil class="h-4 w-4" />Rename</Button>
              <Button size="sm" variant="outline" onClick={() => edit.mutate({ action: "hide", body: { hidden: !d().trip.hidden } })}>
                <Show when={d().trip.hidden} fallback={<><EyeOff class="h-4 w-4" />Hide</>}><Eye class="h-4 w-4" />Unhide</Show></Button>
              <Show when={d().trip.merged} fallback={<Button size="sm" variant="outline" onClick={() => edit.mutate({ action: "merge_next" })}><Merge class="h-4 w-4" />Merge with next</Button>}>
                <Button size="sm" variant="outline" onClick={() => edit.mutate({ action: "unmerge" })}><Merge class="h-4 w-4" />Unmerge</Button></Show>
              <Show when={d().trip.edited}><Button size="sm" variant="ghost" title="Undo your rename, hiding, merge and splits on this trip"
                onClick={() => edit.mutate({ action: "reset" })}>Back to what we found</Button></Show>
              <Button size="sm" variant="outline" onClick={() => edit.mutate({ action: "share", body: { shared: !d().share } })}>
                <Link2 class="h-4 w-4" />{d().share ? "Stop sharing" : "Share journal"}</Button>
              <Button size="sm" variant="outline" data-testid="trip-publish" onClick={async () => {
                try { const j = await post("/api/v1/publications", { trip_id: props.id }); void nav({ to: "/my-journeys/$id", params: { id: j.id } }); }
                catch (e) { setPubErr(errText(e)); } }}><BookOpen class="h-4 w-4" />Publish as a journey</Button>
              <Show when={pubErr()}><span role="alert" class="text-xs text-bad">{pubErr()}</span></Show>
              <ExportLinks href={(f) => f === "kml" ? `/trips/export.kml?id=${encodeURIComponent(props.id)}` : `/tripplaces/export.${f}?id=${encodeURIComponent(props.id)}`}
                name={`${d().trip.name} (${d().trip.start})`} view={viewOf(d().trip.stops ?? [])} />
              <GoogleMapsShare name={d().trip.name} kmlUrl={`/trips/export.kml?id=${encodeURIComponent(props.id)}`}
                groups={[{ name: d().trip.name, points: (d().trip.stops ?? []).filter((x: any) => x.lat != null).map((x: any) => ({ name: x.name, lat: x.lat, lng: x.lng })) }]} />
              <Button size="sm" variant="outline" disabled={photos.isPending || !d().journal.photos} onClick={() => photos.mutate()}>
                <Camera class="h-4 w-4" />{photos.isPending ? "Preparing in background…" : `Photos (${d().journal.photos})`}</Button>
            </div>
            <Show when={share()}>{(url) => (
              <div class="flex flex-wrap items-center gap-2 rounded-xl bg-primary/5 px-3 py-2 text-sm">Anyone with this link can read this journal (first names only, no home):
                <input readonly value={url()} aria-label="Share link" class="min-w-64 flex-1 rounded-lg border bg-background px-2 py-1 text-xs" onFocus={(e) => e.currentTarget.select()} />
                <Button size="sm" variant="ghost" onClick={() => { navigator.clipboard?.writeText(url()); setNote("Link copied"); }}>Copy</Button>
              </div>)}</Show>
            <Show when={note()}><p role="status" class="text-sm text-muted-foreground">{note()}</p></Show>
            <div class="flex gap-1 border-b">
              <For each={[["journal", "Journal"], ["map", "Map & checkins"]] as const}>{([k, label]) => (
                <button onClick={() => setTab(k)} aria-pressed={tab() === k ? "true" : "false"}
                  class={`-mb-px border-b-2 px-3 py-2 text-sm ${tab() === k ? "border-primary font-semibold text-primary" : "border-transparent text-muted-foreground"}`}>{label}</button>
              )}</For>
            </div>
            <Show when={tab() === "journal"} fallback={<>
              <TripMap checkins={d().checkins} />
              <ol class="divide-y text-sm">
                <For each={d().checkins}>{(c: any, i) => (
                  <li class="flex items-center gap-3 py-2">
                    <span class="w-6 text-right tabular-nums text-muted-foreground">{i() + 1}</span>
                    <div class="min-w-0 flex-1"><b>{c.venue ?? (c.src === "photo" ? "A photo" : "A stay")}</b> <span class="text-muted-foreground">· {c.city} · {c.at}</span>
                      <Show when={c.src && c.src !== "checkin"}> <Badge>{c.src === "visit" ? "visit" : "photo"}</Badge></Show></div>
                    <Show when={i() > 0}><Button size="sm" variant="ghost" title="Start a new trip at this checkin"
                      onClick={() => edit.mutate({ action: "split", body: { checkin_id: c.id } })}><Scissors class="h-4 w-4" />Split here</Button></Show>
                  </li>
                )}</For>
              </ol>
            </>}>
              <Journal journal={d().journal} photoUrl={photoUrl} />
            </Show>
          </CardContent>
        </Card>
      )}
    </Show>
    </Show>
    </div>
  );
}
