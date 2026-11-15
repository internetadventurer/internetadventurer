import { useQuery } from "@tanstack/solid-query";
import { Link } from "@tanstack/solid-router";
import { createSignal, For, Show } from "solid-js";
import { get } from "~/lib/api";
import { n, pct, REGION_COLORS } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Progress } from "~/components/ui/progress";
import { Skeleton } from "~/components/ui/skeleton";
import { Stat, PageHeader } from "~/components/Stat";
import { MapView } from "~/components/MapView";
import { DataTable, type Col } from "~/components/DataTable";

export default function Places() {
  const q = useQuery(() => ({ queryKey: ["places"], queryFn: () => get("/api/v1/places") }));
  const [scope, setScope] = createSignal("saved");
  const geo = useQuery(() => ({ queryKey: ["places-geo", scope()], queryFn: () => get("/api/v1/places/geo", { scope: scope() }) }));
  const d = () => q.data;
  const cols = (label: string, link?: (r: any) => any): Col[] => [
    { accessorKey: "name", header: label, cell: (c) => link ? link(c.row.original) : <span class="font-medium">{c.getValue()}</span> },
    { accessorKey: "total", header: "Saved", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "visited", header: "Visited", cell: (c) => <span class="text-ok">{n(c.getValue())}</span>, meta: { class: "text-right tabular-nums" } },
    { id: "togo", header: "To go", accessorFn: (r) => r.total - r.visited, cell: (c) => <span class="text-primary">{n(c.getValue())}</span>, meta: { class: "text-right tabular-nums" } },
    { accessorKey: "top", header: "★9.1+", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { id: "done", header: "Done", accessorFn: (r) => pct(r.visited, r.total), cell: (c) => <div class="flex items-center gap-2"><Progress value={c.getValue()} tone="ok" class="w-24" /><span class="text-xs text-muted-foreground tabular-nums">{c.getValue()}%</span></div> },
  ];
  return (
    <Show when={d()} fallback={<Skeleton class="h-96" />}>
      <PageHeader title="Saved places" subtitle="Everything you saved or liked — what you've done and what's left" />
      <div class="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat big label="Saved" value={n(d().total)} />
        <Stat big label="Visited" value={n(d().visited)} />
        <Stat big label="Still to go" value={n(d().total - d().visited)} />
        <Stat big label="Done" value={`${pct(d().visited, d().total)}%`} />
      </div>
      <Card class="mb-6"><CardHeader title="Map" subtitle="Green = visited · blue = still to go"
        action={<div class="flex rounded-full bg-muted p-1 text-xs">
          <For each={[["saved", "All saved"], ["top", "Top ★9+"], ["best", "Best-of ★8.9+"]]}>{([k, l]) =>
            <button class={`rounded-full px-3 py-1 ${scope() === k ? "bg-card font-medium shadow-sm" : "text-muted-foreground"}`} onClick={() => setScope(k)}>{l}</button>}</For></div>} />
        <CardContent><MapView data={geo.data} mode="places" height={480} /></CardContent></Card>
      <div class="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader title="By region" /><CardContent><DataTable data={d().regions} columns={cols("Region", (r) => <span class="flex items-center gap-2 font-medium"><span class="h-2.5 w-2.5 rounded-full" style={{ background: REGION_COLORS[r.key] }} />{r.name}</span>)} search={false} /></CardContent></Card>
        <Card><CardHeader title="By place type" /><CardContent><DataTable data={d().groups} columns={cols("Type")} search={false} /></CardContent></Card>
      </div>
      <Card class="mt-6"><CardHeader title="By country" />
        <CardContent><DataTable data={d().countries} columns={cols("Country", (r) => <Link to="/checkins" search={{ cc: r.key }} class="font-medium hover:text-primary">{r.name}</Link>)} maxHeight={600} /></CardContent></Card>
    </Show>
  );
}
