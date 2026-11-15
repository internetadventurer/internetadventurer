import { ExportLinks, OpenAreaInMaps, viewOf, type View } from "~/components/ExportLinks";
import { Flag } from "~/components/Flag";
import { revealSoon } from "~/components/Reveal";
import { homesOf } from "~/components/Homes";
import { keepPreviousData, useQuery } from "@tanstack/solid-query";
import { nearOf } from "~/lib/fsq";
import { ExploreLink } from "~/components/FsqLink";
import { venueUrl } from "~/lib/fsq";
import { CollectionsTeaser } from "~/components/CollectionsTeaser";
import { useNavigate, useSearch } from "@tanstack/solid-router";
import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { Check, ChevronRight, Download, Home, Map as MapIcon, MapPinned, Star } from "@lucide/solid";
import { get, qs } from "~/lib/api";
import { cn, compact, n, pct, REGION_COLORS } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { ButtonLink } from "~/components/ui/button";
import { Badge } from "~/components/ui/badge";
import { Progress } from "~/components/ui/progress";
import { Skeleton } from "~/components/ui/skeleton";
import { Tabs } from "~/components/ui/tabs";
import { Stat, PageHeader } from "~/components/Stat";
import { MapView } from "~/components/MapView";
import { ChoroplethMap, ChoroLegend, type ChoroMode } from "~/components/ChoroplethMap";
import { TopCards, rankedGeo } from "~/components/TopCards";
import { DataTable, type Col } from "~/components/DataTable";

type S = Record<string, string>;

const Been = (p: { been?: boolean }) => p.been
  ? <span class="inline-flex items-center gap-1 rounded-full bg-ok-soft px-2 py-0.5 text-[11px] font-semibold text-ok-fg"><Check class="h-3 w-3" />been</span>
  : <span class="inline-flex rounded-full bg-ice px-2 py-0.5 text-[11px] font-semibold text-primary">not yet</span>;

const Seen = (p: { seen: number; total: number; pct?: number | null }) => (
  <Show when={p.total} fallback={<span class="text-xs text-muted-foreground">—</span>}>
    <div class="flex min-w-36 items-center gap-2"><Progress value={p.pct ?? 0} />
      <span class="w-14 text-right text-xs tabular-nums">{p.seen}/{p.total}</span></div>
  </Show>
);

