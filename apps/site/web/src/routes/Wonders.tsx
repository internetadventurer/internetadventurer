import { GmapsLink } from "~/components/GmapsLink";
import { ExportLinks, OpenAreaInMaps, viewOf, type View } from "~/components/ExportLinks";
import { Flag } from "~/components/Flag";
import { keepPreviousData, useQuery } from "@tanstack/solid-query";
import { ExploreLink } from "~/components/FsqLink";
import { exploreUrl, nearOf, venueUrl } from "~/lib/fsq";
import { useNavigate, useSearch } from "@tanstack/solid-router";
import { createEffect, createSignal, For, Show } from "solid-js";
import { BedDouble, Building2, Check, ChevronRight, Compass, Footprints, Landmark, Mountain, Music, Palette, Telescope, Trees, Utensils, Waves, Wine } from "@lucide/solid";
import { Link } from "@tanstack/solid-router";
import { get } from "~/lib/api";
import { cn, date, n } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Badge } from "~/components/ui/badge";
import { Reveal } from "~/components/Reveal";
import { Progress } from "~/components/ui/progress";
import { Skeleton } from "~/components/ui/skeleton";
import { PageHeader } from "~/components/Stat";
import { MapView } from "~/components/MapView";
import { DataTable, type Col } from "~/components/DataTable";

/** What to search for on Foursquare Explore for each collection. */
const EXPLORE_Q: Record<string, string> = { us_national_parks: "National Park", us_state_parks: "State Park", world_national_parks: "National Park",
  nature_regions: "Scenic Lookout", unesco: "Historic Site", wonders: "Landmark", top50: "Landmark", monuments: "Monument",
  art_museums: "Art Museum", gardens: "Garden", wd_museums: "Art Museum", wd_gardens: "Botanical Garden", wd_monuments: "Landmark",
  scenic_views: "Scenic Lookout", oddities: "Historic Site", off_path: "Scenic Lookout", skylines: "Skyscraper", castles_palaces: "Castle",
  visited_museums: "Museum", stadiums: "Stadium", capitals: "", megacities: "", waterfalls_volcanoes: "Waterfall", beaches_islands: "Beach",
  film_locations: "Landmark", oldest_venues: "Restaurant", taste_stay: "Hotel", taste_eat: "Restaurant", taste_drink: "Cocktail Bar",
  taste_night: "Nightclub", taste_play: "Theme Park", taste_stroll: "Plaza", taste_culture: "Theater" };
const countryName = (cc: string) => { try { return new Intl.DisplayNames(["en"], { type: "region" }).of(cc) ?? cc; } catch { return cc; } };

type S = { key?: string; cc?: string; state?: string; top?: string };
const GROUP_ICON: Record<string, any> = { Parks: Trees, Heritage: Landmark, Wonders: Mountain, Culture: Palette, "Scenic & curious": Telescope,
  "Built world": Building2, "Natural world": Waves, "Stay & play": BedDouble, Eat: Utensils, Drinks: Wine, Nightlife: Music, Strolls: Footprints };
const ORDER: Record<string, string[]> = { wonders: ["Wonders", "Scenic & curious", "Natural world", "Heritage", "Built world", "Culture", "Strolls", "Parks"],
  tastes: ["Stay & play", "Eat", "Drinks", "Nightlife"] };
const HEAD = {
  wonders: { title: <>The world's <span class="vibrant-text">wonders</span></>, path: "/wonders",
    subtitle: "Seven Wonders and the 50 greatest sights, scenic views and curiosities off the beaten path, waterfalls and volcanoes, castles and skylines, UNESCO sites and parks. Plus theatres, opera houses and concert halls, and the great promenades, plazas and piers to stroll. See how many you've ticked off: a checkin inside or near one counts." },
  tastes: { title: <>The world's <span class="vibrant-text">tastes</span></>, path: "/tastes",
    subtitle: "Where the world stays, eats, drinks and goes out: legendary hotels and resorts, theme parks, celebrated restaurants, cafés and food markets, cocktail, wine and beer bars, nightclubs, lounges, pubs, comedy clubs, circuses and party streets. See how many you've been to, and the best of each in your own cities." },
} as const;

/** Wonders: the world's wonders, monuments, museums, gardens, UNESCO sites and parks — been and still to see. */
export default function Wonders() { return <CollectionsPage section="wonders" />; }
/** @public Tastes: loaded by name from the router. */
export function Tastes() { return <CollectionsPage section="tastes" />; }

