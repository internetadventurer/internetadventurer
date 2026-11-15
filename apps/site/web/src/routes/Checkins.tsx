import { GmapsLink } from "~/components/GmapsLink";
import { ExportLinks } from "~/components/ExportLinks";
import { revealSoon } from "~/components/Reveal";
import { keepPreviousData, useQuery } from "@tanstack/solid-query";
import { nearOf } from "~/lib/fsq";
import { ExploreLink } from "~/components/FsqLink";
import { venueUrl } from "~/lib/fsq";
import { Link, useNavigate, useSearch } from "@tanstack/solid-router";
import { For, Show } from "solid-js";
import { ChevronRight, Download, X } from "@lucide/solid";
import { get, getGeo, qs } from "~/lib/api";
import { compact, date, n, PALETTE } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { ButtonLink, Button } from "~/components/ui/button";
import { Input, Select } from "~/components/ui/input";
import { Progress } from "~/components/ui/progress";
import { Badge } from "~/components/ui/badge";
import { Skeleton } from "~/components/ui/skeleton";
import { Stat, PageHeader } from "~/components/Stat";
import { ChartJS, gradient } from "~/components/ChartJS";
import { MapView } from "~/components/MapView";
import { DataTable, type Col } from "~/components/DataTable";

const FACETS = ["year", "group", "category", "chain", "venue", "q"] as const;

