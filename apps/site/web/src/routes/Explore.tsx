import { GmapsLink } from "~/components/GmapsLink";
import { useQuery } from "@tanstack/solid-query";
import { nearOf } from "~/lib/fsq";
import { ExploreLink } from "~/components/FsqLink";
import { venueUrl } from "~/lib/fsq";
import { Link } from "@tanstack/solid-router";
import { createMemo, createSignal, For, Show } from "solid-js";
import { Crosshair, Flame, Layers, MapPinned, Sparkles, Star } from "@lucide/solid";
import { get, getGeo } from "~/lib/api";
import { compact, n, pct, PALETTE, REGION_COLORS , RAMPS } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Badge } from "~/components/ui/badge";
import { Progress } from "~/components/ui/progress";
import { Select } from "~/components/ui/input";
import { Skeleton } from "~/components/ui/skeleton";
import { PageHeader, Stat } from "~/components/Stat";
import { MapView, inBounds, type Bounds, type Heat } from "~/components/MapView";
import { DataTable, type Col } from "~/components/DataTable";

type Mode = "togo" | "best" | "been";
const MODES: { id: Mode; label: string; hint: string; colors: string[] }[] = [
  { id: "togo", label: "Left to see", hint: "Saved places you haven't been to, weighted by favorites score", colors: RAMPS.togo },
  { id: "best", label: "Best places", hint: "Every saved place weighted by its favorites score — where the best places cluster", colors: RAMPS.best },
  { id: "been", label: "Been there", hint: "Your checkins, weighted by visits", colors: RAMPS.been },
];

