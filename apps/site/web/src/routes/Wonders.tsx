import { Flag } from "~/components/Flag";
import { keepPreviousData, useQuery } from "@tanstack/solid-query";
import { ExploreLink } from "~/components/FsqLink";
import { exploreUrl, nearOf, venueUrl } from "~/lib/fsq";
import { useNavigate, useSearch } from "@tanstack/solid-router";
import { createSignal, For, Show } from "solid-js";
import { Check, ChevronRight, Compass, Landmark, Mountain, Palette, Trees } from "@lucide/solid";
import { Link } from "@tanstack/solid-router";
import { get } from "~/lib/api";
import { cn, date, n } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Badge } from "~/components/ui/badge";
import { Progress } from "~/components/ui/progress";
import { Skeleton } from "~/components/ui/skeleton";
import { PageHeader } from "~/components/Stat";
import { MapView } from "~/components/MapView";
import { DataTable, type Col } from "~/components/DataTable";

/** What to search for on Foursquare Explore for each collection. */
const EXPLORE_Q: Record<string, string> = { us_national_parks: "National Park", us_state_parks: "State Park", world_national_parks: "National Park",
  nature_regions: "Scenic Lookout", unesco: "Historic Site", wonders: "Landmark", top50: "Landmark", monuments: "Monument",
  art_museums: "Art Museum", gardens: "Garden", wd_museums: "Art Museum", wd_gardens: "Botanical Garden", wd_monuments: "Landmark" };
const countryName = (cc: string) => { try { return new Intl.DisplayNames(["en"], { type: "region" }).of(cc) ?? cc; } catch { return cc; } };

type S = { key?: string; cc?: string; state?: string; top?: string };
const GROUP_ICON: Record<string, any> = { Parks: Trees, Heritage: Landmark, Wonders: Mountain, Culture: Palette };

/** Wonders: the world's wonders, monuments, museums, gardens, UNESCO sites and parks — been and still to see. */
export default function Wonders() {
  const search = useSearch({ from: "/wonders" }) as () => S;
  const navigate = useNavigate();
  const go = (s: S) => navigate({ to: "/wonders", search: Object.fromEntries(Object.entries(s).filter(([, v]) => v)) as any });
  const list = useQuery(() => ({ queryKey: ["collections"], queryFn: () => get("/api/v1/collections") }));
  const cur = () => (list.data?.collections ?? []).find((c: any) => c.key === search().key);
  return (
    <Show when={list.data} fallback={<Skeleton class="h-96" />}>
      <PageHeader title={<>The world's <span class="vibrant-text">wonders</span></>}
        subtitle="Seven Wonders, the 50 greatest sights, UNESCO World Heritage, national and state parks, and the top monuments, museums and gardens on Earth. See how many you've ticked off: a checkin inside or near one counts."
        actions={<Link to="/journeys" class="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium vibrant text-white"><Compass class="h-4 w-4" />Plan your next journey</Link>} />
      <For each={["Wonders", "Heritage", "Culture", "Parks"]}>{(g) => {
        const Icon = GROUP_ICON[g];
        return (
          <div class="mb-4">
            <div class="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground"><Icon class="h-3.5 w-3.5" />{g}</div>
            <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <For each={list.data.collections.filter((c: any) => c.group === g)}>{(c: any) => (
                <button onClick={() => go({ key: c.key })} class={cn("rounded-xl border bg-card p-4 text-left transition glow hover:border-primary/60",
                  search().key === c.key && "border-primary ring-2 ring-primary/20")}>
                  <div class="flex items-center gap-2 text-sm font-semibold">{c.title}<ChevronRight class="ml-auto h-4 w-4 text-muted-foreground" /></div>
                  <div class="mt-2 flex items-baseline gap-1.5"><span class="text-2xl font-bold tabular-nums">{n(c.visited)}</span>
                    <span class="text-xs text-muted-foreground">of {n(c.total)}{c.extra ? ` · +${c.extra} more` : ""}{c.top20 ? ` · top 20: ${c.top20.visited}/${c.top20.total}` : ""}</span></div>
                  <Progress class="mt-2" value={c.pct} />
                  <div class="mt-1 text-[11px] text-muted-foreground">{c.status === "ok" ? `${c.pct}% · ${c.source}`
                    : c.status === "partial" ? `Loading ${c.sources.ok}/${c.sources.of} · ${c.source}` : c.status === "error" ? "Reference data unavailable, retrying" : "Loading reference data…"}</div>
                </button>)}</For>
            </div>
          </div>);
      }}</For>
      <Show when={cur()}>{(c) => <Detail c={c()} scope={search()} go={go} />}</Show>
    </Show>
  );
}

function Detail(props: { c: any; scope: S; go: (s: S) => void }) {
  const q = useQuery(() => ({ queryKey: ["collection", props.scope.key, props.scope.cc, props.scope.state, props.scope.top],
    queryFn: () => get(`/api/v1/collections/${props.scope.key}`, { cc: props.scope.cc, state: props.scope.state, top: props.scope.top }), placeholderData: keepPreviousData }));
  const [show, setShow] = createSignal<"all" | "been" | "togo">("all");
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
          action={<div class="flex flex-wrap items-center gap-2"><Show when={props.c.top20}>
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
            <MapView data={geo() as any} mode="places" height={460} fitOnData />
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
