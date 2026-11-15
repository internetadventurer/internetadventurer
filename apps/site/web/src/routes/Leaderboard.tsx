import { GmapsLink } from "~/components/GmapsLink";
import { ExportLinks, viewOf } from "~/components/ExportLinks";
import { Reveal } from "~/components/Reveal";
import { keepPreviousData, useQuery } from "@tanstack/solid-query";
import { useNavigate, useSearch } from "@tanstack/solid-router";
import { createMemo, createSignal, For, Show } from "solid-js";
import { Download, Star } from "@lucide/solid";
import { get, qs } from "~/lib/api";
import { cn, compact, n, pct } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { ButtonLink } from "~/components/ui/button";
import { Select } from "~/components/ui/input";
import { Badge } from "~/components/ui/badge";
import { Skeleton } from "~/components/ui/skeleton";
import { Stat, PageHeader } from "~/components/Stat";
import { MapView, inBounds, type Bounds } from "~/components/MapView";
import { DataTable, type Col } from "~/components/DataTable";
import { TopCards, rankedGeo } from "~/components/TopCards";
import { BestTabs } from "./Best";

/** Leaderboard: the best places anywhere (or only your saved ones), filterable down to a province, unvisited-only. */
export default function Leaderboard() {
  const search = useSearch({ from: "/best" }) as () => Record<string, string>;
  const navigate = useNavigate();
  const set = (p: Record<string, string>) => navigate({ to: "/best", search: (prev: any) => Object.fromEntries(Object.entries({ ...prev, ...p, view: "leaderboard" }).filter(([, v]) => v)) as any });
  const scope = () => search().scope || "world";
  const q = useQuery(() => ({ queryKey: ["leaderboard", search()], queryFn: () => get("/api/v1/leaderboard", { ...search(), scope: scope() }), placeholderData: keepPreviousData }));
  const d = () => q.data;
  const [bounds, setBounds] = createSignal<Bounds | null>(null);
  const inView = createMemo(() => {
    const b = bounds(), rows = d()?.rows ?? [];
    return b ? rows.filter((r: any) => r.Latitude != null && inBounds(r.Longitude, r.Latitude, b)) : rows;
  });
  const exportHref = (f: string) => `/best/export.${f}?${qs({ cc: search().cc, region: search().region, macro: search().macro, state: search().state,
    province: search().province, group: search().group, status: search().unvisited ? "To go" : "" })}`;
  const where = () => search().province || search().state || search().macro || (search().cc && d()?.facets.country.find((c: any) => c[0] === search().cc)?.[1]) || search().region || "the world";

  const cols: Col[] = [
    { accessorKey: "Rank", header: "#", cell: (c) => <span class={cn("grid h-7 w-7 place-items-center rounded-lg text-xs font-bold tabular-nums", c.getValue() <= 3 ? "vibrant text-white" : c.getValue() <= 10 ? "bg-navy text-white dark:bg-primary/70" : "bg-muted text-muted-foreground")}>{c.getValue()}</span> },
    { accessorKey: "Name", header: "Place", cell: (c) => <div><GmapsLink id={c.row.original.fsq_id} name={c.row.original.Name} lat={c.row.original.Latitude} lng={c.row.original.Longitude} class="mr-1 align-[-2px]" /><a href={c.row.original.Foursquare} target="_blank" rel="noopener" class="font-medium hover:text-primary">{c.getValue()}</a><div class="text-xs text-muted-foreground">{c.row.original.Category} · {c.row.original.Group}</div></div> },
    { accessorKey: "City", header: "Where", cell: (c) => <div>{c.getValue() || "—"}<div class="text-xs text-muted-foreground">{[c.row.original.Province, c.row.original.State, c.row.original.Country].filter(Boolean).join(" · ")}</div></div> },
    { accessorKey: "Rating", header: "Rating", cell: (c) => <span class="inline-flex items-center gap-1 font-semibold tabular-nums"><Star class="h-3.5 w-3.5 fill-primary text-primary" />{c.getValue()}</span> },
    { accessorKey: "Ratings", header: "Ratings", cell: (c) => compact(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "Score", header: "Score", cell: (c) => c.getValue()?.toFixed(2), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "Status", header: "Status", cell: (c) => c.getValue() === "Visited" ? <Badge variant="ok">been</Badge> : <Badge variant="blue">to go</Badge> },
    { accessorKey: "World rank", header: "World #", cell: (c) => <span class="text-xs text-muted-foreground tabular-nums">{c.getValue() ?? "—"}</span>, meta: { class: "text-right" } },
  ];
  const opts = (xs: any[]) => (xs ?? []).map((x: any) => ({ value: x[0], label: `${x[0]} (${x[1]})` }));

  return (
    <Show when={d()} fallback={<Skeleton class="h-96" />}>
      <PageHeader title={<>Top places in <span class="vibrant-text">{where()}</span></>}
        subtitle={<>{scope() === "saved" ? "Your saved & liked top places, ranked by favorites score" : "Every best place, ranked by favorites score (rating when known)"}</>}
        crumbs={<BestTabs view="leaderboard" />}
        actions={<ExportLinks href={exportHref} view={viewOf((d()?.rows ?? []).map((r: any) => ({ lat: r.Latitude, lng: r.Longitude })))} />} />

      <div class="mb-4 flex flex-wrap items-center gap-2">
        <div class="inline-flex rounded-full bg-muted p-1 text-xs">
          <For each={[["world", "Best of the World"], ["saved", "Best of my saved"]] as const}>{([k, l]) =>
            <button class={cn("rounded-full px-3.5 py-1.5", scope() === k ? "bg-card font-semibold shadow-sm" : "text-muted-foreground")} onClick={() => set({ scope: k })}>{l}</button>}</For>
        </div>
        <button class={cn("rounded-full px-3.5 py-1.5 text-xs font-medium transition", search().unvisited ? "vibrant text-white" : "bg-muted text-muted-foreground hover:text-foreground")}
          onClick={() => set({ unvisited: search().unvisited ? "" : "1" })}>Unvisited only</button>
        <Show when={search().cc || search().region || search().group}>
          <button class="text-xs text-muted-foreground hover:text-primary" onClick={() => navigate({ to: "/best", search: { view: "leaderboard", scope: scope(), unvisited: search().unvisited } as any })}>Clear filters</button>
        </Show>
      </div>

      <Card class="mb-6 p-4"><div class="grid gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Select label="Region" value={search().region ?? ""} onChange={(v) => set({ region: v, cc: "", macro: "", state: "", province: "" })} options={opts(d().facets.region)} />
        <Select label="Country" value={search().cc ?? ""} onChange={(v) => set({ cc: v, macro: "", state: "", province: "" })} options={d().facets.country.map((x: any) => ({ value: x[0], label: `${x[1]} (${x[2]})` }))} />
        <Select label="Macro-region" value={search().macro ?? ""} onChange={(v) => set({ macro: v, state: "", province: "" })} options={opts(d().facets.macro)} />
        <Select label="State / region" value={search().state ?? ""} onChange={(v) => set({ state: v, province: "" })} options={opts(d().facets.state)} />
        <Select label="Province / county" value={search().province ?? ""} onChange={(v) => set({ province: v })} options={opts(d().facets.province)} />
        <Select label="Place type" value={search().group ?? ""} onChange={(v) => set({ group: v })} options={opts(d().facets.group)} />
      </div></Card>

      <div class="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat big label="Places" value={n(d().total)} hint={d().total > d().rows.length ? `top ${n(d().rows.length)} shown` : ""} />
        <Stat big label="Been" value={n(d().visited)} hint={`${pct(d().visited, d().total)}%`} />
        <Stat big label="To go" value={n(d().total - d().visited)} />
        <Stat big label="Best score" value={d().rows[0]?.Score?.toFixed(2) ?? "—"} hint={d().rows[0]?.Name} />
      </div>

      <TopCards rows={d().rows} title={`Top 10 in ${where()}`} />

      <Card class="mb-6"><CardHeader title="Map" subtitle="Green = been · blue = to go · numbered pins = top 10 in view · pan or zoom to scope the ranking" />
        <CardContent><MapView data={rankedGeo(d().rows) as any} mode="places" height={460} onBounds={setBounds} ranked /></CardContent></Card>
      <Reveal on={search()}><Card><CardHeader title="Ranking"
        subtitle={<>{n(inView().length)} in view of {n(d().rows.length)} · {n(inView().filter((r: any) => r.Status === "Visited").length)} been · {n(inView().filter((r: any) => r.Status !== "Visited").length)} to go</>} />
        <CardContent><DataTable data={inView()} columns={cols} maxHeight={720} /></CardContent></Card></Reveal>
    </Show>
  );
}
