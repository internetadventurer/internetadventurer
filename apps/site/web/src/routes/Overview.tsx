import { GmapsLink } from "~/components/GmapsLink";
import { Flag } from "~/components/Flag";
import { LatestJourneys } from "~/features/publishing/JourneyLists";
import { useQuery } from "@tanstack/solid-query";
import { venueUrl } from "~/lib/fsq";
import { StoryTeaser } from "~/components/StoryTeaser";
import { PlaceOfTheDay, SpinTheGlobe } from "~/components/Play";
import { Safe } from "~/components/Safe";
import { MyHomes } from "~/components/Homes";
import { Link, useNavigate } from "@tanstack/solid-router";
import { createSignal, For, Show } from "solid-js";
import { CalendarDays, Clock, Compass, Flame, MapPin, Plane, Star } from "@lucide/solid";
import { get } from "~/lib/api";
import { compact, date, n, pct, PALETTE, REGION_COLORS , RAMPS } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Skeleton } from "~/components/ui/skeleton";
import { Tabs } from "~/components/ui/tabs";
import { ChartJS, gradient } from "~/components/ChartJS";
import { CalendarHeatmap } from "~/components/CalendarHeatmap";
import { Punchcard } from "~/components/Punchcard";
import { RegionLegend, Treemap } from "~/components/Treemap";
import { DataTable, type Col } from "~/components/DataTable";
import { MapView } from "~/components/MapView";
import { Community, Headline } from "~/components/Headline";
import { approved, LOGIN, SIGNUP, useSession } from "~/lib/session";
import { ArrowRight } from "@lucide/solid";

const venueLink = (id: string, name: string) => <span><Link to="/checkins" search={{ venue: id }} class="font-medium hover:text-primary">{name}</Link>
  <a href={venueUrl(id)} target="_blank" rel="noopener" class="ml-1 text-xs text-muted-foreground hover:text-primary" title="Open on Foursquare">↗</a>
  <GmapsLink id={id} class="ml-1 align-[-2px]" /></span>;

export default function Overview() {
  const ses = useSession();
  return (
    <Show when={ses.data} fallback={<div class="h-[520px] animate-pulse rounded-[28px] night opacity-60" />}>
      <Show when={approved(ses.data)} fallback={<PublicHome />}><Dashboard /></Show>
    </Show>
  );
}

/** Visitors (and members waiting for approval): the new home. What Internet Adventurer is, how it works, the community,
 * and the open foundations, then a taste of Play. */
function PublicHome() {
  const ses = useSession();
  return (
    <>
      <Show when={ses.data?.user?.status === "pending"}>
        <div class="mb-5 rounded-3xl border bg-card p-4 text-sm">
          <b>Thanks for joining, {ses.data!.user.name}!</b> Your account is waiting for approval. Meanwhile, connect your history
          from your <Link to="/account" class="font-semibold text-primary underline">Account</Link> page, so it's ready the moment you're in.
        </div>
      </Show>
      <Welcome />
      <LatestJourneys />
      <PlayStrip />
    </>
  );
}

/** A taste of Play on Home: today's mystery place and the globe to spin. */
function PlayStrip() {
  return (
    <div class="my-6 grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]" data-testid="play-strip">
      <div class="space-y-3"><Safe label="Place of the day"><PlaceOfTheDay /></Safe>
        <Link to="/games" class="block rounded-2xl border p-4 text-sm hover:bg-muted"><b>More games →</b> Guess where, Higher or lower, and live races with friends.</Link></div>
      <Safe label="Spin the globe"><SpinTheGlobe compact /></Safe>
    </div>
  );
}

