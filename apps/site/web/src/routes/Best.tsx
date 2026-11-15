import { GmapsLink } from "~/components/GmapsLink";
import { ExportLinks, viewOf } from "~/components/ExportLinks";
import { revealSoon } from "~/components/Reveal";
import { Flag } from "~/components/Flag";
import { keepPreviousData, useQuery } from "@tanstack/solid-query";
import { nearOf } from "~/lib/fsq";
import { ExploreLink } from "~/components/FsqLink";
import { Link, useNavigate, useSearch } from "@tanstack/solid-router";
import { createMemo, createSignal, For, Show } from "solid-js";
import { ChevronRight, Download, ExternalLink, Globe2, Star, Trophy } from "@lucide/solid";
import { get, qs } from "~/lib/api";
import { cn, compact, n, pct, REGION_COLORS } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { ButtonLink } from "~/components/ui/button";
import { Badge } from "~/components/ui/badge";
import { Progress } from "~/components/ui/progress";
import { Skeleton } from "~/components/ui/skeleton";
import { Tabs } from "~/components/ui/tabs";
import { Stat, PageHeader } from "~/components/Stat";
import { MapView, inBounds, type Bounds } from "~/components/MapView";
import { DataTable, type Col } from "~/components/DataTable";
import { TopCards, rankedGeo } from "~/components/TopCards";
import Leaderboard from "./Leaderboard";

type S = Record<string, string>;

/** Best-of lists, aggregated: World → Region → Country → State → City, map + table + export at every level. */
/** Best of (by place, drill-down) and the ranked leaderboard, as two views of one page. */
export default function Best() {
  const search = useSearch({ from: "/best" }) as () => S;
  return <Show when={search().view === "leaderboard"} fallback={<BestOf />}><Leaderboard /></Show>;
}

/** The view switch shown above both views. */
export function BestTabs(props: { view: "best" | "leaderboard" }) {
  const navigate = useNavigate();
  return (
    <div class="mb-3 inline-flex rounded-full bg-muted p-1 text-xs">
      <For each={[["best", "By place"], ["leaderboard", "Leaderboard"]] as const}>{([k, l]) =>
        <button class={cn("rounded-full px-3.5 py-1.5", props.view === k ? "bg-card font-semibold shadow-sm" : "text-muted-foreground")}
          onClick={() => navigate({ to: "/best", search: (k === "leaderboard" ? { view: k } : {}) as any })}>{l}</button>}</For>
    </div>
  );
}

