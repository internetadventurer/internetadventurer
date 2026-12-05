/**
 * The signed-in home: Your atlas first (its own small request), then the dashboard sections. Loaded only for members
 * (routes/Overview.tsx); the heavy sections fetch their data when they come near the screen.
 */
import { GmapsLink } from "~/components/GmapsLink";
import { Flag } from "~/components/Flag";
import { useQuery } from "@tanstack/solid-query";
import { venueUrl } from "~/lib/fsq";
import { StoryTeaser } from "~/components/StoryTeaser";
import { MyHomes } from "~/components/Homes";
import { Link, useNavigate } from "@tanstack/solid-router";
import { createSignal, For, Show } from "solid-js";
import { CalendarDays, Clock, Compass, Flame, MapPin, Plane, Star } from "@lucide/solid";
import { get } from "~/lib/api";
import { compact, date, n, pct, series, regionColor, ramp, brand } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Skeleton } from "~/components/ui/skeleton";
import { Tabs } from "~/components/ui/tabs";
import { ChartJS } from "~/components/ChartJS";
import { CalendarHeatmap } from "~/components/CalendarHeatmap";
import { Punchcard } from "~/components/Punchcard";
import { RegionLegend, Treemap } from "~/components/Treemap";
import { type Col } from "~/components/DataTable";
import { MapView } from "~/components/MapView";
import { Headline } from "~/components/Headline";
import { useSession } from "~/lib/session";
import { YourAtlas } from "~/components/YourAtlas";
import { PlayStrip } from "./Overview";
import { NearView } from "~/components/NearView";
import { TopList } from "~/components/TopList";

const venueLink = (id: string, name: string) => <span><Link to="/checkins" search={{ venue: id }} class="font-medium hover:text-sky-ink">{name}</Link>
  <a href={venueUrl(id)} target="_blank" rel="noopener" class="ml-1 text-xs text-muted hover:text-sky-ink" title="Open on Foursquare">↗</a>
  <GmapsLink id={id} class="ml-1 align-[-2px]" /></span>;