function CollectionsPage(props: { section: "wonders" | "tastes" }) {
  const search = useSearch({ strict: false }) as () => S;
  const navigate = useNavigate();
  const head = () => HEAD[props.section];
  const go = (s: S) => navigate({ to: head().path, search: Object.fromEntries(Object.entries(s).filter(([, v]) => v)) as any });
  const mine = () => (list.data?.collections ?? []).filter((c: any) => (c.section ?? "wonders") === props.section);
  const groups = () => [...new Set([...ORDER[props.section], ...mine().map((c: any) => c.group)])].filter((g) => mine().some((c: any) => c.group === g));
  const list = useQuery(() => ({ queryKey: ["collections"], queryFn: () => get("/api/v1/collections") }));
  const cur = () => mine().find((c: any) => c.key === search().key);
  return (
    <Show when={list.data} fallback={<Skeleton class="h-96" />}>
      <PageHeader title={head().title} subtitle={head().subtitle}
        actions={<Link to="/journeys" class="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium vibrant text-primary-foreground"><Compass class="h-4 w-4" />Plan your next journey</Link>} />
      <Show when={props.section === "wonders"}>
        <p class="mb-4 flex flex-wrap gap-3 text-sm" data-testid="world-lists">More lists, each with its own page:
          <Link to="/places/heritage" class="text-primary hover:underline">UNESCO in full</Link><Link to="/places/parks" class="text-primary hover:underline">Park systems of the world</Link>
          <Link to="/places/trails" class="text-primary hover:underline">Trails and scenic routes</Link></p>
      </Show>
      <div class={props.section === "tastes" ? "grid gap-x-5 gap-y-2 md:grid-cols-2 xl:grid-cols-3" : ""} data-testid="collection-groups">
      <For each={groups()}>{(g) => {
        const Icon = GROUP_ICON[g] ?? Mountain;
        return (
          <div class="mb-4" data-testid={`group-${g}`}>
            <div class="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground"><Icon class="h-3.5 w-3.5" />{g}</div>
            <div class={props.section === "tastes" ? "grid gap-2" : "grid gap-3 sm:grid-cols-2 lg:grid-cols-4"}>
              <For each={mine().filter((c: any) => c.group === g)}>{(c: any) => (
                <button onClick={() => go({ key: c.key })} class={cn("rounded-xl border bg-card text-left transition glow hover:border-primary/60", props.section === "tastes" ? "p-3" : "p-4",
                  search().key === c.key && "border-primary ring-2 ring-primary/20")}>
                  <div class="flex items-center gap-2 text-sm font-semibold">{c.title}<ChevronRight class="ml-auto h-4 w-4 text-muted-foreground" /></div>
                  <div class="mt-2 flex items-baseline gap-1.5"><span class="text-2xl font-bold tabular-nums">{n(c.visited)}</span>
                    <span class="text-xs text-muted-foreground">of {n(c.total)}{c.extra ? ` · +${c.extra} more` : ""}{c.top20 ? ` · top 20: ${c.top20.visited}/${c.top20.total}` : ""}</span></div>
                  <Show when={c.examples?.length}><p class="mt-1.5 line-clamp-2 text-xs text-muted-foreground" data-testid="examples">{c.examples.join(" · ")}…</p></Show>
                  <Progress class="mt-2" value={c.pct} />
                  <div class="mt-1 text-[11px] text-muted-foreground">{c.status === "ok" ? `${c.pct}% · ${c.source}`
                    : c.status === "partial" ? `Loading ${c.sources.ok}/${c.sources.of} · ${c.source}` : c.status === "error" ? "Reference data unavailable, retrying" : "Loading reference data…"}</div>
                </button>)}</For>
            </div>
          </div>);
      }}</For>
      </div>
      <Reveal on={[search().key, search().cc, search().state, search().top]} testid="collection-detail">
        <Show when={cur()}>{(c) => <>
          <Show when={c().key.startsWith("taste_")}><LocalTastes taste={c().key.replace(/^taste_/, "")} /></Show>
          <Detail c={c()} scope={search()} go={go} /></>}</Show>
      </Reveal>
    </Show>
  );
}