/** Coverage atlas: World → Country → Macro-region → Region (state / autonomous region) → Province / county. */
export default function Atlas() {
  const search = useSearch({ from: "/atlas" }) as () => S;
  const navigate = useNavigate();
  // a drill changes the whole view: bring its header into sight and highlight it
  // what the map on screen shows (for "Open this area in Google Maps"); a new scope starts from its own extent
  const [mapView, setMapView] = createSignal<View | undefined>();
  createEffect(() => [search().cc, search().macro, search().region], () => setMapView(undefined));
  const go = (p: S, replace = false) => {
    void navigate({ to: "/atlas", search: (prev: any) => Object.fromEntries(Object.entries(replace ? p : { ...prev, ...p }).filter(([, v]) => v)) as any });
    revealSoon("main header.poster", 250);
  };
  const cc = () => search().cc ?? "";
  const [mode, setMode] = createSignal<ChoroMode>("been");
  const [tab, setTab] = createSignal("left");

  const world = useQuery(() => ({ queryKey: ["atlas"], queryFn: () => get("/api/v1/atlas"), staleTime: 60_000, enabled: !cc() }));
  const country = useQuery(() => ({ queryKey: ["atlas", cc(), search().macro, search().region],
    queryFn: () => get(`/api/v1/atlas/${cc()}`, { macro: search().macro, region: search().region }), enabled: !!cc(), placeholderData: keepPreviousData }));
  const level = () => (search().region ? "province" : "region");
  const shapes = useQuery(() => ({ queryKey: ["atlas-shapes", cc(), level(), search().macro, search().region],
    queryFn: () => get(`/api/v1/atlas/${cc()}/shapes`, { level: level(), macro: search().macro, region: search().region }),
    enabled: !!cc() && country.data?.status === "ok" && (level() === "region" || !!country.data?.levels?.province), placeholderData: keepPreviousData }));
  const best = useQuery(() => ({ queryKey: ["best-places", { cc: cc(), macro: search().macro, state: search().region }],
    queryFn: () => get("/api/v1/best/places", { cc: cc(), macro: search().macro, state: search().region }), enabled: !!cc(), placeholderData: keepPreviousData }));
  const top = createMemo(() => (best.data?.rows ?? []).map((r: any, i: number) => ({ ...r, Rank: i + 1 })));
  const worldBest = useQuery(() => ({ queryKey: ["best-places", {}], queryFn: () => get("/api/v1/best/places", {}), enabled: !cc(), staleTime: 60_000 }));
  const worldTop = createMemo(() => (worldBest.data?.rows ?? []).map((r: any, i: number) => ({ ...r, Rank: i + 1 })));
  const d = () => country.data;
  // countries you've lived in (from the trip detector's homes): badged in the tables and on the country page
  const trips = useQuery(() => ({ queryKey: ["trips"], queryFn: () => get("/api/v1/trips"), staleTime: 300_000 }));
  const livedIn = createMemo(() => { const m = new Map<string, string[]>();
    for (const h of homesOf(trips.data?.homes ?? [])) if (h.cc) m.set(h.cc, [...new Set([...(m.get(h.cc) ?? []), h.name])]);
    return m; });

  const unit = () => (level() === "province" ? "provinces / counties" : "regions");
  const areas = () => d()?.areas ?? [];
  const left = createMemo(() => areas().filter((a: any) => !a.been).sort((a: any, b: any) => (b.best_total || 0) - (a.best_total || 0)));
  const been = createMemo(() => areas().filter((a: any) => a.been));
  const exportHref = (f: string, only = "") => `/atlas/export.${f}?${qs({ cc: cc(), level: level(), macro: search().macro, region: search().region, only })}`;

  const areaCols: Col[] = [
    { accessorKey: "name", header: () => (level() === "province" ? "Province / county" : "Region"), cell: (c) => (
      <div class="flex items-center gap-2"><span class="font-medium">{c.getValue()}</span>
        <Show when={!search().macro && c.row.original.macro && level() === "region"}><span class="text-[11px] text-muted-foreground">{c.row.original.macro}</span></Show></div>) },
    { accessorKey: "been", header: "Status", cell: (c) => <Been been={c.getValue()} /> },
    { accessorKey: "checkins", header: "Checkins", cell: (c) => n(c.getValue() ?? 0), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "best_pct", header: "Best places seen", cell: (c) => <Seen seen={c.row.original.best_seen ?? 0} total={c.row.original.best_total ?? 0} pct={c.getValue()} /> },
    { accessorKey: "saved_left", header: "Saved to go", cell: (c) => n(c.getValue() ?? 0), meta: { class: "text-right tabular-nums" } },
    { id: "top", header: "#1 place", cell: (c) => c.row.original.top
      ? <a href={venueUrl(c.row.original.top.id)} target="_blank" rel="noopener" onClick={(e) => e.stopPropagation()} class="group block max-w-56">
          <span class="truncate text-sm group-hover:text-primary">{c.row.original.top.name}</span>
          <span class="flex items-center gap-1 text-[11px] text-muted-foreground"><Star class="h-3 w-3 fill-primary text-primary" />{c.row.original.top.rating ?? c.row.original.top.score}
            {c.row.original.top.visited ? <span class="text-ok-fg">· been</span> : ""}</span></a> : <span class="text-xs text-muted-foreground">—</span> },
    { id: "next", header: "Best still to see", cell: (c) => c.row.original.top_unvisited
      ? <a href={venueUrl(c.row.original.top_unvisited.id)} target="_blank" rel="noopener" onClick={(e) => e.stopPropagation()} class="group block max-w-56">
          <span class="truncate text-sm text-primary group-hover:underline">{c.row.original.top_unvisited.name}</span>
          <span class="flex items-center gap-1 text-[11px] text-muted-foreground"><Star class="h-3 w-3 fill-primary text-primary" />{c.row.original.top_unvisited.rating ?? c.row.original.top_unvisited.score}{c.row.original.top_unvisited.ratings ? ` · ${compact(c.row.original.top_unvisited.ratings)}` : ""}</span></a>
      : <span class="text-xs text-muted-foreground">—</span> },
  ];
  const drill = (r: any) => (level() === "region" && !d()?.rollup && d()?.levels?.province ? go({ cc: cc(), macro: search().macro, region: r.key }, true)
    : navigate({ to: "/best", search: { cc: cc(), state: r.region || r.name, ...(level() === "province" ? { province: r.name } : {}) } as any }));

  const countryCols: Col[] = [
    { accessorKey: "country", header: "Country", cell: (c) => <div class="flex items-center gap-2"><span class="h-2.5 w-2.5 rounded-full" style={{ background: REGION_COLORS[c.row.original.region_of_world] }} /><Flag cc={c.row.original.cc} /><span class="font-medium">{c.getValue()}</span>
      <Show when={livedIn().get(c.row.original.cc)}>{(cities) => <span title={`You lived in ${cities().join(", ")}`}
        class="inline-flex items-center gap-1 rounded-full bg-[color-mix(in_oklab,#FF8A5B_18%,transparent)] px-2 py-0.5 text-[10px] font-semibold text-[#B8461C] dark:text-[#FFB08F]"><Home class="h-3 w-3" />lived here</span>}</Show></div> },
    { accessorKey: "checkins", header: "Checkins", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "places_visited", header: "Places", cell: (c) => n(c.getValue() ?? 0), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "best_pct", header: "Best seen", cell: (c) => <Seen seen={c.row.original.best_seen ?? 0} total={c.row.original.best_total ?? 0} pct={c.getValue()} /> },
  ];

  const Crumbs = () => (
    <nav class="mb-2 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
      <button class="hover:text-primary" onClick={() => go({}, true)}>World</button>
      <Show when={cc()}><ChevronRight class="h-3 w-3" /><button class="hover:text-primary" onClick={() => go({ cc: cc() }, true)}>{d()?.country ?? cc()}</button></Show>
      <Show when={search().macro}><ChevronRight class="h-3 w-3" /><button class="hover:text-primary" onClick={() => go({ cc: cc(), macro: search().macro }, true)}>{search().macro}</button></Show>
      <Show when={search().region}><ChevronRight class="h-3 w-3" /><span class="text-foreground">{search().region}</span></Show>
    </nav>
  );

  // ------------------------------------------------------------------ world
  const worldView = () => {
    const rows = () => world.data?.countries ?? [];
    const geo = () => ({ type: "FeatureCollection", features: rows().filter((r: any) => r.lat != null).map((r: any) => ({
      type: "Feature", geometry: { type: "Point", coordinates: [r.lng, r.lat] },
      properties: { id: r.cc, name: r.country, category: `${n(r.places_visited ?? 0)} places`, city: `${r.best_seen ?? 0}/${r.best_total ?? 0} best seen`, n: r.checkins || 0, private: 0 } })) });
    return (
      <Show when={world.data} fallback={<Skeleton class="h-96" />}>
        <PageHeader title={<>Atlas of <span class="vibrant-text">everywhere</span></>}
          subtitle="Every country, region and county you've set foot in, on real borders, and where the best places are still waiting for you. Tap a country to dive in."
          actions={<><ExportLinks href={exportHref} name="Atlas - every country" view={viewOf(rows())} />
            <ButtonLink size="sm" href={exportHref("csv", "unvisited")}><Download class="h-3.5 w-3.5" />Countries left</ButtonLink></>} />
        <div class="mb-6 grid grid-cols-2 gap-4 md:grid-cols-3">
          <Stat big label="Countries" value={n(rows().filter((r: any) => r.checkins).length)} hint={`${n(rows().length)} with saved places`} />
          <Stat big label="Places visited" value={n(rows().reduce((a: number, r: any) => a + (r.places_visited || 0), 0))} hint="open a country for its regions" />
          <Stat big label="Best places seen" value={`${pct(rows().reduce((a: number, r: any) => a + (r.best_seen || 0), 0), rows().reduce((a: number, r: any) => a + (r.best_total || 0), 0))}%`} />
        </div>
        <TopCards rows={worldTop()} title="Best places in the world" />
        <CollectionsTeaser class="mb-6" />
        <Card class="mb-6" data-testid="atlas-world-map"><CardHeader title={<span class="flex items-center gap-2"><MapIcon class="h-4 w-4 text-primary" />Countries</span>} subtitle="Bubble size = checkins · click a row to open its regions"
          action={<OpenAreaInMaps view={mapView()} fallback={viewOf(rows())} />} />
          <CardContent><MapView data={geo() as any} mode="checkins" height={380} onPick={(id) => go({ cc: id }, true)} onView={setMapView} /></CardContent></Card>
        <Card><CardContent class="pt-5">
          <DataTable data={rows()} columns={countryCols} maxHeight={720} onRowClick={(r: any) => go({ cc: r.cc }, true)} />
        </CardContent></Card>
      </Show>
    );
  };

  // ------------------------------------------------------------------ country / macro / region
  const countryView = () => (
    <Show when={d()} fallback={<Skeleton class="h-96" />}>
      <Show when={d().status === "ok" || d().rollup} fallback={
        <Card class="p-10 text-center"><p class="text-lg font-semibold">{d().country}</p>
          <p class="mt-1 text-sm text-muted-foreground">{d().status === "none" ? "No administrative boundaries are published for this country." : "Boundaries are downloading with the sync — check back in a minute."}</p></Card>}>
        <PageHeader crumbs={<Crumbs />}
          title={<>{search().region ? <>{search().region}<span class="text-muted-foreground">, </span></> : search().macro ? <>{search().macro}<span class="text-muted-foreground">, </span></> : ""}<span class="vibrant-text"><Flag cc={cc()} class="mr-2 align-[0.05em]" />{d().country}</span></>}
          subtitle={<><Show when={livedIn().get(cc())}>{(cities) => <span class="mr-2 inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold text-white">
            <Home class="h-3.5 w-3.5" />You lived here: {cities().join(", ")}</span>}</Show>{n(been().length)} of {n(areas().length)} {unit()} been to · <span class="text-primary">{n(left().length)} left</span> · {d().rollup
            ? (d().status === "pending" ? "boundaries downloading — regions from place addresses for now" : "no published boundaries — regions from place addresses")
            : <>boundaries: {d().source ?? "geoBoundaries"}</>}</>}
          actions={<>
            <ExploreLink near={nearOf(search().region, search().macro, d().country)} />
            <ExportLinks href={exportHref} name={["Atlas", d().country, search().macro, search().region].filter(Boolean).join(" - ")}
              view={viewOf(areas().filter((a: any) => a.lat != null), search().region || search().macro || d().country)} />
            <ButtonLink size="sm" href={exportHref("csv", "unvisited")}><Download class="h-3.5 w-3.5" />Left to visit</ButtonLink></>} />

        <div class="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
          <Stat big label={level() === "province" ? "Provinces / counties" : "Regions"} value={<>{n(been().length)}<span class="text-lg text-muted-foreground">/{n(areas().length)}</span></>}
            hint={<Progress class="mt-2" value={pct(been().length, areas().length)} />} />
          <Stat big label="Checkins" value={n(d().scope?.checkins ?? 0)} hint={`${n(d().scope?.places_visited ?? 0)} places`} />
          <Stat big label="Best places seen" value={`${d().scope?.best_pct ?? 0}%`} hint={`${n(d().scope?.best_seen ?? 0)} of ${n(d().scope?.best_total ?? 0)} best places`} />
          <Stat big label="Saved, still to go" value={n(d().scope?.saved_left ?? 0)} hint={`of ${n(d().scope?.saved_total ?? 0)} saved`} />
        </div>

        <Show when={!search().region && d().macros?.length}>
          <div class="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
            <For each={d().macros}>{(m: any) => (
              <button onClick={() => go({ cc: cc(), macro: search().macro === m.key ? "" : m.key }, true)}
                class={cn("group rounded-xl border bg-card p-3.5 text-left transition glow hover:border-primary/60", search().macro === m.key && "border-primary ring-2 ring-primary/20")}>
                <div class="flex items-center gap-2 text-sm font-semibold">{m.name}{m.been ? <Check class="h-3.5 w-3.5 text-ok" /> : ""}<ChevronRight class="ml-auto h-4 w-4 text-muted-foreground group-hover:text-primary" /></div>
                <div class="mt-1 text-[11px] text-muted-foreground tabular-nums">{n(m.checkins ?? 0)} checkins · {m.best_seen ?? 0}/{m.best_total ?? 0} best seen</div>
                <Progress class="mt-2" value={m.best_pct ?? 0} />
              </button>
            )}</For>
          </div>
        </Show>

        <Show when={!d().rollup}><Card class="mb-6">
          <CardHeader title={<span class="flex items-center gap-2"><MapPinned class="h-4 w-4 text-primary" />{level() === "province" ? "Provinces / counties" : "Regions"}</span>}
            subtitle={<ChoroLegend mode={mode()} />}
            action={<div class="flex flex-wrap items-center justify-end gap-2"><OpenAreaInMaps view={mapView()} fallback={viewOf(areas().filter((a: any) => a.lat != null))} /><div class="inline-flex rounded-full bg-muted p-1 text-xs">
              <For each={[["been", "Been there"], ["best", "Best seen %"]] as const}>{([k, l]) =>
                <button class={cn("rounded-full px-3 py-1", mode() === k ? "bg-card font-medium shadow-sm" : "text-muted-foreground")} onClick={() => setMode(k)}>{l}</button>}</For></div></div>} />
          <CardContent>
            <Show when={level() === "region" || d().levels?.province} fallback={<p class="text-sm text-muted-foreground">No provinces/counties are published for {d().country}.</p>}>
              <Show when={shapes.data} fallback={<Skeleton class="h-[480px]" />}>
                <ChoroplethMap shapes={shapes.data} mode={mode()} points={rankedGeo(top()) as any} onView={setMapView} onSelect={(key) => drill(areas().find((a: any) => a.key === key) ?? { key, name: key })} />
              </Show>
            </Show>
          </CardContent>
        </Card></Show>

        <TopCards rows={top()} title={`Top 10 in ${search().region || search().macro || d().country}`} />

        <Card><CardContent class="pt-5">
          <Tabs value={tab()} onChange={setTab} items={[
            { value: "left", label: <>Left to visit <span class="opacity-60">{left().length}</span></>, content: () => <DataTable data={left()} columns={areaCols} maxHeight={640} onRowClick={drill} /> },
            { value: "been", label: <>Been <span class="opacity-60">{been().length}</span></>, content: () => <DataTable data={been()} columns={areaCols} maxHeight={640} onRowClick={drill} /> },
            { value: "all", label: <>All <span class="opacity-60">{areas().length}</span></>, content: () => <DataTable data={areas()} columns={areaCols} maxHeight={640} onRowClick={drill} /> },
          ]} />
        </CardContent></Card>
      </Show>
    </Show>
  );

  return <Show when={cc()} fallback={worldView()}>{countryView()}</Show>;
}