export default function Dashboard() {
  const ses = useSession();
  const q = useQuery(() => ({ queryKey: ["overview"], queryFn: () => get("/api/v1/overview") }));
  const navigate = useNavigate();
  const s = () => q.data?.stats;
  const g = () => q.data?.graphs;
  const t = () => s()?.totals ?? {};
  const go = (search: Record<string, string>) => navigate({ to: "/checkins", search });

  // one axis per chart: two measures of different scale are two charts on a shared x, never a second y-axis
  const years = () => s().years.map((r: any) => r.y);
  const pickYear = (_: any, els: any[]) => els.length && go({ year: s().years[els[0].index].y });
  const yearsCfg = () => ({
    type: "bar" as const,
    data: { labels: years(), datasets: [{ label: "Checkins", data: s().years.map((r: any) => r.n), borderRadius: 4, backgroundColor: brand("chart-1") }] },
    options: { plugins: { legend: { display: false } }, scales: { y: { grid: { display: false }, beginAtZero: true }, x: { grid: { display: false } } }, onClick: pickYear },
  });
  const countriesCfg = () => ({
    type: "line" as const,
    data: { labels: years(), datasets: [
      { label: "Countries visited", data: s().years.map((r: any) => r.countries), borderColor: brand("chart-3"), backgroundColor: brand("chart-3"), tension: 0.35, pointRadius: 3, borderWidth: 2 },
      { label: "New countries", data: s().years.map((r: any) => r.new_countries), borderColor: brand("chart-2"), backgroundColor: brand("chart-2"), tension: 0.35, pointRadius: 3, borderWidth: 2, borderDash: [4, 4] },
    ] },
    options: { interaction: { mode: "index" as const, intersect: false }, scales: { y: { grid: { display: false }, beginAtZero: true }, x: { grid: { display: false } } }, onClick: pickYear },
  });
  const cumCfg = (label: string, key: string, step: Parameters<typeof brand>[0]) => () => {
    const c = g().cumulative;
    const every = Math.max(1, Math.floor(c.months.length / 400));
    const idx = c.months.map((_: string, i: number) => i).filter((i: number) => i % every === 0 || i === c.months.length - 1);
    const color = brand(step);
    return {
      type: "line" as const,
      data: { labels: idx.map((i: number) => c.months[i]),
        datasets: [{ label, data: idx.map((i: number) => c[key][i]), borderColor: color, backgroundColor: color + "22", fill: true, tension: 0.3, pointRadius: 0, borderWidth: 2 }] },
      options: { interaction: { mode: "index" as const, intersect: false }, plugins: { legend: { display: false } },
        scales: { x: { ticks: { maxTicksLimit: 6 }, grid: { display: false } }, y: { grid: { display: false }, beginAtZero: true, ticks: { maxTicksLimit: 3 } } } },
    };
  };
  const distCfg = () => ({
    type: "bar" as const,
    data: { labels: g().distance.per_year.map((r: any) => r.y),
      datasets: [{ label: "km travelled", data: g().distance.per_year.map((r: any) => r.km), borderRadius: 8,
        backgroundColor: brand("chart-1") }] },
    options: { plugins: { legend: { display: false } }, scales: { x: { grid: { display: false } }, y: { grid: { display: false }, ticks: { callback: (v: any) => compact(v) } } } },
  });
  const donutCfg = (items: [string, number][], colors: (k: string, i: number) => string) => ({
    type: "doughnut" as const,
    data: { labels: items.map((x) => x[0]), datasets: [{ data: items.map((x) => x[1]), backgroundColor: items.map((x, i) => colors(x[0], i)), borderWidth: 0, spacing: 2 }] },
    options: { cutout: "68%", plugins: { legend: { position: "right" as const } } },
  });

  const countryCols: Col[] = [
    { header: "#", cell: (c) => <span class="text-muted">{c.row.index + 1}</span>, meta: { class: "w-8" } },
    { accessorKey: "name", header: "Country", cell: (c) => <Link to="/checkins" search={{ cc: c.row.original.cc }} class="inline-flex items-center gap-2 font-medium hover:text-sky-ink"><Flag cc={c.row.original.cc} />{c.getValue()}</Link> },
    { accessorKey: "n", header: "Checkins", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "venues", header: "Places", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "cities", header: "Cities", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
  ];
  const cityCols: Col[] = [
    { header: "#", cell: (c) => <span class="text-muted">{c.row.index + 1}</span>, meta: { class: "w-8" } },
    { accessorKey: "city", header: "City", cell: (c) => <Link to="/checkins" search={{ cc: c.row.original.cc, state: c.row.original.state || "(none)", city: c.getValue() }} class="inline-flex items-center gap-2 font-medium hover:text-sky-ink"><Flag cc={c.row.original.cc} />{c.getValue()}</Link> },
    { accessorKey: "country", header: "Country", cell: (c) => <span class="text-muted">{c.getValue()}</span> },
    { accessorKey: "n", header: "Checkins", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "venues", header: "Places", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
  ];
  const venueCols: Col[] = [
    { header: "#", cell: (c) => <span class="text-muted">{c.row.index + 1}</span>, meta: { class: "w-8" } },
    { accessorKey: "name", header: "Place", cell: (c) => <div>{venueLink(c.row.original.id, c.getValue())}<div class="text-xs text-muted">{c.row.original.category} · {c.row.original.city}, {c.row.original.country}</div></div> },
    { id: "span", header: "Years", accessorFn: (r) => `${date(r.first, 4)}–${date(r.last, 4)}`, meta: { class: "text-muted tabular-nums" } },
    { accessorKey: "n", header: "Checkins", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums font-semibold" } },
  ];
  const catCols: Col[] = [
    { header: "#", cell: (c) => <span class="text-muted">{c.row.index + 1}</span>, meta: { class: "w-8" } },
    { accessorKey: "category", header: "Category", cell: (c) => <Link to="/checkins" search={{ category: c.getValue() }} class="font-medium hover:text-sky-ink">{c.getValue()}</Link> },
    { accessorKey: "n", header: "Checkins", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "venues", header: "Places", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
  ];
  const chainCols: Col[] = [
    { header: "#", cell: (c) => <span class="text-muted">{c.row.index + 1}</span>, meta: { class: "w-8" } },
    { accessorKey: "name", header: "Chain", cell: (c) => <Link to="/checkins" search={{ chain: c.getValue() }} class="font-medium hover:text-sky-ink">{c.getValue()}</Link> },
    { accessorKey: "locations", header: "Locations", meta: { class: "text-right tabular-nums" } },
    { accessorKey: "countries", header: "Countries", meta: { class: "text-right tabular-nums" } },
    { accessorKey: "n", header: "Checkins", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
  ];

  return (
    <>
    <YourAtlas />
    <Show when={s() && g()} fallback={<div class="grid gap-4 md:grid-cols-4"><For each={Array(8)}>{() => <Skeleton class="h-28" />}</For></div>}>
      <JumpBackIn />
      <Show when={t().checkins} fallback={<Card class="p-10 text-center"><p class="text-lg font-semibold">No checkins yet</p><p class="text-muted">Your first sync is running; follow it on your <Link to="/account" class="text-sky-ink">Account</Link> page.</p></Card>}>
        <Show when={q.data?.headline?.reach}><Headline h={q.data.headline} name={ses.data?.user?.name} hero={false} /></Show>
        <MyHomes class="mt-6" />
        <NearView minHeight={420} testid="play-strip-slot"><PlayStrip /></NearView>

        <Card><CardHeader title="Every day, every year" subtitle="Daily checkins (local time). Pick a year; click a day to explore that year." />
          <CardContent><CalendarHeatmap data={g().calendar} onDay={(d) => go({ year: d.slice(0, 4) })} /></CardContent></Card>

        <div class="mt-6 grid gap-4 lg:grid-cols-3">
          <Card class="lg:col-span-2"><CardHeader title="Your weekly rhythm" subtitle={`Weekday × hour, local time — busiest on ${s().peak_dow}s around ${String(s().peak_hour).padStart(2, "0")}:00`} />
            <CardContent><Punchcard data={g().punchcard} /></CardContent></Card>
          <Card><CardHeader title="Distance travelled" subtitle="Great-circle distance between consecutive checkins" />
            <CardContent>
              <div class="flex items-baseline gap-2"><span class="text-beacon-ink text-4xl font-bold tabular-nums">{compact(g().distance.total_km)}</span><span class="text-muted">km</span></div>
              <div class="mt-1 text-sm text-muted"><Plane class="mr-1 inline h-3.5 w-3.5" />{g().distance.earth_laps}× around the Earth</div>
              <ChartJS config={distCfg} height={150} class="mt-3" />
              <Show when={g().distance.longest_hop}>{(h) => <p class="mt-3 text-xs text-muted">Longest hop: <b class="text-ink">{n(h().km)} km</b>, {h().from} → {h().to} ({h().date})</p>}</Show>
            </CardContent></Card>
        </div>

        <div class="mt-6 grid gap-4 lg:grid-cols-3">
          <Card class="lg:col-span-2"><CardHeader title="Year by year" subtitle="Click a year to drill in." />
            <CardContent>
              <p class="text-sm font-medium">Checkins</p>
              <ChartJS config={yearsCfg} height={160} />
              <p class="mt-4 text-sm font-medium">Countries visited, and new ones</p>
              <ChartJS config={countriesCfg} height={150} />
            </CardContent></Card>
          <Card><CardHeader title="Always discovering" subtitle="Running totals, month by month" />
            <CardContent>
              <p class="text-sm font-medium">Unique places</p>
              <ChartJS config={cumCfg("Unique places", "places", "chart-1")} height={90} />
              <p class="mt-3 text-sm font-medium">Cities</p>
              <ChartJS config={cumCfg("Cities", "cities", "chart-2")} height={90} />
              <p class="mt-3 text-sm font-medium">Countries</p>
              <ChartJS config={cumCfg("Countries", "countries", "chart-3")} height={90} />
            </CardContent></Card>
        </div>

        <NearView minHeight={520}><LeftToSee /></NearView>

        <Card class="mt-6"><CardHeader title="Where you've been" subtitle="Countries sized by checkins, colored by region — click one to explore it" action={<RegionLegend />} />
          <CardContent><Treemap items={g().treemap} onPick={(cc) => go({ cc })} height={460} /></CardContent></Card>

        <div class="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <Card><CardHeader title="By region" /><CardContent><ChartJS height={240} config={() => donutCfg(s().regions, (k) => regionColor(k))} /></CardContent></Card>
          <Card><CardHeader title="By place type" /><CardContent><ChartJS height={220} config={() => donutCfg(s().groups, (_, i) => series(i))} /></CardContent></Card>
          <Card><CardHeader title="Records & edges" />
            <CardContent class="space-y-2.5 text-sm">
              <div class="flex gap-2"><Flame class="mt-0.5 h-4 w-4 text-sky-ink" /><div><b>{n(s().streak.days)}-day streak</b><div class="text-xs text-muted">{s().streak.start} → {s().streak.end}</div></div></div>
              <div class="flex gap-2"><CalendarDays class="mt-0.5 h-4 w-4 text-sky-ink" /><div><b>Busiest year {s().busiest_year.y}</b><div class="text-xs text-muted">{n(s().busiest_year.n)} checkins · busiest month {s().busiest_month.m}</div></div></div>
              <div class="flex gap-2"><Clock class="mt-0.5 h-4 w-4 text-sky-ink" /><div><b>{n(s().repeat.once)} one-time places</b><div class="text-xs text-muted">{pct(s().repeat.once, t().venues)}% of all places, visited exactly once</div></div></div>
              <Show when={g().home}>{(h) => <div class="flex gap-2"><MapPin class="mt-0.5 h-4 w-4 text-sky-ink" /><div><b>Home base: {h().city}</b><div class="text-xs text-muted">furthest from home: {h().furthest?.name}, {h().furthest?.country} ({n(h().furthest?.km)} km)</div></div></div>}</Show>
              <For each={Object.entries(s().extremes) as [string, any][]}>{([k, v]) => <div class="flex gap-2"><Compass class="mt-0.5 h-4 w-4 text-ink" /><div><b>{k}</b>: {v.name}<div class="text-xs text-muted"><Flag cc={v.cc} class="mr-1" />{v.city}, {v.cc} · {v.lat.toFixed(2)}°, {v.lng.toFixed(2)}°</div></div></div>}</For>
            </CardContent></Card>
        </div>

        <Card class="mt-6"><CardHeader title="Your top places, cities and countries" subtitle="The top 10 of each; open up to the top 2,000. Click any row to drill into it" />
          <CardContent>
            <Tabs items={[
              { value: "countries", label: "Countries", content: () => <TopList kind="countries" label="countries" initial={s().top_countries} columns={countryCols} /> },
              { value: "cities", label: "Cities", content: () => <TopList kind="cities" label="cities" initial={s().top_cities} columns={cityCols} /> },
              { value: "places", label: "Places", content: () => <TopList kind="places" label="places" initial={s().top_venues} columns={venueCols} /> },
              { value: "categories", label: "Categories", content: () => <TopList kind="categories" label="categories" initial={s().top_categories} columns={catCols} /> },
              { value: "chains", label: "Chains", content: () => <TopList kind="chains" label="chains" initial={s().top_chains} columns={chainCols} /> },
            ]} />
          </CardContent></Card>

        <NearView minHeight={360}>
        <div class="mt-6 grid gap-4 lg:grid-cols-2">
          <StoryTeaser show="places" />
          <StoryTeaser show="cities" />
        </div>
        </NearView>

        <div class="mt-6 grid gap-4 lg:grid-cols-3">
          <Card class="lg:col-span-2"><CardHeader title="Best saved places you haven't been to" subtitle="Saved or liked · top favorites" action={<Link to="/best" search={{ view: "leaderboard", scope: "saved" } as any} class="text-xs font-medium text-sky-ink">All top saved →</Link>} />
            <CardContent class="grid gap-3 sm:grid-cols-2">
              <For each={s().best_unvisited.slice(0, 50)}>{(v: any, i) => (
                <a href={venueUrl(v.id)} target="_blank" rel="noopener" class="group flex items-center gap-3 rounded-xl border p-3 transition hover:border-action/40 hover:bg-surface/50">
                  <span class="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-action/10 text-xs font-bold text-sky-ink">{i() + 1}</span>
                  <div class="min-w-0 flex-1"><div class="truncate font-medium group-hover:text-sky-ink">{v.name}</div><div class="truncate text-xs text-muted">{v.category} · {v.city}, {v.country}</div></div>
                  <div class="text-right"><div class="flex items-center gap-1 text-sm font-semibold"><Star class="h-3.5 w-3.5 fill-action text-sky-ink" />{v.rating}</div><div class="text-[10px] text-muted">{compact(v.rating_signals)} ratings</div></div>
                </a>
              )}</For>
            </CardContent></Card>
          <Card><CardHeader title="Saved-places progress" />
            <CardContent>
              <div class="relative mx-auto h-44 w-44">
                <svg viewBox="0 0 100 100" class="-rotate-90"><circle cx="50" cy="50" r="42" stroke="var(--surface)" stroke-width="10" fill="none" />
                  <circle cx="50" cy="50" r="42" stroke="var(--sea-ink)" stroke-width="10" fill="none" stroke-linecap="round"
                    stroke-dasharray={`${(pct(s().saved.visited, s().saved.saved) / 100) * 263.9} 263.9`} /></svg>
                <div class="absolute inset-0 grid place-items-center text-center"><div><div class="text-3xl font-bold">{pct(s().saved.visited, s().saved.saved)}%</div><div class="text-xs text-muted">visited</div></div></div>
              </div>
              <div class="mt-4 space-y-2 text-sm">
                <div class="flex justify-between"><span class="text-muted">Saved</span><b class="tabular-nums">{n(s().saved.saved)}</b></div>
                <div class="flex justify-between"><span class="text-muted">Visited</span><b class="tabular-nums text-sea-ink">{n(s().saved.visited)}</b></div>
                <div class="flex justify-between"><span class="text-muted">Still to go</span><b class="tabular-nums text-sky-ink">{n(s().saved.saved - s().saved.visited)}</b></div>
              </div>
              <Link to="/explore" class="mt-4 block text-center text-xs font-medium text-sky-ink">Breakdown & map →</Link>
            </CardContent></Card>
        </div>
      </Show>
    </Show>
    </>
  );
}

/** First thing on Home: where to go next, in one row (latest trip, this day years ago, plans, search). */
function JumpBackIn() {
  const trips = useQuery(() => ({ queryKey: ["trips", "summary"], queryFn: () => get("/api/v1/trips", { view: "summary" }), staleTime: 300_000 }));
  const latest = () => trips.data?.latest;
  const today = new Date().toLocaleDateString(undefined, { month: "long", day: "numeric" });
  const Tile = (p: { to: string; eyebrow: string; title: string; sub?: string; onClick?: () => void; testid?: string }) => (
    <Link to={p.to as any} onClick={p.onClick} data-testid={p.testid} class="group rounded-3xl border bg-paper p-4 transition hover:-translate-y-0.5 hover:border-action/40 hover:shadow-(--shadow-lift)">
      <div class="text-[11px] font-semibold text-muted">{p.eyebrow}</div>
      <div class="mt-1 truncate font-semibold group-hover:text-sky-ink">{p.title}</div>
      <Show when={p.sub}><div class="truncate text-xs text-muted">{p.sub}</div></Show>
    </Link>);
  return (
    <div class="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="jump-back-in">
      <Show when={latest()} fallback={<Tile to="/trips" eyebrow="Trips" title="Your trips" sub="Found automatically in your history" />}>
        {(t) => <Tile to="/trips" eyebrow="Latest trip" title={t().name} sub={`${t().start} · ${t().days} day${t().days === 1 ? "" : "s"}`} />}
      </Show>
      <Tile to="/time-machine" eyebrow="On this day" title={today} sub="Where you were, years ago" />
      <Tile to="/journeys" eyebrow="Next journeys" title="Plan from your saves" sub="Saved places, clustered into trips" />
      <Tile to="/explore" eyebrow="Explore" title="Your whole map" sub="Press ⌘K to search anything" />
    </div>);
}


/** "What's left to see": a heatmap of the member's saved places. Its own request (all saved places can be thousands),
 * made only when the card nears the screen. */
function LeftToSee() {
  const geo = useQuery(() => ({ queryKey: ["places-geo", "saved"], queryFn: () => get("/api/v1/places/geo", { scope: "saved" }), staleTime: 300_000 }));
  const [heatMode, setHeatMode] = createSignal<"togo" | "best">("togo");
  const heatData = () => geo.data && ({ type: "FeatureCollection",
    features: heatMode() === "togo" ? geo.data.features.filter((f: any) => !f.properties.visited) : geo.data.features });
  return (
    <Card class="mt-6 overflow-hidden"><CardHeader title="What's left to see" subtitle="Heatmap of your saved places — where the remaining (or simply the best) places cluster"
          action={<div class="flex items-center gap-2"><div class="flex rounded-full bg-surface p-1 text-xs">
            <button class={`rounded-full px-3 py-1 ${heatMode() === "togo" ? "bg-action text-on-action" : "text-muted"}`} onClick={() => setHeatMode("togo")}>Left to see</button>
            <button class={`rounded-full px-3 py-1 ${heatMode() === "best" ? "bg-action text-on-action" : "text-muted"}`} onClick={() => setHeatMode("best")}>Best places</button></div>
            <Link to="/explore" class="text-xs font-medium text-sky-ink">Explore →</Link></div>} />
          <CardContent><Show when={geo.data} fallback={<Skeleton class="h-[420px]" />}>
            <MapView data={geo.data} mode="places" showPoints={false} height={420}
              heat={{ data: heatData() as any, weight: ["interpolate", ["linear"], ["get", "w"], 0, 0, 2, 0.4, 10, 1, 30, 1.6],
                colors: heatMode() === "togo" ? ramp("sky") : ramp("sky"), radius: 16 }} />
          </Show></CardContent></Card>
  );
}