const PILLARS = [
  { t: "One archive, every source", d: "Check-in apps, Google Timeline, GPS tracks and your photos merged into one record of your places that outlives any app, exportable in full." },
  { t: "Every fact credited", d: "Each visit keeps where it came from and each place fact its source, so you can trust what you see and show others why." },
  { t: "Shared on your terms", d: "Private by default. Circles for partner, family and friends, each at the precision you choose, and the public only when you opt in." },
  { t: "Open to your tools", d: "An open API, an MCP server and our phone app: any app or assistant you authorize reads exactly what you allowed, and you can take it back." },
];
// the second pillar: the open guide to every place (server/features/guide.ts, street.ts, contribute.ts)
const PLACES = [
  { t: "Who does what, in every state", d: "Power, water, trash, taxes, licences, courts and voting for all 50 states and DC, each with the official page that says so.", to: "/place/florida-q812/guide" },
  { t: "Any US address, answered", d: "Type a street address: who supplies power, gas and water, the flood zone and the districts. We keep nothing you type.", to: "/places/street" },
  { t: "Open data anyone can use", d: "Every fact we research is CC0, with its source and the day we checked it. Download it, or use the API.", to: "/open/data" },
  { t: "Built by people who know", d: "Lawyers, accountants, utility workers and locals add what they know, with a source. An editor checks every fact.", to: "/open/contribute" },
];
const STEPS = [
  { t: "Create your account", d: "Email and password. You start private." },
  { t: "Bring your history", d: "Connect a check-in app, or add timelines, GPS tracks and photos. Every record keeps its source." },
  { t: "See it, share it, use it", d: "Your map, trips and lifetime stats; circles when you want them; and the apps you choose to connect." },
];

function Welcome() {
  const nums = useQuery(() => ({ queryKey: ["numbers"], queryFn: () => get("/api/v1/public/numbers"), staleTime: 600_000 }));
  return (
    <div class="space-y-14 pb-6" data-testid="home">
      <section class="grid items-center gap-10 pt-6 lg:grid-cols-[1.15fr_1fr]">
        <div>
          <div class="inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
            <span class="h-1.5 w-1.5 rounded-full bg-ok" />Free · open data · private by default</div>
          <h1 class="mt-5 text-5xl font-extrabold leading-[1.0] tracking-tight md:text-7xl">Everywhere you've been.<br />
            <span class="text-horizon">Everything worth seeing.</span></h1>
          <p class="mt-5 text-lg leading-relaxed text-muted-foreground">Internet Adventurer keeps the record of your places, and opens up every
            place on the map. Bring your past from every app into one archive that's yours for good. Then look up any state, city or US street to see
            who runs what, from official sources.</p>
          <div class="mt-7 flex flex-wrap gap-3">
            <a href={SIGNUP} class="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground hover:opacity-90">
              Create your free account<ArrowRight class="h-4 w-4" /></a>
            <Link to="/community" class="inline-flex items-center gap-2 rounded-xl border bg-card px-5 py-3 text-sm font-semibold hover:bg-muted">Explore the community</Link>
          </div>
          <p class="mt-4 text-sm text-muted-foreground">Already a member? <a href={LOGIN} class="font-semibold text-primary hover:underline">Sign in</a></p>
          <Show when={nums.data}>{(d) => (
            <dl class="mt-10 grid max-w-lg grid-cols-3 gap-4 border-t pt-6" data-testid="home-numbers">
              <For each={[[d().countries, "countries"], [d().places, "places"], [d().sites, "wonders and sites"]] as [number, string][]}>{([v, l]) => (
                <div><dt class="text-xs text-muted-foreground">{l}</dt><dd class="mt-1 text-2xl font-semibold tabular-nums">{v >= 10_000 ? compact(v) : n(v)}</dd></div>)}</For>
            </dl>)}</Show>
        </div>
        <Community public />
      </section>

      <section>
        <h2 class="text-2xl font-semibold tracking-tight">A record of your places that's yours for good</h2>
        <div class="mt-5 grid gap-px overflow-hidden rounded-2xl border bg-border sm:grid-cols-2 lg:grid-cols-4">
          <For each={PILLARS}>{(p, i) => (
            <div class="bg-card p-6"><div class="text-xs font-semibold text-primary">0{i() + 1}</div>
              <div class="mt-2 font-semibold">{p.t}</div><p class="mt-1.5 text-sm text-muted-foreground">{p.d}</p></div>)}</For>
        </div>
      </section>

      <section data-testid="home-places">
        <h2 class="text-2xl font-semibold tracking-tight">And the open guide to every place</h2>
        <p class="mt-1 text-sm text-muted-foreground">Moving, visiting or just curious: the most complete open view of a place, free for everyone.</p>
        <div class="mt-5 grid gap-px overflow-hidden rounded-2xl border bg-border sm:grid-cols-2 lg:grid-cols-4">
          <For each={PLACES}>{(p) => (
            <a href={p.to} class="group bg-card p-6 hover:bg-muted/40"><div class="font-semibold group-hover:text-primary">{p.t} →</div>
              <p class="mt-1.5 text-sm text-muted-foreground">{p.d}</p></a>)}</For>
        </div>
      </section>

      <section class="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
        <div>
          <h2 class="text-2xl font-semibold tracking-tight">How it works</h2>
          <ol class="mt-5 space-y-4">
            <For each={STEPS}>{(s, i) => (
              <li class="flex gap-4"><span class="grid h-8 w-8 shrink-0 place-items-center rounded-full border text-sm font-semibold">{i() + 1}</span>
                <div><div class="font-semibold">{s.t}</div><p class="text-sm text-muted-foreground">{s.d}</p></div></li>)}</For>
          </ol>
        </div>
        <div class="rounded-3xl border bg-card p-6">
          <h2 class="text-2xl font-semibold tracking-tight">Open by design</h2>
          <p class="mt-2 text-sm text-muted-foreground">Like a library, not a bookshop: free, kept for the long term, and better the more people care
            for it. Built on open data with every source credited, private until you opt in, federated over ActivityPub, and open source from our
            first public release.</p>
          <div class="mt-4 flex flex-wrap gap-2 text-sm">
            <For each={[["/open", "About"], ["/open/vision", "The vision"], ["/open/data", "Open data"], ["/open/contribute", "Contribute"], ["/open/governance", "Governance"], ["/platform", "Build on it"], ["/legal", "Data flows and terms"]] as const}>{([to, l]) => (
              <Link to={to} class="rounded-full border px-3 py-1.5 hover:bg-muted">{l} →</Link>)}</For>
          </div>
        </div>
      </section>
    </div>
  );
}

