import { keepPreviousData, useQuery } from "@tanstack/solid-query";
import { useNavigate, useSearch } from "@tanstack/solid-router";
import { createSignal, For, Show } from "solid-js";
import { Check, ChevronRight, Landmark, Mountain, Trees } from "@lucide/solid";
import { get } from "~/lib/api";
import { cn, date, n } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Badge } from "~/components/ui/badge";
import { Progress } from "~/components/ui/progress";
import { Skeleton } from "~/components/ui/skeleton";
import { PageHeader } from "~/components/Stat";
import { MapView } from "~/components/MapView";
import { DataTable, type Col } from "~/components/DataTable";

type S = { key?: string; cc?: string; state?: string };
const GROUP_ICON: Record<string, any> = { Parks: Trees, Heritage: Landmark, Wonders: Mountain };

/** Wonders & parks: national and state parks, UNESCO sites, wonders and nature regions — been and still to see. */
export default function Wonders() {
  const search = useSearch({ from: "/wonders" }) as () => S;
  const navigate = useNavigate();
  const go = (s: S) => navigate({ to: "/wonders", search: Object.fromEntries(Object.entries(s).filter(([, v]) => v)) as any });
  const list = useQuery(() => ({ queryKey: ["collections"], queryFn: () => get("/api/v1/collections") }));
  const cur = () => (list.data?.collections ?? []).find((c: any) => c.key === search().key);
  return (
    <Show when={list.data} fallback={<Skeleton class="h-96" />}>
      <PageHeader title={<>Wonders <span class="text-muted-foreground">&</span> <span class="vibrant-text">parks</span></>}
        subtitle="National and state parks, UNESCO World Heritage, the wonders of the world and the planet's great nature regions — a checkin inside or near one counts" />
      <For each={["Parks", "Heritage", "Wonders"]}>{(g) => {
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
                    <span class="text-xs text-muted-foreground">of {n(c.total)}{c.extra ? ` · +${c.extra} more` : ""}</span></div>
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
  const q = useQuery(() => ({ queryKey: ["collection", props.scope.key, props.scope.cc, props.scope.state],
    queryFn: () => get(`/api/v1/collections/${props.scope.key}`, { cc: props.scope.cc, state: props.scope.state }), placeholderData: keepPreviousData }));
  const [show, setShow] = createSignal<"all" | "been" | "togo">("all");
  const d = () => q.data;
  const rows = () => (d()?.places ?? []).filter((p: any) => show() === "all" || (show() === "been") === p.visited);
  const geo = () => ({ type: "FeatureCollection", features: (d()?.places ?? []).map((p: any) => ({ type: "Feature",
    geometry: { type: "Point", coordinates: [p.lng, p.lat] },
    properties: { id: p.id, name: p.name, category: p.group ?? props.c.title, city: p.state ?? p.country ?? "", visited: p.visited, rating: "", ratings: 0 } })) });
  const drill = (g: any) => props.go(d().level === "state" ? { key: props.scope.key, cc: props.scope.cc, state: g.key } : { key: props.scope.key, cc: g.key });
  const cols: Col[] = [
    { accessorKey: "name", header: "Place", cell: (c) => <div><span class="font-medium">{c.getValue()}</span>
      <div class="text-xs text-muted-foreground">{[c.row.original.group, c.row.original.state, c.row.original.country].filter(Boolean).join(" · ")}</div></div> },
    { accessorKey: "visited", header: "Status", cell: (c) => c.getValue() ? <Badge variant="ok"><Check class="mr-1 inline h-3 w-3" />been</Badge> : <Badge variant="outline">to see</Badge> },
    { accessorKey: "checkins", header: "Checkins", cell: (c) => c.getValue() ? n(c.getValue()) : "", meta: { class: "text-right tabular-nums" } },
    { accessorKey: "last", header: "Last visit", cell: (c) => <span class="text-xs text-muted-foreground">{c.getValue() ? date(c.getValue(), 10) : ""}</span> },
    { accessorKey: "venue", header: "Where you checked in", cell: (c) => <span class="text-xs">{c.getValue() ?? ""}</span> },
    { accessorKey: "explorers", header: "Explorers", cell: (c) => c.getValue() ? n(c.getValue()) : "", meta: { class: "text-right tabular-nums" } },
  ];
  return (
    <Show when={d()} fallback={<Skeleton class="h-96" />}>
      <Card class="mt-6"><CardHeader
          title={<nav class="flex flex-wrap items-center gap-1">
            <button class="hover:text-primary" onClick={() => props.go({ key: props.scope.key })}>{props.c.title}</button>
            <Show when={props.scope.cc}><ChevronRight class="h-4 w-4 text-muted-foreground" /><button class="hover:text-primary" onClick={() => props.go({ key: props.scope.key, cc: props.scope.cc })}>{props.scope.cc}</button></Show>
            <Show when={props.scope.state}><ChevronRight class="h-4 w-4 text-muted-foreground" /><span>{props.scope.state}</span></Show></nav>}
          subtitle={`${n(d().visited)} of ${n(d().total)} been · ${d().source}`}
          action={<div class="flex rounded-full bg-muted p-1 text-xs">
            <For each={[["all", "All"], ["been", "Been"], ["togo", "Still to see"]] as const}>{([k, l]) =>
              <button class={`rounded-full px-3 py-1 ${show() === k ? "bg-card font-medium shadow-sm" : "text-muted-foreground"}`} onClick={() => setShow(k)}>{l}</button>}</For></div>} />
        <CardContent>
          <Show when={d().breakdown.length > 0}>
            <div class="mb-4">
              <div class="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">By {d().level === "state" ? "state" : "country"} · click to drill in</div>
              <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
                <For each={d().breakdown}>{(g: any) => (
                  <button onClick={() => drill(g)} class="rounded-lg border p-2 text-left text-xs transition hover:border-primary/50 hover:bg-muted/50">
                    <div class="flex justify-between gap-2"><span class="truncate font-medium">{g.name}</span><span class="tabular-nums text-muted-foreground">{g.visited}/{g.total}</span></div>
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
