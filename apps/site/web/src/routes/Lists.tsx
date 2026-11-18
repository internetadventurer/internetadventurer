import { ExportLinks, viewOf } from "~/components/ExportLinks";
import { GmapsLink } from "~/components/GmapsLink";
import { Flag } from "~/components/Flag";
import { useMutation, useQuery, useQueryClient } from "@tanstack/solid-query";
import { venueUrl } from "~/lib/fsq";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/solid-router";
import { For, Show } from "solid-js";
import { RefreshCw } from "@lucide/solid";
import { get, post } from "~/lib/api";
import { Button } from "~/components/ui/button";
import { date, n, pct } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Badge } from "~/components/ui/badge";
import { Progress } from "~/components/ui/progress";
import { Skeleton } from "~/components/ui/skeleton";
import { PageHeader, Stat } from "~/components/Stat";
import { DataTable, type Col } from "~/components/DataTable";
import { MapView } from "~/components/MapView";

const KIND_VARIANT: Record<string, any> = { saved: "default", liked: "accent", followed: "blue", created: "outline", best_of: "warn", top: "ok", discovered: "accent" };

export default function Lists() {
  const search = useSearch({ from: "/lists" }) as () => Record<string, string>;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const syncing = (data: any): boolean => { const s = data?.sync; return !!s && (Number(s.pending) + Number(s.running)) > 0; };
  const q = useQuery(() => ({ queryKey: ["lists", search().kind], queryFn: () => get("/api/v1/lists", { kind: search().kind }),
    refetchInterval: (query: any) => (syncing(query.state.data) ? 10_000 : false) }));
  const d = () => q.data;
  const reindex = useMutation(() => ({ mutationFn: () => post("/api/v1/lists/reindex"),
    onSettled: () => qc.invalidateQueries({ queryKey: ["lists"] }) }));
  const followed = () => (d()?.lists ?? []).filter((l: any) => l.kind === "followed");
  const cols: Col[] = [
    { accessorKey: "name", header: "List", cell: (c) => <div><Link to="/lists/$listId" params={{ listId: c.row.original.id }} class="font-medium hover:text-primary">{c.getValue()}</Link>
      <Show when={c.row.original.owner}><div class="text-xs text-muted-foreground">by {c.row.original.owner}</div></Show></div> },
    { accessorKey: "kind", header: "Kind", cell: (c) => <Badge variant={KIND_VARIANT[c.getValue()] ?? "outline"}>{c.getValue()}</Badge> },
    { accessorKey: "item_count", header: "Items", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "visited", header: "Visited", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { id: "done", header: "Done", accessorFn: (r) => pct(r.visited, r.local_items), cell: (c) => <div class="flex items-center gap-2"><Progress value={c.getValue()} tone="ok" class="w-20" /><span class="text-xs text-muted-foreground">{c.getValue()}%</span></div> },
    { accessorKey: "saved", header: "In my saves", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "synced_at", header: "Synced", cell: (c) => <span class="text-xs text-muted-foreground">{date(c.getValue(), 16)}</span> },
    { accessorKey: "sync_status", header: "Sync", cell: (c) => <SyncBadge row={c.row.original} /> },
  ];
  const bestCols: Col[] = [
    { accessorKey: "country", header: "Country", cell: (c) => <Link to="/checkins" search={{ cc: c.row.original.cc }} class="inline-flex items-center gap-2 font-medium hover:text-primary"><Flag cc={c.row.original.cc} />{c.getValue()}</Link> },
    { accessorKey: "qualifying", header: "Qualifying", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "added", header: "Added", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { id: "p", header: "Progress", accessorFn: (r) => pct(r.added, r.qualifying), cell: (c) => <Progress value={c.getValue()} class="w-28" /> },
    { accessorKey: "visited", header: "Visited", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "parts", header: "Lists", meta: { class: "text-right tabular-nums" } },
  ];
  return (
    <Show when={d()} fallback={<Skeleton class="h-96" />}>
      <PageHeader title={<>Your <span class="vibrant-text">lists</span></>} subtitle="Saves, likes, the lists you follow and the ones you made, plus best-of lists we build and keep up to date on Foursquare for you" />
      <div class="mb-4 flex flex-wrap gap-2">
        <button class={`rounded-full px-3 py-1.5 text-xs ${!search().kind ? "vibrant text-primary-foreground" : "bg-muted"}`} onClick={() => navigate({ to: "/lists", search: {} as any })}>All</button>
        <For each={d().kinds}>{(k: any) => <button class={`rounded-full px-3 py-1.5 text-xs ${search().kind === k.kind ? "vibrant text-primary-foreground" : "bg-muted"}`}
          onClick={() => navigate({ to: "/lists", search: { kind: k.kind } as any })}>{k.kind} · {k.n} · {n(k.items ?? 0)}</button>}</For>
      </div>
      <SyncCard sync={d().sync} rate={d().rate} onReindex={() => reindex.mutate()} busy={reindex.isPending} />
      <Card class="mb-6"><CardHeader title={`Lists you follow · ${followed().length}`}
        subtitle="Curated lists are votes: a place featured on several of them earns a higher favorites score in Best and Explore" />
        <CardContent><DataTable data={followed()} columns={cols} maxHeight={520} /></CardContent></Card>
      <Card class="mb-6"><CardHeader title="Best-of lists" subtitle="★8.8+ (8+ ratings) or a favorites score of 5+ · one list per country, split by state/region (then province/county) when over 200" />
        <CardContent><DataTable data={d().best} columns={bestCols} maxHeight={420} /></CardContent></Card>
      <Card><CardHeader title="All lists" /><CardContent><DataTable data={d().lists} columns={cols} maxHeight={700} /></CardContent></Card>
    </Show>
  );
}

function SyncBadge(props: { row: any }) {
  const st = () => props.row.sync_status;
  return <Show when={st()} fallback={<span class="text-xs text-muted-foreground">—</span>}>
    <span title={props.row.sync_error ?? ""}><Badge variant={st() === "done" ? "ok" : st() === "failed" || st() === "skipped" ? "bad" : "outline"}>
      {st() === "pending" && props.row.sync_next_at > Date.now() / 1000 ? "waiting" : st()}</Badge></span></Show>;
}

/** How list syncing is going: queue, rate-limit headroom per API group, the last error, and a re-index action. */
function SyncCard(props: { sync: any; rate: any[]; onReindex: () => void; busy: boolean }) {
  const s = () => props.sync ?? {};
  const active = () => Number(s().pending) + Number(s().running) > 0;
  const nextAt = () => s().next_at ? new Date(s().next_at * 1000).toLocaleTimeString() : null;
  return (
    <Card class="mb-6"><CardHeader title="List sync" subtitle={active()
        ? `Reading lists from Foursquare · ${n(s().pending)} pages queued${nextAt() ? ` · next at ${nextAt()}` : ""}`
        : `Up to date${s().reindex_at ? ` · last re-index ${date(s().reindex_at, 16)}` : ""}`}
      action={<Button size="sm" variant="outline" disabled={props.busy || active()} onClick={props.onReindex}>
        <RefreshCw class={`h-3.5 w-3.5 ${active() ? "animate-spin" : ""}`} />{active() ? "Indexing…" : "Re-index lists"}</Button>} />
      <CardContent>
        <div class="grid grid-cols-2 gap-4 md:grid-cols-5">
          <Stat label="Pages done" value={n(s().done)} /><Stat label="Queued" value={n(Number(s().pending) + Number(s().running))} />
          <Stat label="Failed" value={n(s().failed)} /><Stat label="Skipped" value={n(s().skipped)} />
          <For each={props.rate}>{(g: any) => <div>
            <div class="text-xs text-muted-foreground">API · {g.group}</div>
            <Progress value={pct(g.used, g.budget)} class="my-1" />
            <div class="text-xs tabular-nums">{n(g.used)} / {n(g.budget)} this hour{g.wait > 0 ? ` · waits ${Math.ceil(g.wait / 60)}m` : ""}</div></div>}</For>
        </div>
        <Show when={s().last_error}><p class="mt-3 rounded-lg bg-muted p-2 text-xs text-muted-foreground">Last issue: {s().last_error}</p></Show>
        <p class="mt-3 text-xs text-muted-foreground">Re-index re-reads every list you follow, created, saved or liked, then recomputes favorites so Best and Explore reflect what curators changed.</p>
      </CardContent></Card>
  );
}

/** @public loaded lazily by name from router.tsx */
export function ListDetail() {
  const params = useParams({ from: "/lists/$listId" }) as () => { listId: string };
  const q = useQuery(() => ({ queryKey: ["list", params().listId], queryFn: () => get(`/api/v1/lists/${params().listId}`) }));
  const d = () => q.data;
  const geo = () => d() && ({ type: "FeatureCollection", features: d().items.filter((r: any) => r.lat != null).map((r: any) => ({
    type: "Feature", geometry: { type: "Point", coordinates: [r.lng, r.lat] },
    properties: { id: r.id, name: r.name, rating: r.rating ?? "", ratings: r.rating_signals ?? 0, category: r.category ?? "", city: r.city ?? "", visited: r.visited } })) });
  const cols: Col[] = [
    { accessorKey: "name", header: "Place", cell: (c) => <div><GmapsLink id={c.row.original.id} name={c.row.original.name} lat={c.row.original.lat} lng={c.row.original.lng} class="mr-1 align-[-2px]" /><a href={String(c.row.original.id).startsWith("g:") ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.row.original.name)}${c.row.original.lat != null ? `%20${c.row.original.lat},${c.row.original.lng}` : ""}` : venueUrl(c.row.original.id)} target="_blank" rel="noopener" class="font-medium hover:text-primary">{c.getValue()}</a><div class="text-xs text-muted-foreground">{c.row.original.category}</div></div> },
    { accessorKey: "city", header: "City" }, { accessorKey: "country", header: "Country" },
    { accessorKey: "rating", header: "★", meta: { class: "text-right tabular-nums" } },
    { accessorKey: "rating_signals", header: "Ratings", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "visited", header: "Status", cell: (c) => c.getValue() ? <Badge variant="ok">visited</Badge> : <Badge variant="outline">to go</Badge> },
  ];
  return (
    <Show when={d()} fallback={<Skeleton class="h-96" />}>
      <PageHeader crumbs={<Link to="/lists" class="mb-2 block text-sm text-muted-foreground hover:text-primary">← Lists</Link>}
        title={d().list.name} subtitle={d().list.description} actions={<><Badge variant={KIND_VARIANT[d().list.kind] ?? "outline"}>{d().list.kind}</Badge>
          <ExportLinks href={(f) => `/lists/export.${f}?id=${encodeURIComponent(d().list.id)}`} name={d().list.name} view={viewOf(d().items)} /></>} />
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