export default function Checkins() {
  const search = useSearch({ from: "/checkins" }) as () => Record<string, string>;
  const navigate = useNavigate();
  const set = (patch: Record<string, string>) => {
    void navigate({ to: "/checkins", search: (prev: any) => Object.fromEntries(Object.entries({ ...prev, ...patch }).filter(([, v]) => v)) as any });
    revealSoon("main header.poster", 250);   // the whole view re-scopes: bring its header into sight and highlight it
  };
  const q = useQuery(() => ({ queryKey: ["checkins", search()], queryFn: () => get("/api/v1/checkins", search()), placeholderData: keepPreviousData }));
  const geo = useQuery(() => ({ queryKey: ["checkins-geo", search()], queryFn: () => getGeo("/api/v1/checkins/geo", search()), placeholderData: keepPreviousData }));
  const d = () => q.data;
  const exportHref = (fmt: string) => `/checkins/export.${fmt}?${qs(search())}`;
  const hasFacets = () => FACETS.some((k) => search()[k]);

  const yearsCfg = () => ({
    type: "bar" as const,
    data: { labels: d().years.map((y: any) => y.y),
      datasets: [{ data: d().years.map((y: any) => y.n), borderRadius: 6,
        backgroundColor: (c: any) => d().years.map((y: any) => !search().year || y.y === search().year
          ? gradient(c.chart.ctx, c.chart.chartArea, ["#7CC4FF", "#0A5CFF"], true) : "rgba(10,92,255,0.15)") }] },
    options: { plugins: { legend: { display: false } }, scales: { x: { grid: { display: false } }, y: { grid: { display: false }, ticks: { callback: (v: any) => compact(v) } } },
      onClick: (_: any, els: any[]) => els.length && set({ year: d().years[els[0].index].y === search().year ? "" : d().years[els[0].index].y }),
      onHover: (e: any, els: any[]) => (e.native.target.style.cursor = els.length ? "pointer" : "default") },
  });
  const groupsCfg = () => ({
    type: "bar" as const,
    data: { labels: d().groups.map((g: any) => g[0]), datasets: [{ data: d().groups.map((g: any) => g[1]), borderRadius: 6,
      backgroundColor: d().groups.map((g: any, i: number) => !search().group || g[0] === search().group ? PALETTE[i % PALETTE.length] : PALETTE[i % PALETTE.length] + "33") }] },
    options: { indexAxis: "y" as const, plugins: { legend: { display: false } }, scales: { x: { grid: { display: false }, ticks: { callback: (v: any) => compact(v) } }, y: { grid: { display: false } } },
      onClick: (_: any, els: any[]) => els.length && set({ group: d().groups[els[0].index][0] === search().group ? "" : d().groups[els[0].index][0], category: "" }),
      onHover: (e: any, els: any[]) => (e.native.target.style.cursor = els.length ? "pointer" : "default") },
  });
  const monthsCfg = () => ({
    type: "bar" as const,
    data: { labels: d().months.map((m: any) => ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][+m.m - 1]),
      datasets: [{ data: d().months.map((m: any) => m.n), borderRadius: 6, backgroundColor: (c: any) => gradient(c.chart.ctx, c.chart.chartArea, ["#06AED4", "#0A5CFF"], true) }] },
    options: { plugins: { legend: { display: false } }, scales: { x: { grid: { display: false } }, y: { grid: { display: false } } } },
  });

  const childCols = (): Col[] => [
    { accessorKey: "name", header: d().child_label, cell: (c) => (
      <button class="flex items-center gap-1 font-medium hover:text-primary" onClick={() => set(c.row.original.param)}>{c.getValue()}<ChevronRight class="h-3.5 w-3.5 opacity-40" /></button>) },
    { accessorKey: "n", header: "Checkins", cell: (c) => <span class="font-semibold tabular-nums">{n(c.getValue())}</span>, meta: { class: "text-right" } },
    { accessorKey: "share", header: "Share", cell: (c) => <div class="flex items-center gap-2"><Progress value={c.getValue()} class="w-24" /><span class="w-10 text-right text-xs text-muted-foreground tabular-nums">{c.getValue()}%</span></div> },
    { accessorKey: "venues", header: "Places", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "sub", header: () => d().children[0]?.sub_label ?? "", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { id: "span", header: "First → last", accessorFn: (r) => `${date(r.first, 7)} → ${date(r.last, 7)}`, meta: { class: "text-muted-foreground tabular-nums" } },
  ];
  const venueCols: Col[] = [
    { accessorKey: "name", header: "Place", cell: (c) => <div><button class="font-medium hover:text-primary" onClick={() => set({ venue: c.row.original.id })}>{c.getValue()}</button>
      <a href={venueUrl(c.row.original.id)} target="_blank" rel="noopener" class="ml-1 text-muted-foreground hover:text-primary">↗</a>
      <GmapsLink id={c.row.original.id} name={c.row.original.name} class="ml-1 align-[-2px]" />
      <div class="text-xs text-muted-foreground">{c.row.original.category} · {c.row.original.city}, {c.row.original.country}</div></div> },
    { accessorKey: "rating", header: "★", meta: { class: "text-right tabular-nums" } },
    { id: "span", header: "First → last", accessorFn: (r) => `${date(r.first, 7)} → ${date(r.last, 7)}`, meta: { class: "text-muted-foreground tabular-nums" } },
    { accessorKey: "n", header: "Checkins", cell: (c) => <span class="font-semibold tabular-nums">{n(c.getValue())}</span>, meta: { class: "text-right" } },
  ];
  const catCols: Col[] = [
    { accessorKey: "category", header: "Category", cell: (c) => <button class="font-medium hover:text-primary" onClick={() => set({ category: c.getValue() ?? "" })}>{c.getValue() ?? "—"}</button> },
    { accessorKey: "n", header: "Checkins", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "venues", header: "Places", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
  ];

  return (
    <Show when={d()} fallback={<div class="space-y-4"><Skeleton class="h-16" /><Skeleton class="h-96" /></div>}>
      <PageHeader
        crumbs={<nav class="mb-2 flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
          <For each={d().crumbs}>{(c: any, i) => <>
            <Show when={i() > 0}><ChevronRight class="h-3.5 w-3.5 opacity-50" /></Show>
            <button class={i() === d().crumbs.length - 1 ? "font-medium text-foreground" : "hover:text-primary"} onClick={() => set(c.param)}>{c.name}</button>
          </>}</For></nav>}
        title={<>{d().crumbs[d().crumbs.length - 1].name}<Show when={search().year}><span class="vibrant-text"> · {search().year}</span></Show></>}
        subtitle={`${n(d().agg.checkins)} checkins · ${date(d().agg.first)} → ${date(d().agg.last)}`}
        actions={<>
          <ExploreLink near={d().crumbs.length > 1 ? nearOf(...d().crumbs.slice(1).map((c: any) => c.name).reverse().slice(0, 3)) : null} q={search().category || null} />
          <span class="mr-1 text-xs text-muted-foreground">Export</span>
          <ExportLinks href={exportHref} />
        </>} />

      <Card class="mb-6 p-4">
        <div class="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-8">
          <Show when={d().facets.country?.length}><Select label="Country" value={search().cc ?? ""} placeholder="All countries" onChange={(v) => set({ cc: v, state: "", city: "" })}
            options={d().facets.country.map((o: any) => ({ value: o.key, label: `${o.name} (${n(o.n)})` }))} /></Show>
          <Show when={d().facets.state?.length}><Select label="State / province" value={search().state ?? ""} onChange={(v) => set({ state: v, city: "" })}
            options={d().facets.state.map((o: any) => ({ value: o.key || "(none)", label: `${o.key || "(no state)"} (${n(o.n)})` }))} /></Show>
          <Show when={d().facets.city?.length}><Select label="City" value={search().city ?? ""} onChange={(v) => set({ city: v })}
            options={d().facets.city.map((o: any) => ({ value: o.key || "(none)", label: `${o.key || "(no city)"} (${n(o.n)})` }))} /></Show>
          <Select label="Year" value={search().year ?? ""} placeholder="All years" onChange={(v) => set({ year: v })}
            options={d().facets.year.map((o: any) => ({ value: o.key, label: `${o.key} (${n(o.n)})` }))} />
          <Select label="Place type" value={search().group ?? ""} placeholder="All types" onChange={(v) => set({ group: v, category: "" })}
            options={d().groups.map((g: any) => ({ value: g[0], label: `${g[0]} (${n(g[1])})` }))} />
          <Select label="Category" value={search().category ?? ""} placeholder="All categories" onChange={(v) => set({ category: v })}
            options={d().facets.category.filter((o: any) => o.key).map((o: any) => ({ value: o.key, label: `${o.key} (${n(o.n)})` }))} />
          <Select label="Chain" value={search().chain ?? ""} onChange={(v) => set({ chain: v })}
            options={d().facets.chain.map((o: any) => ({ value: o.key, label: `${o.key} · ${o.locations} loc (${n(o.n)})` }))} />
          <label class="flex flex-col gap-1"><span class="px-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Venue name</span>
            <Input placeholder="Search…" value={search().q ?? ""} onChange={(e) => set({ q: e.currentTarget.value })} /></label>
        </div>
        <Show when={hasFacets()}>
          <div class="mt-3 flex flex-wrap items-center gap-2">
            <For each={FACETS.filter((k) => search()[k])}>{(k) => (
              <Badge variant="default" class="py-1">{k === "venue" ? d().venue_name : search()[k]}
                <button onClick={() => set({ [k]: "" })}><X class="h-3 w-3" /></button></Badge>)}</For>
            <Button variant="ghost" size="sm" onClick={() => set(Object.fromEntries(FACETS.map((k) => [k, ""])))}>Clear filters</Button>
          </div>
        </Show>
      </Card>

      <div class="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4 lg:grid-cols-7">
        <Stat label="Checkins" value={n(d().agg.checkins)} />
        <Stat label="Places" value={n(d().agg.venues)} />
        <Show when={["world", "region"].includes(d().level)}><Stat label="Countries" value={n(d().agg.countries)} /></Show>
        <Show when={d().level !== "city"}><Stat label="States" value={n(d().agg.states)} /></Show>
        <Show when={d().level !== "city"}><Stat label="Cities" value={n(d().agg.cities)} /></Show>
        <Stat label="Active days" value={n(d().agg.days)} />
        <Stat label="Years" value={d().agg.years} />
      </div>

      <div class="grid gap-6 lg:grid-cols-5">
        <Card class="lg:col-span-3"><CardHeader title="Map" subtitle="Bubbles sized by checkins · click a cluster to zoom" />
          <CardContent><MapView data={geo.data} mode="checkins" height={440} onPick={(id) => set({ venue: id })} /></CardContent></Card>
        <div class="flex flex-col gap-6 lg:col-span-2">
          <Card><CardHeader title="By year" subtitle="Click a bar to filter" /><CardContent><ChartJS config={yearsCfg} height={170} /></CardContent></Card>
          <Card><CardHeader title="By place type" subtitle="Click to filter" /><CardContent><ChartJS config={groupsCfg} height={200} /></CardContent></Card>
        </div>
      </div>

      <Show when={search().year && d().months.length}>
        <Card class="mt-6"><CardHeader title={`${search().year} by month`} /><CardContent><ChartJS config={monthsCfg} height={160} /></CardContent></Card>
      </Show>

      <Show when={d().child_label}>
        <Card class="mt-6"><CardHeader title={`${d().child_label} breakdown`} subtitle="Click a row to drill down" />
          <CardContent><DataTable data={d().children} columns={childCols()} maxHeight={560} initialSort={[{ id: "n", desc: true }]} /></CardContent></Card>
      </Show>

      <div class="mt-6 grid gap-6 lg:grid-cols-5">
        <Card class="lg:col-span-3"><CardHeader title="Most visited places" />
          <CardContent><DataTable data={d().top} columns={venueCols} maxHeight={560} /></CardContent></Card>
        <Card class="lg:col-span-2"><CardHeader title="Categories" />
          <CardContent><DataTable data={d().categories} columns={catCols} maxHeight={560} /></CardContent></Card>
      </div>
    </Show>
  );
}