function BestOf() {
  const search = useSearch({ from: "/best" }) as () => S;
  const navigate = useNavigate();
  // a drill changes the whole view: bring its header into sight and highlight it
  const go = (p: S, replace = false) => {
    void navigate({ to: "/best", search: (prev: any) => Object.fromEntries(Object.entries(replace ? p : { ...prev, ...p }).filter(([, v]) => v)) as any });
    revealSoon("main header.poster", 250);
  };

  const sum = useQuery(() => ({ queryKey: ["best"], queryFn: () => get("/api/v1/best"), staleTime: 60_000 }));
  const places = useQuery(() => ({ queryKey: ["best-places", search()], queryFn: () => get("/api/v1/best/places", search()), placeholderData: keepPreviousData }));
  const s = () => sum.data;
  const p = () => places.data;

  const level = () => (search().city ? "city" : search().province ? "province" : search().state ? "state" : search().cc ? "country" : search().region ? "region" : "world");
  const country = () => s()?.countries.find((c: any) => c.cc === search().cc);
  const regionName = () => search().region || country()?.region || "";
  const scopeCountries = createMemo(() => (s()?.countries ?? []).filter((c: any) => !regionName() || c.region === regionName()));
  const scopeAgg = createMemo(() => {
    if (!s()) return null;
    if (level() === "world") return s().total;
    if (level() === "region") return s().regions.find((r: any) => r.region === search().region);
    if (level() === "country") return country();
    if (level() === "state") return p()?.states.find((x: any) => x.state === search().state);
    if (level() === "province") return p()?.provinces.find((x: any) => x.province === search().province);
    return p()?.cities.find((c: any) => c.city === search().city);
  });
  const title = () => level() === "world" ? "the world" : level() === "region" ? search().region : level() === "country" ? country()?.country : level() === "state" ? search().state : level() === "province" ? search().province : search().city;

  // the table follows the map: only places inside the visible area
  const [bounds, setBounds] = createSignal<Bounds | null>(null);
  const inView = createMemo(() => {
    const b = bounds(), rows = p()?.rows ?? [];
    return b ? rows.filter((r: any) => inBounds(r.Longitude, r.Latitude, b)) : rows;
  });
  // ranking inside the current scope (score = rating blended with popularity): drives the top-10 cards and numbered pins
  const ranked = createMemo(() => [...(p()?.rows ?? [])].sort((a: any, b: any) => (b.Score ?? 0) - (a.Score ?? 0))
    .map((r: any, i: number) => ({ ...r, ScopeRank: i + 1 })));
  const geo = () => p() && rankedGeo(ranked(), "ScopeRank");

  // tab set depends on the level; fall back to the first tab when the chosen one disappears
  const [tab, setTab] = createSignal("");
  const hasStates = () => (p()?.states?.length ?? 0) > 1;
  const hasProvinces = () => (p()?.provinces?.length ?? 0) > 0;
  const tabIds = () => [...(level() === "world" || level() === "region" ? ["countries"]
    : level() === "country" ? [...(hasStates() ? ["states"] : []), "cities"]
    : level() === "state" ? [...(hasProvinces() ? ["provinces"] : []), "cities"] : level() === "province" ? ["cities"] : []), "places"];
  const curTab = () => (tabIds().includes(tab()) ? tab() : tabIds()[0]);

  const exportHref = (f: string) => `/best/export.${f}?${qs(search())}`;

  const placeCols: Col[] = [
    { accessorKey: "Rank", header: "#", cell: (c) => <span class={cn("grid h-7 w-7 place-items-center rounded-lg text-xs font-bold tabular-nums", c.getValue() <= 10 ? "vibrant text-white" : "bg-muted text-muted-foreground")}>{c.getValue()}</span> },
    { accessorKey: "Name", header: "Place", cell: (c) => <div><GmapsLink id={c.row.original.fsq_id} name={c.row.original.Name} lat={c.row.original.Latitude} lng={c.row.original.Longitude} class="mr-1 align-[-2px]" /><a href={c.row.original.Foursquare} target="_blank" rel="noopener" class="font-medium hover:text-primary">{c.getValue()}</a><div class="text-xs text-muted-foreground">{c.row.original.Category} · {c.row.original.Group}</div></div> },
    { accessorKey: "City", header: "Where", cell: (c) => <div>{c.getValue() || "—"}<div class="text-xs text-muted-foreground">{c.row.original.State ? `${c.row.original.State} · ` : ""}{c.row.original.Country}</div></div> },
    { accessorKey: "Score", header: "Score", cell: (c) => <span class="inline-flex items-center gap-1 font-semibold tabular-nums" title="Favorites score: curated-list endorsements, your likes and visits, popularity, and rating when known"><Star class="h-3.5 w-3.5 fill-primary text-primary" />{c.getValue() ?? "—"}</span> },
    { accessorKey: "Rating", header: "Rating", cell: (c) => c.getValue() ? <span class="tabular-nums">{c.getValue()} <span class="text-xs text-muted-foreground">({compact(c.row.original.Ratings)})</span></span> : <span class="text-xs text-muted-foreground">—</span>, meta: { class: "text-right" } },
    { accessorKey: "Status", header: "Status", cell: (c) => c.getValue() === "Visited" ? <Badge variant="ok">visited</Badge> : <Badge variant="outline">to go</Badge> },
    { accessorKey: "On best-of list", header: "List", cell: (c) => c.getValue() === "Yes"
      ? <a href={c.row.original["List URL"] || undefined} target="_blank" rel="noopener" class="inline-flex"><Badge>{c.row.original.List?.replace(/^Best of .*?★[\d.]+\+\s*·?\s*/, "") || "listed"}</Badge></a>
      : <Badge variant="outline">pending</Badge> },
  ];
  const countryCols: Col[] = [
    { accessorKey: "country", header: "Country", cell: (c) => <div class="flex items-center gap-2"><span class="h-2.5 w-2.5 rounded-full" style={{ background: REGION_COLORS[c.row.original.region] }} /><Flag cc={c.row.original.cc} /><span class="font-medium">{c.getValue()}</span><span class="text-xs text-muted-foreground">{c.row.original.region}</span></div> },
    { accessorKey: "places", header: "Places", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "pct", header: "Visited", cell: (c) => <div class="flex min-w-32 items-center gap-2"><Progress value={c.getValue()} /><span class="w-11 text-right text-xs tabular-nums">{c.getValue()}%</span></div> },
    { accessorKey: "to_go", header: "To go", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "avg_rating", header: "Avg ★", cell: (c) => c.getValue()?.toFixed(2), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "top_group", header: "Mostly", cell: (c) => <span class="text-muted-foreground">{c.getValue()}</span> },
    { id: "lists", header: "Foursquare lists", cell: (c) => <div class="flex flex-wrap gap-1"><For each={c.row.original.lists} fallback={<span class="text-xs text-muted-foreground">pending</span>}>{(l: any) =>
      <a href={l.url || undefined} target="_blank" rel="noopener" onClick={(e) => e.stopPropagation()}><Badge>{l.part > 1 ? `part ${l.part}` : "list"} · {l.items ?? 0}</Badge></a>}</For></div> },
  ];
  const stateCols: Col[] = [
    { accessorKey: "state", header: "State / province", cell: (c) => <span class="font-medium">{c.getValue()}</span> },
    { accessorKey: "places", header: "Places", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "cities", header: "Cities", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "pct", header: "Visited", cell: (c) => <div class="flex min-w-32 items-center gap-2"><Progress value={c.getValue()} /><span class="w-11 text-right text-xs tabular-nums">{c.getValue()}%</span></div> },
    { accessorKey: "to_go", header: "To go", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "avg_rating", header: "Avg ★", cell: (c) => c.getValue()?.toFixed(2), meta: { class: "text-right tabular-nums" } },
  ];
  const provinceCols: Col[] = [
    { accessorKey: "province", header: "Province / county", cell: (c) => <span class="font-medium">{c.getValue()}</span> },
    { accessorKey: "places", header: "Places", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "pct", header: "Visited", cell: (c) => <div class="flex min-w-32 items-center gap-2"><Progress value={c.getValue()} /><span class="w-11 text-right text-xs tabular-nums">{c.getValue()}%</span></div> },
    { accessorKey: "to_go", header: "To go", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "avg_rating", header: "Avg ★", cell: (c) => c.getValue()?.toFixed(2), meta: { class: "text-right tabular-nums" } },
  ];
  const cityCols: Col[] = [
    { accessorKey: "city", header: "City", cell: (c) => <span class="font-medium">{c.getValue()}</span> },
    { accessorKey: "places", header: "Places", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "pct", header: "Visited", cell: (c) => <div class="flex min-w-32 items-center gap-2"><Progress value={c.getValue()} /><span class="w-11 text-right text-xs tabular-nums">{c.getValue()}%</span></div> },
    { accessorKey: "to_go", header: "To go", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "best_rating", header: "Best ★", cell: (c) => c.getValue(), meta: { class: "text-right tabular-nums" } },
  ];

  const Crumbs = () => (
    <nav class="mb-2 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
      <button class="hover:text-primary" onClick={() => go({}, true)}>World</button>
      <Show when={regionName()}><ChevronRight class="h-3 w-3" /><button class="hover:text-primary" onClick={() => go({ region: regionName() }, true)}>{regionName()}</button></Show>
      <Show when={country()}><ChevronRight class="h-3 w-3" /><button class="hover:text-primary" onClick={() => go({ cc: search().cc }, true)}><Flag cc={search().cc} class="mr-1" />{country().country}</button></Show>
      <Show when={search().macro}><ChevronRight class="h-3 w-3" /><button class="hover:text-primary" onClick={() => go({ cc: search().cc, macro: search().macro }, true)}>{search().macro}</button></Show>
      <Show when={search().state}><ChevronRight class="h-3 w-3" /><button class="hover:text-primary" onClick={() => go({ cc: search().cc, macro: search().macro, state: search().state }, true)}>{search().state}</button></Show>
      <Show when={search().province}><ChevronRight class="h-3 w-3" /><button class="hover:text-primary" onClick={() => go({ cc: search().cc, macro: search().macro, state: search().state, province: search().province }, true)}>{search().province}</button></Show>
      <Show when={search().city}><ChevronRight class="h-3 w-3" /><span class="text-foreground">{search().city}</span></Show>
    </nav>
  );

  return (
    <Show when={s()} fallback={<Skeleton class="h-96" />}>
      <PageHeader crumbs={<><BestTabs view="best" /><Crumbs /></>}
        title={<>Best of <span class="vibrant-text">{title()}</span></>}
        subtitle={<>The places truly worth your time: rated ★{s().rule.min_rating}+ ({s().rule.min_ratings}+ ratings), or backed by the expert lists you follow, your likes and repeat visits. The same picks power your “Best of &lt;Country&gt;” lists on Foursquare ({s().rule.list_cap} per list).</>}
        actions={<><ExploreLink near={level() === "world" ? null : nearOf(search().city, search().province, search().state, country()?.country ?? search().region)} q={search().group || null} />
          <ExportLinks href={exportHref} view={viewOf((places.data?.rows ?? []).map((r: any) => ({ lat: r.Latitude, lng: r.Longitude })))} /></>} />

      <Show when={scopeAgg()}>{(a) => (
        <div class="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
          <Stat big label="Best places" value={n(a().places)} hint={level() === "world" ? `${n(s().countries_n)} countries` : level() === "region" ? `${n(scopeCountries().length)} countries` : `avg ★${a().avg_rating ?? "—"}`} />
          <Stat big label="Visited" value={n(a().visited)} hint={`${a().pct}% done`} />
          <Stat big label="Left to see" value={n(a().to_go)} />
          <Stat big label="On public lists" value={n(a().listed ?? 0)} hint={a().places ? `${pct(a().listed ?? 0, a().places)}% published · ${n(a().saved ?? 0)} saved` : ""} />
        </div>
      )}</Show>

      {/* regions strip (world) — plus the worldwide Top 200 */}
      <Show when={level() === "world"}>
        <div class="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <For each={s().regions}>{(r: any) => (
            <button onClick={() => go({ region: r.region }, true)} class="group rounded-xl border bg-card p-4 text-left transition glow hover:border-primary/60">
              <div class="flex items-center gap-2 text-sm font-semibold"><span class="h-2.5 w-2.5 rounded-full" style={{ background: REGION_COLORS[r.region] }} />{r.region}<ChevronRight class="ml-auto h-4 w-4 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-primary" /></div>
              <div class="mt-2 flex items-baseline gap-2"><span class="text-2xl font-bold tabular-nums">{compact(r.places)}</span><span class="text-xs text-muted-foreground">places · {r.countries} {r.countries === 1 ? "country" : "countries"}</span></div>
              <Progress class="mt-3" value={r.pct} /><div class="mt-1 text-xs text-muted-foreground tabular-nums">{r.pct}% visited · {compact(r.to_go)} to go</div>
            </button>
          )}</For>
          <Link to="/best" search={{ view: "leaderboard", scope: "world" } as any} class="group hero rounded-xl p-4 text-white transition hover:ring-2 hover:ring-sky">
            <div class="flex items-center gap-2 text-sm font-semibold"><Globe2 class="h-4 w-4 text-sky" />Best of the World<ChevronRight class="ml-auto h-4 w-4 text-white/60 transition group-hover:translate-x-0.5" /></div>
            <div class="mt-2 flex items-baseline gap-2"><span class="text-2xl font-bold tabular-nums">{s().world.size}</span><span class="text-xs text-white/70">best-scoring places anywhere</span></div>
            <div class="mt-3 text-xs text-white/70">{s().world.list?.list_id ? <>Public list · {n(s().world.list.item_count ?? 0)} published</> : "Public list pending"}</div>
          </Link>
          <Link to="/best" search={{ view: "leaderboard", scope: "saved" } as any} class="group rounded-xl bg-navy p-4 text-white transition hover:ring-2 hover:ring-primary">
            <div class="flex items-center gap-2 text-sm font-semibold"><Trophy class="h-4 w-4 text-sky" />Best of my saved<ChevronRight class="ml-auto h-4 w-4 text-white/60 transition group-hover:translate-x-0.5" /></div>
            <div class="mt-2 flex items-baseline gap-2"><span class="text-2xl font-bold tabular-nums">{compact(s().top.places)}</span><span class="text-xs text-white/70">saved · ★{s().top.min_rating}+</span></div>
            <div class="mt-3 text-xs text-white/70">{s().top.list ? <>Public list · {n(s().top.list.item_count ?? 0)} places</> : "Public list pending"}</div>
          </Link>
        </div>
      </Show>

      {/* macro-regions (country level) */}
      <Show when={(level() === "country" || (level() === "state" && search().macro)) && p()?.macros?.length}>
        <div class="mb-6 flex flex-wrap gap-1.5">
          <button class={cn("rounded-full px-3 py-1.5 text-xs", !search().macro ? "vibrant text-white" : "bg-muted text-muted-foreground hover:text-foreground")}
            onClick={() => go({ cc: search().cc }, true)}>All of {country()?.country}</button>
          <For each={p()!.macros}>{(m: any) => <button class={cn("rounded-full px-3 py-1.5 text-xs", search().macro === m.macro ? "vibrant text-white" : "bg-muted text-muted-foreground hover:text-foreground")}
            onClick={() => go({ cc: search().cc, macro: search().macro === m.macro ? "" : m.macro }, true)}>{m.macro} <span class="opacity-60 tabular-nums">{m.places} · {m.pct}%</span></button>}</For>
        </div>
      </Show>

      <TopCards rows={ranked()} title={`Top 10 in ${title()}`} />

      <Card class="mb-6">
        <CardHeader title={<span class="flex items-center gap-2"><Globe2 class="h-4 w-4 text-primary" />Map</span>}
          subtitle="Green = visited · blue = to go · numbered pins = top 10 in view · pan or zoom to scope the table" />
        <CardContent>
          <Show when={p()} fallback={<Skeleton class="h-[460px]" />}>
            <MapView data={geo() as any} mode="places" height={460} onBounds={setBounds} ranked />
          </Show>
          {/* place-type filter chips */}
          <Show when={p()?.groups.length}>
            <div class="mt-3 flex flex-wrap gap-1.5">
              <button class={cn("rounded-full px-3 py-1 text-xs", !search().group ? "vibrant text-white" : "bg-muted text-muted-foreground hover:text-foreground")} onClick={() => go({ group: "" })}>All types</button>
              <For each={p()!.groups}>{(g: any) => <button class={cn("rounded-full px-3 py-1 text-xs", search().group === g[0] ? "vibrant text-white" : "bg-muted text-muted-foreground hover:text-foreground")} onClick={() => go({ group: search().group === g[0] ? "" : g[0] })}>{g[0]} <span class="opacity-60 tabular-nums">{g[1]}</span></button>}</For>
              <span class="mx-1 w-px self-stretch bg-border" />
              <For each={["To go", "Visited"]}>{(st) => <button class={cn("rounded-full px-3 py-1 text-xs", search().status === st ? "bg-foreground text-background" : "bg-muted text-muted-foreground hover:text-foreground")} onClick={() => go({ status: search().status === st ? "" : st })}>{st}</button>}</For>
            </div>
          </Show>
        </CardContent>
      </Card>

      <Card>
        <CardContent class="pt-5">
          <Tabs value={curTab()} onChange={setTab} items={[
            ...(level() === "world" || level() === "region" ? [{ value: "countries", label: <>Countries <span class="opacity-60">{scopeCountries().length}</span></>, content: () => (
              <DataTable data={scopeCountries()} columns={countryCols} maxHeight={640} initialSort={[{ id: "places", desc: true }]}
                onRowClick={(r: any) => go({ cc: r.cc }, true)} />) }] : []),
            ...(level() === "country" && hasStates() ? [{ value: "states", label: <>States <span class="opacity-60">{p()?.states.length ?? 0}</span></>, content: () => (
              <DataTable data={p()?.states ?? []} columns={stateCols} maxHeight={640} initialSort={[{ id: "places", desc: true }]}
                onRowClick={(r: any) => go({ cc: search().cc, macro: search().macro, state: r.state }, true)} />) }] : []),
            ...(level() === "state" && hasProvinces() ? [{ value: "provinces", label: <>Provinces / counties <span class="opacity-60">{p()?.provinces.length ?? 0}</span></>, content: () => (
              <DataTable data={p()?.provinces ?? []} columns={provinceCols} maxHeight={640} initialSort={[{ id: "places", desc: true }]}
                onRowClick={(r: any) => go({ province: r.province, city: "" })} />) }] : []),
            ...(level() === "country" || level() === "state" || level() === "province" ? [{ value: "cities", label: <>Cities <span class="opacity-60">{p()?.cities.length ?? 0}</span></>, content: () => (
              <DataTable data={p()?.cities ?? []} columns={cityCols} maxHeight={640} onRowClick={(r: any) => go({ city: r.city === "—" ? "" : r.city })} />) }] : []),
            { value: "places", label: <>Places in view <span class="opacity-60">{n(inView().length)}</span></>, content: () => (
              <>
                <p class="mb-3 text-xs text-muted-foreground tabular-nums">{n(inView().length)} of {n(p()?.total ?? 0)} in view · {n(inView().filter((r: any) => r.Status === "Visited").length)} visited · {n(inView().filter((r: any) => r.Status !== "Visited").length)} to go
                  <Show when={country()?.lists?.length}> · <For each={country().lists}>{(l: any) => <a href={l.url} target="_blank" rel="noopener" class="ml-1 inline-flex items-center gap-0.5 text-primary hover:underline">{l.name}<ExternalLink class="h-3 w-3" /></a>}</For></Show></p>
                <DataTable data={inView()} columns={placeCols} maxHeight={720} />
              </>) },
          ]} />
        </CardContent>
      </Card>
    </Show>
  );
}