function Detail(props: { c: any; scope: S; go: (s: S) => void }) {
  const q = useQuery(() => ({ queryKey: ["collection", props.scope.key, props.scope.cc, props.scope.state, props.scope.top],
    queryFn: () => get(`/api/v1/collections/${props.scope.key}`, { cc: props.scope.cc, state: props.scope.state, top: props.scope.top }), placeholderData: keepPreviousData }));
  const [show, setShow] = createSignal<"all" | "been" | "togo">("all");
  // what the map shows now, for "Open this area in Google Maps" (a new collection or country starts from its extent)
  const [mapView, setMapView] = createSignal<View | undefined>();
  createEffect(() => [props.scope.key, props.scope.cc, props.scope.state], () => setMapView(undefined));
  const d = () => q.data;
  const rows = () => (d()?.places ?? []).filter((p: any) => show() === "all" || (show() === "been") === p.visited);
  const geo = () => ({ type: "FeatureCollection", features: (d()?.places ?? []).map((p: any) => ({ type: "Feature",
    geometry: { type: "Point", coordinates: [p.lng, p.lat] },
    properties: { id: p.id, name: p.name, category: p.group ?? props.c.title, city: p.state ?? p.country ?? "", visited: p.visited, rating: "", ratings: 0 } })) });
  const drill = (g: any) => props.go(d().level === "state" ? { key: props.scope.key, cc: props.scope.cc, state: g.key } : { key: props.scope.key, cc: g.key });
  const cols: Col[] = [
    { accessorKey: "name", header: "Place", cell: (c) => <div><span class="font-medium">{c.row.original.rank ? <span class="mr-1.5 text-xs tabular-nums text-muted-foreground">#{c.row.original.rank}</span> : null}
      <a href={exploreUrl({ ll: [c.row.original.lat, c.row.original.lng], q: c.getValue() })} target="_blank" rel="noopener" class="hover:text-primary" onClick={(e) => e.stopPropagation()}>{c.getValue()}</a></span>
      <div class="text-xs text-muted-foreground">{[c.row.original.group, c.row.original.state, c.row.original.country].filter(Boolean).join(" · ")}</div></div> },
    ...(d().rank_label ? [{ accessorKey: "value", header: d().rank_label[0].toUpperCase() + d().rank_label.slice(1), meta: { class: "text-right tabular-nums" },
      cell: (c: any) => c.getValue() == null ? "" : d().rank_label === "founded" ? String(c.getValue()) : `${n(Math.round(c.getValue()))}${d().unit ? ` ${d().unit}` : ""}` }] as Col[] : []),
    { accessorKey: "visited", header: "Status", cell: (c) => c.getValue() ? <Badge variant="ok"><Check class="mr-1 inline h-3 w-3" />been</Badge> : <Badge variant="outline">to see</Badge> },
    { accessorKey: "checkins", header: "Checkins", cell: (c) => c.getValue() ? n(c.getValue()) : "", meta: { class: "text-right tabular-nums" } },
    { accessorKey: "last", header: "Last visit", cell: (c) => <span class="text-xs text-muted-foreground">{c.getValue() ? date(c.getValue(), 10) : ""}</span> },
    { accessorKey: "venue", header: "Where you checked in", cell: (c) => c.row.original.venue_id
      ? <a href={venueUrl(c.row.original.venue_id)} target="_blank" rel="noopener" class="text-xs hover:text-primary">{c.getValue()}</a> : <span class="text-xs">{c.getValue() ?? ""}</span> },
    { accessorKey: "explorers", header: "Explorers", cell: (c) => c.getValue() ? n(c.getValue()) : "", meta: { class: "text-right tabular-nums" } },
  ];
  return (
    <Show when={d()} fallback={<Skeleton class="h-96" />}>
      <Card class="mt-6"><CardHeader
          title={<nav class="flex flex-wrap items-center gap-1">
            <button class="hover:text-primary" onClick={() => props.go({ key: props.scope.key })}>{props.c.title}</button>
            <Show when={props.scope.cc}><ChevronRight class="h-4 w-4 text-muted-foreground" /><button class="hover:text-primary" onClick={() => props.go({ key: props.scope.key, cc: props.scope.cc })}><Flag cc={props.scope.cc} class="mr-1" />{countryName(props.scope.cc!)}</button></Show>
            <Show when={props.scope.state}><ChevronRight class="h-4 w-4 text-muted-foreground" /><span>{props.scope.state}</span></Show></nav>}
          subtitle={<span class="flex flex-wrap items-center gap-2">{`${n(d().visited)} of ${n(d().total)} been · ${d().source}`}
            <ExploreLink compact near={props.scope.state ? nearOf(props.scope.state, "United States") : props.scope.cc ? countryName(props.scope.cc) : null}
              q={EXPLORE_Q[props.scope.key ?? ""]} label="Explore on Foursquare" /></span>}
          action={<div class="flex flex-wrap items-center gap-2">
            <ExportLinks href={(f) => `/collections/export.${f}?${new URLSearchParams(Object.entries({ key: props.scope.key, cc: props.scope.cc, state: props.scope.state, top: props.scope.top }).filter(([, v]) => v != null && v !== "").map(([k, v]) => [k, String(v)])).toString()}`}
              name={[props.c.title, props.scope.state, props.scope.cc ? countryName(props.scope.cc) : ""].filter(Boolean).join(" - ")} view={viewOf(d().places)} />
            <Show when={props.c.top20}>
            <div class="flex rounded-full bg-muted p-1 text-xs">
              <For each={[["20", "Top 20"], ["", `Top ${props.c.total}`]] as const}>{([k, l]) =>
                <button class={`rounded-full px-3 py-1 ${(props.scope.top ?? "") === k ? "bg-card font-medium shadow-sm" : "text-muted-foreground"}`}
                  onClick={() => props.go({ ...props.scope, top: k || undefined })}>{l}</button>}</For></div></Show>
            <div class="flex rounded-full bg-muted p-1 text-xs">
            <For each={[["all", "All"], ["been", "Been"], ["togo", "Still to see"]] as const}>{([k, l]) =>
              <button class={`rounded-full px-3 py-1 ${show() === k ? "bg-card font-medium shadow-sm" : "text-muted-foreground"}`} onClick={() => setShow(k)}>{l}</button>}</For></div></div>} />
        <CardContent>
          <Show when={d().breakdown.length > 0}>
            <div class="mb-4">
              <div class="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">By {d().level === "state" ? "state" : "country"} · click to drill in</div>
              <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
                <For each={d().breakdown}>{(g: any) => (
                  <button onClick={() => drill(g)} class="rounded-lg border p-2 text-left text-xs transition hover:border-primary/50 hover:bg-muted/50">
                    <div class="flex justify-between gap-2"><span class="inline-flex min-w-0 items-center gap-1.5 truncate font-medium"><Show when={d().level !== "state"}><Flag cc={g.key} /></Show>{g.name}</span><span class="tabular-nums text-muted-foreground">{g.visited}/{g.total}</span></div>
                    <Progress class="mt-1.5" value={(100 * g.visited) / Math.max(1, g.total)} tone="ok" />
                  </button>)}</For>
              </div>
            </div>
          </Show>
          <div class="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div class="space-y-2"><MapView data={geo() as any} mode="places" height={460} fitOnData onView={setMapView} />
              <OpenAreaInMaps view={mapView()} fallback={viewOf(d().places)} /></div>
            <DataTable data={rows()} columns={cols} maxHeight={460} />
          </div>
          <Show when={d().extra.length}>
            <div class="mt-4">
              <div class="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Also been to (from your Foursquare checkins) · {d().extra.length}</div>
              <div class="flex flex-wrap gap-1.5"><For each={d().extra.slice(0, 120)}>{(e: any) =>
                <span class="rounded-full bg-muted px-2.5 py-1 text-xs">{e.name}{e.state ? ` · ${e.state}` : e.country ? ` · ${e.country}` : ""}</span>}</For></div>
            </div>
          </Show>
        </CardContent></Card>
    </Show>
  );
}

/** The best of a taste around the cities you've explored (Foursquare ratings, your saves and checkins). */
function LocalTastes(props: { taste: string }) {
  const q = useQuery(() => ({ queryKey: ["tastes-local", props.taste], queryFn: () => get("/api/v1/tastes/local", { taste: props.taste }) }));
  return (
    <Card class="mt-6" data-testid="tastes-local"><CardHeader title={<>Best in your cities: {q.data?.label ?? ""}</>}
      subtitle="Top-rated around the cities you've explored, from Foursquare and your own saves and checkins. Green means you've been."
      action={<Show when={q.data?.cities?.length}><ExportLinks href={(f) => `/tastes/export.${f}?taste=${encodeURIComponent(props.taste)}`}
        name={`Best in your cities - ${q.data?.label ?? ""}`} view={viewOf((q.data?.cities ?? []).flatMap((c: any) => c.places))} /></Show>} />
      <CardContent>
        <Show when={q.data} fallback={<Skeleton class="h-40" />}>{(d) => (
          <Show when={d().cities.length} fallback={<p class="text-sm text-muted-foreground">Nothing rated here yet. It fills in as discovery runs around your cities.</p>}>
            <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <For each={d().cities}>{(c: any) => (
                <div class="rounded-xl border p-3">
                  <div class="flex items-center gap-1.5 text-sm font-semibold"><Flag cc={c.cc} />{c.city}<span class="ml-auto text-xs font-normal text-muted-foreground">{c.count}</span></div>
                  <ol class="mt-2 space-y-1 text-sm">
                    <For each={c.places}>{(p: any) => (
                      <li class="flex items-center gap-2">
                        <span class={cn("h-2 w-2 shrink-0 rounded-full", p.visited ? "bg-ok" : p.saved ? "bg-primary" : "bg-muted-foreground/30")} />
                        <a href={venueUrl(p.id)} target="_blank" rel="noopener" class="min-w-0 flex-1 truncate hover:text-primary">{p.name}</a>
                        <Show when={p.rating}><span class="text-xs tabular-nums text-muted-foreground">★{p.rating}</span></Show>
                        <GmapsLink id={p.id} name={p.name} lat={p.lat} lng={p.lng} />
                      </li>)}</For>
                  </ol>
                </div>)}</For>
            </div>
          </Show>)}</Show>
      </CardContent>
    </Card>
  );
}