function Dashboard() {
  const ses = useSession();
  const q = useQuery(() => ({ queryKey: ["overview"], queryFn: () => get("/api/v1/overview") }));
  const navigate = useNavigate();
  const geo = useQuery(() => ({ queryKey: ["places-geo", "saved"], queryFn: () => get("/api/v1/places/geo", { scope: "saved" }), staleTime: 300_000 }));
  const [heatMode, setHeatMode] = createSignal<"togo" | "best">("togo");
  const heatData = () => geo.data && ({ type: "FeatureCollection",
    features: heatMode() === "togo" ? geo.data.features.filter((f: any) => !f.properties.visited) : geo.data.features });
  const s = () => q.data?.stats;
  const g = () => q.data?.graphs;
  const t = () => s()?.totals ?? {};
  const go = (search: Record<string, string>) => navigate({ to: "/checkins", search });

  const yearsCfg = () => ({
    type: "bar" as const,
    data: {
      labels: s().years.map((r: any) => r.y),
      datasets: [
        { type: "bar" as const, label: "Checkins", data: s().years.map((r: any) => r.n), yAxisID: "y", borderRadius: 6,
          backgroundColor: (c: any) => gradient(c.chart.ctx, c.chart.chartArea, ["#7CC4FF", "#0A5CFF"], true) },
        { type: "line" as const, label: "Countries visited", data: s().years.map((r: any) => r.countries), yAxisID: "y1",
          borderColor: "#12B76A", backgroundColor: "#12B76A", tension: 0.35, pointRadius: 3 },
        { type: "line" as const, label: "New countries", data: s().years.map((r: any) => r.new_countries), yAxisID: "y1",
          borderColor: "#06AED4", backgroundColor: "#06AED4", tension: 0.35, pointRadius: 3, borderDash: [4, 4] },
      ],
    },
    options: {
      interaction: { mode: "index" as const, intersect: false },
      scales: { y: { grid: { display: false } }, y1: { position: "right" as const, grid: { display: false } }, x: { grid: { display: false } } },
      onClick: (_: any, els: any[]) => els.length && go({ year: s().years[els[0].index].y }),
    },
  });
  const cumCfg = () => {
    const c = g().cumulative;
    const every = Math.max(1, Math.floor(c.months.length / 400));
    const idx = c.months.map((_: string, i: number) => i).filter((i: number) => i % every === 0 || i === c.months.length - 1);
    const mk = (label: string, key: string, color: string, axis: string) => ({
      label, data: idx.map((i: number) => c[key][i]), borderColor: color, backgroundColor: color + "22", fill: axis === "y",
      tension: 0.3, pointRadius: 0, borderWidth: 2.5, yAxisID: axis,
    });
    return {
      type: "line" as const,
      data: { labels: idx.map((i: number) => c.months[i]),
        datasets: [mk("Unique places", "places", "#0A5CFF", "y"), mk("Cities", "cities", "#06AED4", "y1"), mk("Countries", "countries", "#12B76A", "y1")] },
      options: { interaction: { mode: "index" as const, intersect: false },
        scales: { x: { ticks: { maxTicksLimit: 10 }, grid: { display: false } }, y: { grid: { display: false } },
          y1: { position: "right" as const, grid: { display: false } } } },
    };
  };
  const distCfg = () => ({
    type: "bar" as const,
    data: { labels: g().distance.per_year.map((r: any) => r.y),
      datasets: [{ label: "km travelled", data: g().distance.per_year.map((r: any) => r.km), borderRadius: 8,
        backgroundColor: (c: any) => gradient(c.chart.ctx, c.chart.chartArea, ["#0A5CFF", "#0B1F4D"], true) }] },
    options: { plugins: { legend: { display: false } }, scales: { x: { grid: { display: false } }, y: { grid: { display: false }, ticks: { callback: (v: any) => compact(v) } } } },
  });
  const donutCfg = (items: [string, number][], colors: (k: string, i: number) => string) => ({
    type: "doughnut" as const,
    data: { labels: items.map((x) => x[0]), datasets: [{ data: items.map((x) => x[1]), backgroundColor: items.map((x, i) => colors(x[0], i)), borderWidth: 0, spacing: 2 }] },
    options: { cutout: "68%", plugins: { legend: { position: "right" as const } } },
  });

  const countryCols: Col[] = [
    { header: "#", cell: (c) => <span class="text-muted-foreground">{c.row.index + 1}</span>, meta: { class: "w-8" } },
    { accessorKey: "name", header: "Country", cell: (c) => <Link to="/checkins" search={{ cc: c.row.original.cc }} class="inline-flex items-center gap-2 font-medium hover:text-primary"><Flag cc={c.row.original.cc} />{c.getValue()}</Link> },
    { accessorKey: "n", header: "Checkins", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "venues", header: "Places", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "cities", header: "Cities", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
  ];
  const cityCols: Col[] = [
    { header: "#", cell: (c) => <span class="text-muted-foreground">{c.row.index + 1}</span>, meta: { class: "w-8" } },
    { accessorKey: "city", header: "City", cell: (c) => <Link to="/checkins" search={{ cc: c.row.original.cc, state: c.row.original.state || "(none)", city: c.getValue() }} class="inline-flex items-center gap-2 font-medium hover:text-primary"><Flag cc={c.row.original.cc} />{c.getValue()}</Link> },
    { accessorKey: "country", header: "Country", cell: (c) => <span class="text-muted-foreground">{c.getValue()}</span> },
    { accessorKey: "n", header: "Checkins", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "venues", header: "Places", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
  ];
  const venueCols: Col[] = [
    { header: "#", cell: (c) => <span class="text-muted-foreground">{c.row.index + 1}</span>, meta: { class: "w-8" } },
    { accessorKey: "name", header: "Place", cell: (c) => <div>{venueLink(c.row.original.id, c.getValue())}<div class="text-xs text-muted-foreground">{c.row.original.category} · {c.row.original.city}, {c.row.original.country}</div></div> },
    { id: "span", header: "Years", accessorFn: (r) => `${date(r.first, 4)}–${date(r.last, 4)}`, meta: { class: "text-muted-foreground tabular-nums" } },
    { accessorKey: "n", header: "Checkins", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums font-semibold" } },
  ];
  const catCols: Col[] = [
    { header: "#", cell: (c) => <span class="text-muted-foreground">{c.row.index + 1}</span>, meta: { class: "w-8" } },
    { accessorKey: "category", header: "Category", cell: (c) => <Link to="/checkins" search={{ category: c.getValue() }} class="font-medium hover:text-primary">{c.getValue()}</Link> },
    { accessorKey: "n", header: "Checkins", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "venues", header: "Places", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
  ];
  const chainCols: Col[] = [
    { header: "#", cell: (c) => <span class="text-muted-foreground">{c.row.index + 1}</span>, meta: { class: "w-8" } },
    { accessorKey: "name", header: "Chain", cell: (c) => <Link to="/checkins" search={{ chain: c.getValue() }} class="font-medium hover:text-primary">{c.getValue()}</Link> },
    { accessorKey: "locations", header: "Locations", meta: { class: "text-right tabular-nums" } },
    { accessorKey: "countries", header: "Countries", meta: { class: "text-right tabular-nums" } },
    { accessorKey: "n", header: "Checkins", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
  ];

  return (
    <Show when={s() && g()} fallback={<div class="grid gap-4 md:grid-cols-4"><For each={Array(8)}>{() => <Skeleton class="h-28" />}</For></div>}>
      <JumpBackIn />
      <Show when={t().checkins} fallback={<Card class="p-10 text-center"><p class="text-lg font-semibold">No checkins yet</p><p class="text-muted-foreground">Your first sync is running; follow it on your <Link to="/account" class="text-primary">Account</Link> page.</p></Card>}>
        <Show when={q.data?.headline?.reach}><Headline h={q.data.headline} name={ses.data?.user?.name} /></Show>
        <MyHomes class="mt-6" />
        <PlayStrip />

        <Card><CardHeader title="Every day, every year" subtitle="Daily checkins (local time). Pick a year; click a day to explore that year." />
          <CardContent><CalendarHeatmap data={g().calendar} onDay={(d) => go({ year: d.slice(0, 4) })} /></CardContent></Card>

        <div class="mt-6 grid gap-4 lg:grid-cols-3">
          <Card class="lg:col-span-2"><CardHeader title="Your weekly rhythm" subtitle={`Weekday × hour, local time — busiest on ${s().peak_dow}s around ${String(s().peak_hour).padStart(2, "0")}:00`} />
            <CardContent><Punchcard data={g().punchcard} /></CardContent></Card>
          <Card><CardHeader title="Distance travelled" subtitle="Great-circle distance between consecutive checkins" />
            <CardContent>
              <div class="flex items-baseline gap-2"><span class="vibrant-text text-4xl font-bold tabular-nums">{compact(g().distance.total_km)}</span><span class="text-muted-foreground">km</span></div>
              <div class="mt-1 text-sm text-muted-foreground"><Plane class="mr-1 inline h-3.5 w-3.5" />{g().distance.earth_laps}× around the Earth</div>
              <ChartJS config={distCfg} height={150} class="mt-3" />
              <Show when={g().distance.longest_hop}>{(h) => <p class="mt-3 text-xs text-muted-foreground">Longest hop: <b class="text-foreground">{n(h().km)} km</b>, {h().from} → {h().to} ({h().date})</p>}</Show>
            </CardContent></Card>
        </div>

        <div class="mt-6 grid gap-4 lg:grid-cols-3">
          <Card class="lg:col-span-2"><CardHeader title="Year by year" subtitle="Checkins (bars), countries visited and newly discovered (lines). Click a year to drill in." />
            <CardContent><ChartJS config={yearsCfg} height={300} /></CardContent></Card>
          <Card><CardHeader title="Always discovering" subtitle="Cumulative unique places, cities and countries" />
            <CardContent><ChartJS config={cumCfg} height={300} /></CardContent></Card>
        </div>

        <Card class="mt-6 overflow-hidden"><CardHeader title="What's left to see" subtitle="Heatmap of your saved places — where the remaining (or simply the best) places cluster"
          action={<div class="flex items-center gap-2"><div class="flex rounded-full bg-muted p-1 text-xs">
            <button class={`rounded-full px-3 py-1 ${heatMode() === "togo" ? "vibrant text-primary-foreground" : "text-muted-foreground"}`} onClick={() => setHeatMode("togo")}>Left to see</button>
            <button class={`rounded-full px-3 py-1 ${heatMode() === "best" ? "vibrant text-primary-foreground" : "text-muted-foreground"}`} onClick={() => setHeatMode("best")}>Best places</button></div>
            <Link to="/explore" class="text-xs font-medium text-primary">Explore →</Link></div>} />
          <CardContent><Show when={geo.data} fallback={<Skeleton class="h-[420px]" />}>
            <MapView data={geo.data} mode="places" showPoints={false} height={420}
              heat={{ data: heatData() as any, weight: ["interpolate", ["linear"], ["get", "w"], 0, 0, 2, 0.4, 10, 1, 30, 1.6],
                colors: heatMode() === "togo" ? RAMPS.togo : RAMPS.best, radius: 16 }} />
          </Show></CardContent></Card>

        <Card class="mt-6"><CardHeader title="Where you've been" subtitle="Countries sized by checkins, colored by region — click one to explore it" action={<RegionLegend />} />
          <CardContent><Treemap items={g().treemap} onPick={(cc) => go({ cc })} height={460} /></CardContent></Card>

        <div class="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <Card><CardHeader title="By region" /><CardContent><ChartJS height={240} config={() => donutCfg(s().regions, (k) => REGION_COLORS[k] ?? "#999")} /></CardContent></Card>
          <Card><CardHeader title="By place type" /><CardContent><ChartJS height={220} config={() => donutCfg(s().groups, (_, i) => PALETTE[i % PALETTE.length])} /></CardContent></Card>
          <Card><CardHeader title="Records & edges" />
            <CardContent class="space-y-2.5 text-sm">
              <div class="flex gap-2"><Flame class="mt-0.5 h-4 w-4 text-primary" /><div><b>{n(s().streak.days)}-day streak</b><div class="text-xs text-muted-foreground">{s().streak.start} → {s().streak.end}</div></div></div>
              <div class="flex gap-2"><CalendarDays class="mt-0.5 h-4 w-4 text-primary" /><div><b>Busiest year {s().busiest_year.y}</b><div class="text-xs text-muted-foreground">{n(s().busiest_year.n)} checkins · busiest month {s().busiest_month.m}</div></div></div>
              <div class="flex gap-2"><Clock class="mt-0.5 h-4 w-4 text-primary" /><div><b>{n(s().repeat.once)} one-time places</b><div class="text-xs text-muted-foreground">{pct(s().repeat.once, t().venues)}% of all places, visited exactly once</div></div></div>
              <Show when={g().home}>{(h) => <div class="flex gap-2"><MapPin class="mt-0.5 h-4 w-4 text-primary" /><div><b>Home base: {h().city}</b><div class="text-xs text-muted-foreground">furthest from home: {h().furthest?.name}, {h().furthest?.country} ({n(h().furthest?.km)} km)</div></div></div>}</Show>
              <For each={Object.entries(s().extremes) as [string, any][]}>{([k, v]) => <div class="flex gap-2"><Compass class="mt-0.5 h-4 w-4 text-accent" /><div><b>{k}</b>: {v.name}<div class="text-xs text-muted-foreground"><Flag cc={v.cc} class="mr-1" />{v.city}, {v.cc} · {v.lat.toFixed(2)}°, {v.lng.toFixed(2)}°</div></div></div>}</For>
            </CardContent></Card>
        </div>

        <Card class="mt-6"><CardHeader title="Top 50" subtitle="Click any row to drill into it" />
          <CardContent>
            <Tabs items={[
              { value: "countries", label: "Countries", content: () => <DataTable data={s().top_countries} columns={countryCols} maxHeight={520} search={false} /> },
              { value: "cities", label: "Cities", content: () => <DataTable data={s().top_cities} columns={cityCols} maxHeight={520} search={false} /> },
              { value: "places", label: "Places", content: () => <DataTable data={s().top_venues} columns={venueCols} maxHeight={520} search={false} /> },
              { value: "categories", label: "Categories", content: () => <DataTable data={s().top_categories} columns={catCols} maxHeight={520} search={false} /> },
              { value: "chains", label: "Chains", content: () => <DataTable data={s().top_chains} columns={chainCols} maxHeight={520} search={false} /> },
            ]} />
          </CardContent></Card>

        <div class="mt-6 grid gap-4 lg:grid-cols-2">
          <StoryTeaser show="places" />
          <StoryTeaser show="cities" />
        </div>

        <div class="mt-6 grid gap-4 lg:grid-cols-3">
          <Card class="lg:col-span-2"><CardHeader title="Best saved places you haven't been to" subtitle="Saved or liked · top favorites" action={<Link to="/best" search={{ view: "leaderboard", scope: "saved" } as any} class="text-xs font-medium text-primary">All top saved →</Link>} />
            <CardContent class="grid gap-3 sm:grid-cols-2">
              <For each={s().best_unvisited.slice(0, 50)}>{(v: any, i) => (
                <a href={venueUrl(v.id)} target="_blank" rel="noopener" class="group flex items-center gap-3 rounded-xl border p-3 transition hover:border-primary/40 hover:bg-muted/50">
                  <span class="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-xs font-bold text-primary">{i() + 1}</span>
                  <div class="min-w-0 flex-1"><div class="truncate font-medium group-hover:text-primary">{v.name}</div><div class="truncate text-xs text-muted-foreground">{v.category} · {v.city}, {v.country}</div></div>
                  <div class="text-right"><div class="flex items-center gap-1 text-sm font-semibold"><Star class="h-3.5 w-3.5 fill-primary text-primary" />{v.rating}</div><div class="text-[10px] text-muted-foreground">{compact(v.rating_signals)} ratings</div></div>
                </a>
              )}</For>
            </CardContent></Card>
          <Card><CardHeader title="Saved-places progress" />
            <CardContent>
              <div class="relative mx-auto h-44 w-44">
                <svg viewBox="0 0 100 100" class="-rotate-90"><circle cx="50" cy="50" r="42" stroke="var(--muted)" stroke-width="10" fill="none" />
                  <circle cx="50" cy="50" r="42" stroke="url(#pg)" stroke-width="10" fill="none" stroke-linecap="round"
                    stroke-dasharray={`${(pct(s().saved.visited, s().saved.saved) / 100) * 263.9} 263.9`} />
                  <defs><linearGradient id="pg"><stop offset="0" stop-color="#12B76A" /><stop offset="1" stop-color="#06AED4" /></linearGradient></defs></svg>
                <div class="absolute inset-0 grid place-items-center text-center"><div><div class="text-3xl font-bold">{pct(s().saved.visited, s().saved.saved)}%</div><div class="text-xs text-muted-foreground">visited</div></div></div>
              </div>
              <div class="mt-4 space-y-2 text-sm">
                <div class="flex justify-between"><span class="text-muted-foreground">Saved</span><b class="tabular-nums">{n(s().saved.saved)}</b></div>
                <div class="flex justify-between"><span class="text-muted-foreground">Visited</span><b class="tabular-nums text-ok">{n(s().saved.visited)}</b></div>
                <div class="flex justify-between"><span class="text-muted-foreground">Still to go</span><b class="tabular-nums text-primary">{n(s().saved.saved - s().saved.visited)}</b></div>
              </div>
              <Link to="/explore" class="mt-4 block text-center text-xs font-medium text-primary">Breakdown & map →</Link>
            </CardContent></Card>
        </div>
      </Show>
    </Show>
  );
}

/** First thing on Home: where to go next, in one row (latest trip, this day years ago, plans, search). */
function JumpBackIn() {
  const trips = useQuery(() => ({ queryKey: ["trips"], queryFn: () => get("/api/v1/trips"), staleTime: 300_000 }));
  const latest = () => [...(trips.data?.trips ?? [])].filter((t: any) => !t.hidden).sort((a: any, b: any) => b.start_ts - a.start_ts)[0];
  const today = new Date().toLocaleDateString(undefined, { month: "long", day: "numeric" });
  const Tile = (p: { to: string; eyebrow: string; title: string; sub?: string; onClick?: () => void; testid?: string }) => (
    <Link to={p.to as any} onClick={p.onClick} data-testid={p.testid} class="group rounded-3xl border bg-card p-4 transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md">
      <div class="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{p.eyebrow}</div>
      <div class="mt-1 truncate font-semibold group-hover:text-primary">{p.title}</div>
      <Show when={p.sub}><div class="truncate text-xs text-muted-foreground">{p.sub}</div></Show>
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