export default function Explore() {
  const saved = useQuery(() => ({ queryKey: ["places-geo", "saved"], queryFn: () => get("/api/v1/places/geo", { scope: "saved" }), staleTime: 300_000 }));
  const [mode, setMode] = createSignal<Mode>("togo");
  const been = useQuery(() => ({ queryKey: ["checkins-geo", "world"], queryFn: () => getGeo("/api/v1/checkins/geo", { limit: 80000 }),
    enabled: mode() === "been", staleTime: 300_000 }));
  const hot = useQuery(() => ({ queryKey: ["hotspots"], queryFn: () => get("/api/v1/explore/hotspots") }));
  const [points, setPoints] = createSignal(true);
  const [bounds, setBounds] = createSignal<Bounds | null>(null);
  const [status, setStatus] = createSignal<"" | "togo" | "visited">("togo");
  const [group, setGroup] = createSignal("");
  const [fly, setFly] = createSignal<{ lng: number; lat: number; zoom?: number; key?: unknown }>();

  const feats = () => (saved.data?.features ?? []) as any[];
  // empty because your saves are still downloading: say so instead of showing zeros
  const lists = useQuery(() => ({ queryKey: ["lists", undefined], queryFn: () => get("/api/v1/lists"), enabled: saved.isSuccess && !feats().length }));
  const heat = createMemo<Heat>(() => {
    const m = MODES.find((x) => x.id === mode())!;
    if (mode() === "been") return { data: been.data, weight: ["interpolate", ["linear"], ["get", "n"], 1, 0.3, 20, 1, 200, 2], colors: m.colors, radius: 12 };
    const fc = { type: "FeatureCollection", features: mode() === "togo" ? feats().filter((f) => !f.properties.visited) : feats() } as any;
    return { data: fc, weight: ["interpolate", ["linear"], ["get", "w"], 0, 0, 2, 0.4, 10, 1, 30, 1.6], colors: m.colors, radius: 16 };
  });
  // everything below follows the map: only places inside the visible area
  const visible = createMemo(() => {
    const b = bounds();
    return b ? feats().filter((f) => inBounds(f.geometry.coordinates[0], f.geometry.coordinates[1], b)) : feats();
  });
  const stats = createMemo(() => {
    const v = visible();
    const visited = v.filter((f) => f.properties.visited).length;
    const togoTop = v.filter((f) => !f.properties.visited && f.properties.top).length;
    const groups = new Map<string, { total: number; togo: number }>();
    const countries = new Set<string>();
    for (const f of v) {
      const g = groups.get(f.properties.group) ?? { total: 0, togo: 0 };
      g.total++; if (!f.properties.visited) g.togo++;
      groups.set(f.properties.group, g);
      if (f.properties.cc) countries.add(f.properties.cc);
    }
    return { total: v.length, visited, togo: v.length - visited, togoTop, countries: countries.size,
      groups: [...groups.entries()].sort((a, b) => b[1].total - a[1].total) };
  });
  const rows = createMemo(() => visible().map((f) => ({ ...f.properties, lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }))
    .filter((r) => (!status() || (status() === "visited" ? r.visited : !r.visited)) && (!group() || r.group === group()))
    .sort((a, b) => b.w - a.w));
  const hotInView = createMemo(() => {
    const b = bounds();
    const list = hot.data?.cities ?? [];
    return (b ? list.filter((h: any) => inBounds(h.lng, h.lat, b)) : list).slice(0, 12);
  });

  const cols: Col[] = [
    { accessorKey: "name", header: "Place", cell: (c) => <div><GmapsLink id={c.row.original.id} name={c.row.original.name} class="mr-1 align-[-2px]" /><a href={venueUrl(c.row.original.id)} target="_blank" rel="noopener" class="font-medium hover:text-primary" onClick={(e) => e.stopPropagation()}>{c.getValue()}</a>
      <div class="text-xs text-muted-foreground">{c.row.original.category} · {c.row.original.group}</div></div> },
    { accessorKey: "city", header: "Where", cell: (c) => <div>{c.getValue()}<div class="text-xs text-muted-foreground">{c.row.original.country}</div></div> },
    { accessorKey: "rating", header: "Rating", cell: (c) => c.getValue() ? <span class="inline-flex items-center gap-1 font-semibold"><Star class="h-3.5 w-3.5 fill-primary text-primary" />{c.getValue()}</span> : "—" },
    { accessorKey: "ratings", header: "Ratings", cell: (c) => compact(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "w", header: "Score", cell: (c) => <span class="tabular-nums text-muted-foreground">{c.getValue()}</span>, meta: { class: "text-right" } },
    { accessorKey: "visited", header: "Status", cell: (c) => c.getValue() ? <Badge variant="ok">visited</Badge> : <Badge>to go</Badge> },
  ];

  return (
    <>
      <PageHeader title={<>Explore <span class="vibrant-text">the world</span></>}
        subtitle="Every place you've saved and been, on one map. Pan, zoom or tap a cluster: the hotspots, stats and table follow what you see." />
      <Show when={saved.isSuccess && !feats().length}>
        <Card class="mb-6 border-primary/30 bg-primary/5 p-4 text-sm">
          <b>Your saved and liked places are still downloading.</b>{" "}
          <Show when={lists.data?.sync} fallback="Explore fills in as soon as they arrive.">{(s) => <>
            {Number(s().pending) + Number(s().running) > 0 ? `${s().pending} list pages queued` : "Nothing queued — re-index from Lists"}
            {s().last_error && /rate limited/.test(s().last_error) ? ` · Foursquare's hourly limit: ${s().last_error.replace(/^rate limited on \w+ /, "")}` : ""}
            . <a href="/lists" class="text-primary underline">See list sync</a></>}</Show>
        </Card>
      </Show>
      <Card class="mb-6 overflow-hidden">
        <div class="flex flex-wrap items-center gap-3 border-b px-5 py-3">
          <div class="flex rounded-full bg-muted p-1">
            <For each={MODES}>{(m) => (
              <button class={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${mode() === m.id ? "vibrant text-primary-foreground shadow" : "text-muted-foreground hover:text-foreground"}`}
                onClick={() => setMode(m.id)}>{m.id === "togo" ? <Sparkles class="h-3.5 w-3.5" /> : m.id === "best" ? <Star class="h-3.5 w-3.5" /> : <Flame class="h-3.5 w-3.5" />}{m.label}</button>)}</For>
          </div>
          <span class="text-xs text-muted-foreground">{MODES.find((m) => m.id === mode())!.hint}</span>
          <div class="ml-auto flex items-center gap-2">
            <button class={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs ${points() ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`} onClick={() => setPoints(!points())}>
              <Layers class="h-3.5 w-3.5" />{points() ? "Pins on" : "Pins off"}</button>
            <button class="flex items-center gap-1.5 rounded-full bg-muted px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground"
              onClick={() => setFly({ lng: 10, lat: 30, zoom: 1.3, key: Math.random() })}><Crosshair class="h-3.5 w-3.5" />World</button>
            <Show when={bounds() && bounds()!.e - bounds()!.w < 20}>
              <ExploreLink ll={[(bounds()!.s + bounds()!.n) / 2, (bounds()!.w + bounds()!.e) / 2]} label="Explore this area on Foursquare" /></Show>
          </div>
        </div>
        <Show when={saved.data} fallback={<Skeleton class="h-[min(510px,62vh)] rounded-none" />}>
          <MapView data={saved.data} mode="places" heat={heat()} showPoints={points()} height={510} fitOnData={false}
            onBounds={setBounds} flyTo={fly()} />
        </Show>
        <div class="flex flex-wrap items-center gap-4 border-t px-5 py-2.5 text-xs text-muted-foreground">
          <span class="flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-full bg-ok" />visited</span>
          <span class="flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-full bg-primary" />to go</span>
          <span>bigger pin = top place</span>
          <span class="flex items-center gap-1.5">heat: <span class="h-2.5 w-24 rounded-full" style={{ background: `linear-gradient(90deg, ${MODES.find((m) => m.id === mode())!.colors.join(",")})` }} /></span>
        </div>
      </Card>

      <div class="mb-6 grid grid-cols-2 gap-4 md:grid-cols-5">
        <Stat big label="Saved in view" value={n(stats().total)} icon={<MapPinned class="h-3.5 w-3.5" />} hint={`${stats().countries} countries`} />
        <Stat big label="Visited" value={n(stats().visited)} hint={`${pct(stats().visited, stats().total)}% done`} />
        <Stat big label="Left to see" value={n(stats().togo)} />
        <Stat big label="Top places left" value={n(stats().togoTop)} hint="top favorites, not yet visited" />
        <Stat label="Progress" value={`${pct(stats().visited, stats().total)}%`} hint={<Progress value={pct(stats().visited, stats().total)} tone="ok" class="mt-2" />} />
      </div>

      <div class="grid gap-4 lg:grid-cols-3">
        <Card class="lg:col-span-1"><CardHeader title="Where to go next" subtitle="Cities in view ranked by the quality of what's left — click to fly there" />
          <CardContent class="space-y-2">
            <For each={hotInView()} fallback={<p class="text-sm text-muted-foreground">Nothing left to see here — zoom out!</p>}>{(h: any, i) => (
              <button class="group flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition hover:border-primary/40 hover:bg-muted/50"
                onClick={() => setFly({ lng: h.lng, lat: h.lat, zoom: 11.5, key: h.city + h.cc })}>
                <span class="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-xs font-bold text-white" style={{ background: REGION_COLORS[h.region] ?? REGION_COLORS.Unknown }}>{i() + 1}</span>
                <div class="min-w-0 flex-1"><div class="truncate text-sm font-medium group-hover:text-primary">{h.city}</div>
                  <div class="truncate text-[11px] text-muted-foreground">{h.country} · {h.to_go} to go · {h.top_to_go} top · {h.done_pct}% done</div></div>
                <div class="text-right"><div class="text-sm font-semibold tabular-nums">{Math.round(h.score)}</div><div class="text-[10px] text-muted-foreground">score</div></div>
                <ExploreLink compact near={nearOf(h.city, h.country)} label="" />
              </button>)}</For>
          </CardContent></Card>
        <Card class="lg:col-span-2"><CardHeader title="What's in view, by type" subtitle="Saved vs left to see for the visible area" />
          <CardContent class="space-y-3">
            <For each={stats().groups}>{([g, d], i) => (
              <button class={`block w-full text-left ${group() && group() !== g ? "opacity-40" : ""}`} onClick={() => setGroup(group() === g ? "" : g)}>
                <div class="mb-1 flex justify-between text-sm"><span class="font-medium">{g}</span><span class="text-xs text-muted-foreground tabular-nums">{n(d.togo)} to go of {n(d.total)}</span></div>
                <div class="flex h-2.5 overflow-hidden rounded-full bg-muted">
                  <div style={{ width: `${pct(d.total - d.togo, stats().groups[0]?.[1].total || 1)}%`, background: "var(--ok)" }} />
                  <div style={{ width: `${pct(d.togo, stats().groups[0]?.[1].total || 1)}%`, background: PALETTE[i() % PALETTE.length] }} />
                </div>
              </button>)}</For>
          </CardContent></Card>
      </div>

      <SavedProgress />

      <Discover onFly={(lng, lat) => setFly({ lng, lat, zoom: 12.5, key: `${lng},${lat}` })} />

      <Card class="mt-6"><CardHeader title="Places in view" subtitle="Sorted by favorites score. Click a row to fly to it." />
        <CardContent>
          <DataTable data={rows()} columns={cols} maxHeight={640} onRowClick={(r: any) => setFly({ lng: r.lng, lat: r.lat, zoom: 15, key: r.id })}
            toolbar={<>
              <Select value={status()} placeholder="All" onChange={(v) => setStatus(v as any)} class="w-36"
                options={[{ value: "togo", label: "Left to see" }, { value: "visited", label: "Visited" }]} />
              <Select value={group()} placeholder="All types" onChange={setGroup} class="w-48"
                options={stats().groups.map(([g, d]) => ({ value: g, label: `${g} (${n(d.total)})` }))} />
            </>} />
        </CardContent></Card>
    </>
  );
}

const WHY: Record<string, string> = { hotspot: "saved hotspot", recent: "recent travel", community: "community favourite", home: "home" };

/** Discovery: the best-rated places around your cities (Foursquare Places search in rating order, free tier). */
function Discover(props: { onFly: (lng: number, lat: number) => void }) {
  const q = useQuery(() => ({ queryKey: ["discover"], queryFn: () => get("/api/v1/discover"), staleTime: 600_000 }));
  const [city, setCity] = createSignal("");
  const [hideBeen, setHideBeen] = createSignal(true);
  const cur = () => (q.data?.cities ?? []).find((c: any) => c.id === city()) ?? q.data?.cities?.[0];
  const places = () => (cur()?.places ?? []).filter((p: any) => !hideBeen() || !p.visited);
  return (
    <Show when={q.data && (q.data.cities.length || q.data.budget.enabled)}>
      <Card class="mt-6"><CardHeader title={<span class="flex items-center gap-2"><Sparkles class="h-4 w-4 text-primary" />Discover: best rated around your cities</span>}
          subtitle={<>Foursquare's own rating order within 15 km · each city is looked up once and shared{q.data!.budget.enabled ? "" : " · new cities paused (paid lookups are off)"}</>}
          action={<label class="flex items-center gap-1.5 text-xs text-muted-foreground"><input type="checkbox" checked={hideBeen()} onChange={(e) => setHideBeen(e.currentTarget.checked)} />Hide visited</label>} />
        <CardContent>
          <Show when={q.data!.cities.length} fallback={<p class="text-sm text-muted-foreground">Discovery runs after your lists finish syncing — check back soon.</p>}>
            <div class="mb-4 flex flex-wrap gap-1.5">
              <For each={q.data!.cities}>{(c: any) => (
                <button onClick={() => setCity(c.id)} title={WHY[c.why] ?? ""}
                  class={`rounded-full px-3 py-1 text-xs ring-1 ring-border ${cur()?.id === c.id ? "vibrant text-primary-foreground ring-0" : "hover:bg-muted"}`}>
                  {c.name} <span class="opacity-60">{c.places.length - c.visited}</span></button>)}</For>
            </div>
            <Show when={cur()}>{(c) => <p class="mb-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">{c().name}, {c().country} · picked from your {WHY[c().why] ?? c().why} ·
              {" "}{c().visited} of {c().places.length} visited · {c().saved} saved <ExploreLink compact near={`${c().name}, ${c().country}`} /></p>}</Show>
            <ol class="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
              <For each={places()} fallback={<li class="text-sm text-muted-foreground">You've been to all of them here.</li>}>{(p: any) => (
                <li class="flex items-center gap-3 rounded-xl border p-2.5">
                  <span class={`grid h-7 w-7 shrink-0 place-items-center rounded-lg text-xs font-bold ${p.rank <= 10 ? "vibrant text-primary-foreground" : "bg-muted text-muted-foreground"}`}>{p.rank}</span>
                  <button class="min-w-0 flex-1 text-left" onClick={() => props.onFly(p.lng, p.lat)}>
                    <div class="truncate text-sm font-medium hover:text-primary">{p.name}</div>
                    <div class="truncate text-[11px] text-muted-foreground">{p.category ?? "Place"}</div></button>
                  {p.visited ? <Badge variant="ok">been</Badge> : p.saved ? <Badge>saved</Badge> : null}
                  <a href={venueUrl(p.id)} target="_blank" rel="noopener" class="text-xs text-muted-foreground hover:text-primary" aria-label={`${p.name} on Foursquare`}>↗</a>
                </li>)}</For>
            </ol>
          </Show>
        </CardContent></Card>
    </Show>
  );
}

/** Everything you saved or liked: done vs left, by region, country and type (formerly the Saved places page). */
function SavedProgress() {
  const q = useQuery(() => ({ queryKey: ["places"], queryFn: () => get("/api/v1/places") }));
  const [by, setBy] = createSignal<"countries" | "regions" | "groups">("countries");
  const cols: Col[] = [
    { accessorKey: "name", header: "", cell: (c) => by() === "countries"
      ? <Link to="/checkins" search={{ cc: c.row.original.key } as any} class="font-medium hover:text-primary">{c.getValue()}</Link>
      : <span class="flex items-center gap-2 font-medium"><Show when={by() === "regions"}><span class="h-2.5 w-2.5 rounded-full" style={{ background: REGION_COLORS[c.row.original.key] }} /></Show>{c.getValue()}</span> },
    { accessorKey: "total", header: "Saved", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "visited", header: "Visited", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { id: "togo", header: "To go", accessorFn: (r) => r.total - r.visited, cell: (c) => <span class="text-primary">{n(c.getValue())}</span>, meta: { class: "text-right tabular-nums" } },
    { accessorKey: "top", header: "Top", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { id: "done", header: "Done", accessorFn: (r) => pct(r.visited, r.total), cell: (c) => <div class="flex items-center gap-2"><Progress value={c.getValue()} tone="ok" class="w-24" /><span class="text-xs text-muted-foreground tabular-nums">{c.getValue()}%</span></div> },
  ];
  return (
    <Show when={q.data?.total}>
      <Card class="mt-6"><CardHeader title={`Saved & liked · ${n(q.data.visited)} of ${n(q.data.total)} visited (${pct(q.data.visited, q.data.total)}%)`}
          subtitle="Your whole list, not just the map view"
          action={<div class="flex rounded-full bg-muted p-1 text-xs">
            <For each={[["countries", "Countries"], ["regions", "Regions"], ["groups", "Types"]] as const}>{([k, l]) =>
              <button class={`rounded-full px-3 py-1 ${by() === k ? "bg-card font-medium shadow-sm" : "text-muted-foreground"}`} onClick={() => setBy(k)}>{l}</button>}</For></div>} />
        <CardContent><DataTable data={q.data[by()]} columns={cols} maxHeight={480} /></CardContent></Card>
    </Show>
  );
}
