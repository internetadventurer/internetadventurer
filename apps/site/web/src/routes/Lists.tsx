import { useQuery } from "@tanstack/solid-query";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/solid-router";
import { For, Show } from "solid-js";
import { get } from "~/lib/api";
import { date, n, pct } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Badge } from "~/components/ui/badge";
import { Progress } from "~/components/ui/progress";
import { Skeleton } from "~/components/ui/skeleton";
import { PageHeader, Stat } from "~/components/Stat";
import { DataTable, type Col } from "~/components/DataTable";
import { MapView } from "~/components/MapView";

const KIND_VARIANT: Record<string, any> = { saved: "default", liked: "accent", followed: "outline", created: "outline", best_of: "warn", top: "ok" };

export default function Lists() {
  const search = useSearch({ from: "/lists" }) as () => Record<string, string>;
  const navigate = useNavigate();
  const q = useQuery(() => ({ queryKey: ["lists", search().kind], queryFn: () => get("/api/v1/lists", { kind: search().kind }) }));
  const d = () => q.data;
  const cols: Col[] = [
    { accessorKey: "name", header: "List", cell: (c) => <div><Link to="/lists/$listId" params={{ listId: c.row.original.id }} class="font-medium hover:text-primary">{c.getValue()}</Link>
      <Show when={c.row.original.owner}><div class="text-xs text-muted-foreground">by {c.row.original.owner}</div></Show></div> },
    { accessorKey: "kind", header: "Kind", cell: (c) => <Badge variant={KIND_VARIANT[c.getValue()] ?? "outline"}>{c.getValue()}</Badge> },
    { accessorKey: "item_count", header: "Items", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "visited", header: "Visited", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { id: "done", header: "Done", accessorFn: (r) => pct(r.visited, r.local_items), cell: (c) => <div class="flex items-center gap-2"><Progress value={c.getValue()} tone="ok" class="w-20" /><span class="text-xs text-muted-foreground">{c.getValue()}%</span></div> },
    { accessorKey: "saved", header: "In my saves", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "synced_at", header: "Synced", cell: (c) => <span class="text-xs text-muted-foreground">{date(c.getValue(), 16)}</span> },
  ];
  const bestCols: Col[] = [
    { accessorKey: "country", header: "Country", cell: (c) => <Link to="/checkins" search={{ cc: c.row.original.cc }} class="font-medium hover:text-primary">{c.getValue()}</Link> },
    { accessorKey: "qualifying", header: "Qualifying", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "added", header: "Added", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { id: "p", header: "Progress", accessorFn: (r) => pct(r.added, r.qualifying), cell: (c) => <Progress value={c.getValue()} class="w-28" /> },
    { accessorKey: "visited", header: "Visited", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "parts", header: "Lists", meta: { class: "text-right tabular-nums" } },
  ];
  return (
    <Show when={d()} fallback={<Skeleton class="h-96" />}>
      <PageHeader title="Lists" subtitle="Your saves and likes, lists you follow and created, and the auto-built best-of lists" />
      <div class="mb-4 flex flex-wrap gap-2">
        <button class={`rounded-full px-3 py-1.5 text-xs ${!search().kind ? "vibrant text-white" : "bg-muted"}`} onClick={() => navigate({ to: "/lists", search: {} as any })}>All</button>
        <For each={d().kinds}>{(k: any) => <button class={`rounded-full px-3 py-1.5 text-xs ${search().kind === k.kind ? "vibrant text-white" : "bg-muted"}`}
          onClick={() => navigate({ to: "/lists", search: { kind: k.kind } as any })}>{k.kind} · {k.n} · {n(k.items ?? 0)}</button>}</For>
      </div>
      <Card class="mb-6"><CardHeader title="Best-of lists" subtitle="★8.8+ with at least 8 ratings · one list per country, split by state/region (then province/county) when over 200" />
        <CardContent><DataTable data={d().best} columns={bestCols} maxHeight={420} /></CardContent></Card>
      <Card><CardHeader title="All lists" /><CardContent><DataTable data={d().lists} columns={cols} maxHeight={700} /></CardContent></Card>
    </Show>
  );
}

export function ListDetail() {
  const params = useParams({ from: "/lists/$listId" }) as () => { listId: string };
  const q = useQuery(() => ({ queryKey: ["list", params().listId], queryFn: () => get(`/api/v1/lists/${params().listId}`) }));
  const d = () => q.data;
  const geo = () => d() && ({ type: "FeatureCollection", features: d().items.filter((r: any) => r.lat != null).map((r: any) => ({
    type: "Feature", geometry: { type: "Point", coordinates: [r.lng, r.lat] },
    properties: { id: r.id, name: r.name, rating: r.rating ?? "", ratings: r.rating_signals ?? 0, category: r.category ?? "", city: r.city ?? "", visited: r.visited } })) });
  const cols: Col[] = [
    { accessorKey: "name", header: "Place", cell: (c) => <div><a href={`https://foursquare.com/v/${c.row.original.id}`} target="_blank" class="font-medium hover:text-primary">{c.getValue()}</a><div class="text-xs text-muted-foreground">{c.row.original.category}</div></div> },
    { accessorKey: "city", header: "City" }, { accessorKey: "country", header: "Country" },
    { accessorKey: "rating", header: "★", meta: { class: "text-right tabular-nums" } },
    { accessorKey: "rating_signals", header: "Ratings", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "visited", header: "Status", cell: (c) => c.getValue() ? <Badge variant="ok">visited</Badge> : <Badge variant="outline">to go</Badge> },
  ];
  return (
    <Show when={d()} fallback={<Skeleton class="h-96" />}>
      <PageHeader crumbs={<Link to="/lists" class="mb-2 block text-sm text-muted-foreground hover:text-primary">← Lists</Link>}
        title={d().list.name} subtitle={d().list.description} actions={<Badge variant={KIND_VARIANT[d().list.kind] ?? "outline"}>{d().list.kind}</Badge>} />
      <div class="mb-6 grid grid-cols-3 gap-4">
        <Stat label="Places" value={n(d().items.length)} />
        <Stat label="Visited" value={n(d().items.filter((i: any) => i.visited).length)} />
        <Stat label="To go" value={n(d().items.filter((i: any) => !i.visited).length)} />
      </div>
      <Card class="mb-6"><CardContent><MapView data={geo() as any} mode="places" height={400} /></CardContent></Card>
      <Card><CardContent><DataTable data={d().items} columns={cols} maxHeight={700} /></CardContent></Card>
    </Show>
  );
}
