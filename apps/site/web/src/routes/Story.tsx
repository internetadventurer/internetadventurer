import { ExportLinks, viewOf } from "~/components/ExportLinks";
import { GmapsLink } from "~/components/GmapsLink";
import { Reveal } from "~/components/Reveal";
import { Flag } from "~/components/Flag";
import { useMutation, useQuery, useQueryClient } from "@tanstack/solid-query";
import { exploreUrl, nearOf } from "~/lib/fsq";
import { venueUrl } from "~/lib/fsq";
import { CollectionsTeaser } from "~/components/CollectionsTeaser";
import { MyStickers } from "~/components/Stickers";
import { Personality } from "~/components/Personality";
import { Safe } from "~/components/Safe";
import { Link, useNavigate } from "@tanstack/solid-router";
import { createMemo, createSignal, For, Show } from "solid-js";
import { BookOpen, Download, ExternalLink, Heart, Home, MapPin, Meh, Plane, Repeat, Sparkles, Users } from "@lucide/solid";
import { get, post, errText } from "~/lib/api";
import { date, n } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Badge } from "~/components/ui/badge";
import { Progress } from "~/components/ui/progress";
import { Skeleton } from "~/components/ui/skeleton";
import { PageHeader, Stat } from "~/components/Stat";
import { MapView } from "~/components/MapView";
import { DataTable, type Col } from "~/components/DataTable";

const LIST_ICON: Record<string, any> = { top20: Sparkles, top100: Sparkles, home: Home, away: Plane, loved: Heart, liked: Repeat };
const SHORT: Record<string, string> = { top20: "Top 20", top100: "Top 100", home: "Go-to near home", away: "Keep coming back", loved: "Places you loved", liked: "Liked & frequented" };
const span = (from: string, to: string) => `${from.replace("-", "/")} – ${to.replace("-", "/")}`;

const csv = (rows: any[]) => [["Rank", "Name", "City", "Country", "Checkins", "Years", "Trips", "Liked", "Foursquare"].join(","),
  ...rows.map((p, i) => [i + 1, p.name, p.city ?? "", p.country ?? "", p.checkins, p.years, p.trips, p.liked ? "yes" : "",
    venueUrl(p.id)].map((x) => `"${String(x).replace(/"/g, '""')}"`).join(","))].join("\n");
const download = (name: string, text: string) => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

/** Your story: the places and cities you keep coming back to, how they changed as you moved, and you vs everyone. */
export default function Story() {
  const q = useQuery(() => ({ queryKey: ["story"], queryFn: () => get("/api/v1/story") }));
  const cm = useQuery(() => ({ queryKey: ["story-community"], queryFn: () => get("/api/v1/story/community"), staleTime: 600_000 }));
  const d = () => q.data;
  return (
    <Show when={d()} fallback={<Skeleton class="h-96" />}>
      <PageHeader title={<>Your <span class="vibrant-text">story</span></>}
        subtitle="Where you've lived, the places you love and keep going back to, how your favourites changed with every move, and how you stack up against other explorers"
        actions={<><ExportLinks href={(f) => `/story/export.${f}?list=all`} name="Your story - every list" /><CompareBox /></>} />
      <div class="mb-6 grid grid-cols-2 gap-4 md:grid-cols-5">
        <Stat big label="Places" value={n(d().totals.places)} hint={`${n(d().totals.home_places)} at home · ${n(d().totals.away_places)} away`} />
        <Stat label="Cities" value={n(d().totals.cities)} hint={`${n(d().cities.length)} you return to`} />
        <Stat label="Regions" value={n(d().totals.regions)} hint={`${n(d().regions.length)} you return to`} />
        <Stat label="Homes" value={n(d().totals.eras)} hint="eras of your story" />
        <Stat label="Trips" value={n(d().totals.trips)} />
      </div>
      <Lived lived={d().lived} />
      <Safe label="Your travel personality"><Personality /></Safe>
      <ProposedLists lists={d().lists} writes={d().writes} />
      <Safe label="Collections"><CollectionsTeaser class="mb-6" /></Safe>
      <Eras eras={d().eras} years={d().years} />
      <Trends rows={d().trends ?? []} eras={d().eras} />
      <div class="mb-6 grid gap-6 lg:grid-cols-2">
        <LovedCities rows={d().loved_cities} />
        <Unloved rows={d().unloved} synced={d().likes_synced} />
      </div>
      <Recurring cities={d().cities} regions={d().regions} community={cm.data} />
      <Show when={cm.data}>{(c) => <VsCommunity c={c()} />}</Show>
      <Safe label="Your stickers"><MyStickers /></Safe>
    </Show>
  );
}

function CompareBox() {
  const [handle, setHandle] = createSignal("");
  const navigate = useNavigate();
  return (
    <form class="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); const h = handle().trim().replace(/^@/, "");
      if (h) navigate({ to: "/story/compare/$handle", params: { handle: h } }); }}>
      <input value={handle()} onInput={(e) => setHandle(e.currentTarget.value)} placeholder="explorer handle" aria-label="Compare with explorer"
        class="w-40 rounded-full border bg-background px-3 py-1.5 text-sm" />
      <Button size="sm" variant="outline" type="submit"><Users class="h-4 w-4" />Compare</Button>
    </form>
  );
}

function ProposedLists(props: { lists: any[]; writes: boolean }) {
  const qc = useQueryClient();
  const [key, setKey] = createSignal("top20");
  const [note, setNote] = createSignal("");
  const cur = createMemo(() => props.lists.find((l) => l.key === key()) ?? props.lists[0]);
  const act = useMutation(() => ({
    mutationFn: (a: { key: string; on: boolean }) => a.on ? post(`/api/v1/story/lists/${a.key}/publish`)
      : fetch(`/api/v1/story/lists/${a.key}/publish`, { method: "DELETE" }).then((r) => r.json()),
    onSuccess: (_d, a) => { setNote(a.on ? "Publishing — it fills in on Foursquare over the next few minutes." : "Stopped updating; the list stays on Foursquare.");
      qc.invalidateQueries({ queryKey: ["story"] }); },
    onError: (e: any) => setNote(errText(e)),
  }));
  const geo = () => ({ type: "FeatureCollection", features: (cur()?.places ?? []).map((p: any, i: number) => ({ type: "Feature",
    geometry: { type: "Point", coordinates: [p.lng, p.lat] },
    properties: { id: p.id, name: `#${i + 1} ${p.name}`, category: p.category ?? "", city: p.city ?? "", rating: p.score, ratings: p.checkins,
      visited: true, rank: i + 1 } })) });
  const cols: Col[] = [
    { id: "rank", header: "#", cell: (c) => <span class="tabular-nums text-muted-foreground">{c.row.index + 1}</span> },
    { accessorKey: "name", header: "Place", cell: (c) => <div><GmapsLink id={c.row.original.id} name={c.row.original.name} class="mr-1 align-[-2px]" /><a href={venueUrl(c.row.original.id)} target="_blank" rel="noopener" class="font-medium hover:text-primary">{c.getValue()}</a>
      <div class="text-xs text-muted-foreground">{c.row.original.category}</div></div> },
    { accessorKey: "city", header: "Where", cell: (c) => <div>{c.getValue() ?? "—"}<div class="flex items-center gap-1 text-xs text-muted-foreground"><Flag cc={c.row.original.cc} country={c.row.original.country} />{c.row.original.country}</div></div> },
    { accessorKey: "checkins", header: "Checkins", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "years", header: "Years", meta: { class: "text-right tabular-nums" } },
    { accessorKey: "trips", header: "Trips", meta: { class: "text-right tabular-nums" } },
    { accessorKey: "where", header: "", cell: (c) => <span class="flex gap-1">{c.getValue() === "home" ? <Badge variant="ok">home</Badge> : <Badge variant="blue">away</Badge>}
      {c.row.original.liked ? <Badge variant="accent">liked</Badge> : null}</span> },
    { accessorKey: "last", header: "Last", cell: (c) => <span class="text-xs text-muted-foreground">{date(c.getValue(), 10)}</span> },
  ];
  return (
    <Card class="mb-6"><CardHeader title={<span class="flex items-center gap-2"><BookOpen class="h-4 w-4 text-primary" />Lists we'd make for you</span>}
        subtitle="Ranked by how often, over how many years and trips you've been, and what you liked. Preview, download, or publish one to your Foursquare account." />
      <CardContent>
        <div class="mb-4 flex flex-wrap gap-1.5">
          <For each={props.lists}>{(l) => { const Icon = LIST_ICON[l.key] ?? Sparkles; return (
            <button onClick={() => { setKey(l.key); setNote(""); }}
              class={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs ring-1 ring-border ${key() === l.key ? "vibrant text-white ring-0" : "hover:bg-muted"}`}>
              <Icon class="h-3.5 w-3.5" />{SHORT[l.key]} <span class="opacity-70">{l.places.length}</span>{l.list_id ? <span class="ml-0.5 h-1.5 w-1.5 rounded-full bg-ok" /> : null}</button>); }}</For>
        </div>
        <Reveal on={key()}><Show when={cur()}>{(l) => <>
          <div class="mb-3 flex flex-wrap items-center gap-2">
            <div class="min-w-0 flex-1"><div class="font-semibold">{l().title}</div><div class="text-xs text-muted-foreground">{l().description}</div></div>
            <ExportLinks href={(f) => `/story/export.${f}?list=${l().key}`} name={l().title} view={viewOf(l().places)} />
            <Show when={l().url}><a href={l().url} target="_blank" rel="noopener" class="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs ring-1 ring-border hover:bg-muted">
              <ExternalLink class="h-3.5 w-3.5" />On Foursquare · {n(l().published)}</a></Show>
            <Show when={props.writes} fallback={<Link to="/account" class="text-xs text-primary underline">Turn on publishing in Account</Link>}>
              <Show when={l().selected} fallback={<Button size="sm" disabled={act.isPending || !l().places.length} onClick={() => act.mutate({ key: l().key, on: true })}>Publish to Foursquare</Button>}>
                <Button size="sm" variant="ghost" disabled={act.isPending} onClick={() => act.mutate({ key: l().key, on: false })}>Stop updating</Button></Show>
            </Show>
          </div>
          <Show when={note()}><p role="status" class="mb-3 text-xs text-muted-foreground">{note()}</p></Show>
          <Show when={l().places.length} fallback={<p class="py-6 text-center text-sm text-muted-foreground">
            {l().key === "home" ? "No home detected yet, or no place near it you've been to 3+ times." : l().key === "away" ? "No place you've returned to on two different trips yet."
              : l().key === "liked" ? "No liked place you've been to twice yet." : "Nothing here yet."}</p>}>
            <div class="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
              <MapView data={geo() as any} mode="places" height={420} ranked fitOnData />
              <DataTable data={l().places} columns={cols} maxHeight={420} />
            </div>
          </Show>
        </>}</Show></Reveal>
      </CardContent></Card>
  );
}

function Eras(props: { eras: any[]; years: any[] }) {
  return (
    <Card class="mb-6"><CardHeader title={<span class="flex items-center gap-2"><Home class="h-4 w-4 text-primary" />Eras of your story</span>}
        subtitle="Each period you lived somewhere: the cities you spent time in, where you travelled and your go-to spots" />
      <CardContent>
        <Show when={props.eras.length} fallback={<p class="text-sm text-muted-foreground">No home detected yet.</p>}>
          <ol class="relative space-y-5 border-l pl-6">
            <For each={[...props.eras].reverse()}>{(e: any) => (
              <li class="relative">
                <span class="absolute -left-[31px] top-1 grid h-4 w-4 place-items-center rounded-full vibrant ring-4 ring-card" />
                <div class="flex flex-wrap items-baseline gap-x-3">
                  <h3 class="font-display text-xl font-semibold"><a href={exploreUrl({ near: nearOf(e.home, e.country) })} target="_blank" rel="noopener" class="hover:text-primary"><Flag country={e.country} class="mr-1.5" />{e.home}</a><span class="text-muted-foreground">{e.country ? `, ${e.country}` : ""}</span></h3>
                  <span class="text-xs text-muted-foreground">{span(e.from, e.to)} · {e.months} months · {n(e.checkins)} checkins · {e.trips} trips · {e.countries} countries</span>
                </div>
                <div class="mt-2 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                  <Mini title="Favourites of this era" rows={(e.favourites ?? []).map((s: any) => [`${s.name}${s.where === "away" ? " ✈" : ""}`, s.era_checkins])} />
                  <Mini title="Go-to spots at home" rows={e.spots.map((s: any) => [s.name, s.era_checkins])} />
                  <Mini title="Cities you spent time in" rows={e.cities.map((c: any) => [c.city, c.checkins])} />
                  <Mini title="Where you travelled" rows={e.travel.map((c: any) => [`${c.city}, ${c.country}`, c.checkins])} />
                </div>
                <Show when={(e.categories ?? []).length}>
                  <div class="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                    <span>Most: </span><For each={e.categories}>{(c: any) => <span class="rounded-full bg-muted px-2 py-0.5">{c.name}</span>}</For>
                    <span class="ml-1">· {e.new_share}% of checkins at new places</span>
                  </div>
                </Show>
              </li>)}</For>
          </ol>
        </Show>
        <Show when={props.years.length}>
          <div class="mt-6">
            <div class="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Your #1 city, year by year</div>
            <div class="flex gap-1.5 overflow-x-auto pb-2">
              <For each={props.years}>{(y: any) => (
                <div class="min-w-28 rounded-xl border p-2.5 text-xs">
                  <div class="font-semibold tabular-nums">{y.year}</div>
                  <div class="truncate font-medium text-primary">{y.cities[0]?.city ?? "—"}</div>
                  <div class="truncate text-muted-foreground">{y.cities.slice(1).map((c: any) => c.city).join(" · ")}</div>
                </div>)}</For>
            </div>
          </div>
        </Show>
      </CardContent></Card>
  );
}

function Mini(props: { title: string; rows: [string, number][] }) {
  return (
    <div class="rounded-xl bg-muted/50 p-3">
      <div class="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{props.title}</div>
      <Show when={props.rows.length} fallback={<div class="text-xs text-muted-foreground">—</div>}>
        <ol class="space-y-1 text-sm"><For each={props.rows}>{([name, v]) =>
          <li class="flex justify-between gap-2"><span class="truncate">{name}</span><span class="tabular-nums text-muted-foreground">{n(v)}</span></li>}</For></ol>
      </Show>
    </div>
  );
}

function Recurring(props: { cities: any[]; regions: any[]; community?: any }) {
  const [by, setBy] = createSignal<"cities" | "regions">("cities");
  const comm = () => new Map((props.community?.cities ?? []).map((c: any) => [c.key, c]));
  const cols: Col[] = [
    { accessorKey: "name", header: () => (by() === "cities" ? "City" : "Region"), cell: (c) => <div><a href={exploreUrl({ near: nearOf(c.getValue(), c.row.original.country) })} target="_blank" rel="noopener" class="font-medium hover:text-primary">{c.getValue()}</a>
      <div class="flex items-center gap-1 text-xs text-muted-foreground"><Flag cc={c.row.original.cc} country={c.row.original.country} />{c.row.original.country}{c.row.original.home ? " · home" : ""}</div></div> },
    { accessorKey: "trips", header: "Trips", meta: { class: "text-right tabular-nums" } },
    { accessorKey: "years", header: "Years", meta: { class: "text-right tabular-nums" } },
    { accessorKey: "checkins", header: "Checkins", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "places", header: "Places", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { id: "span", header: "Since", cell: (c) => <span class="text-xs text-muted-foreground">{date(c.row.original.first, 4)}–{date(c.row.original.last, 4)}</span> },
    { id: "community", header: "Explorers", cell: (c) => { const x: any = comm().get(c.row.original.key);
      return x ? <span class="text-xs tabular-nums">{x.explorers}{x.community_rank ? ` · #${x.community_rank} overall` : ""}</span> : <span class="text-xs text-muted-foreground">—</span>; } },
  ];
  return (
    <Card class="mb-6"><CardHeader title={<span class="flex items-center gap-2"><Plane class="h-4 w-4 text-primary" />Where you keep going back</span>}
        subtitle="Cities and regions you've visited on two or more trips"
        action={<div class="flex rounded-full bg-muted p-1 text-xs">
          <For each={[["cities", "Cities"], ["regions", "Regions"]] as const}>{([k, l]) =>
            <button class={`rounded-full px-3 py-1 ${by() === k ? "bg-card font-medium shadow-sm" : "text-muted-foreground"}`} onClick={() => setBy(k)}>{l}</button>}</For></div>} />
      <CardContent><DataTable data={props[by()]} columns={cols} maxHeight={480} /></CardContent></Card>
  );
}

const METRIC_LABEL: Record<string, string> = { countries: "Countries", cities: "Cities", checkins: "Checkins", places: "Places", trips: "Trips", years: "Years active" };

function VsCommunity(props: { c: any }) {
  return (
    <div class="grid gap-6 lg:grid-cols-2">
      <Card><CardHeader title={<span class="flex items-center gap-2"><Users class="h-4 w-4 text-primary" />You and {n(props.c.members)} explorers</span>}
          subtitle="Your percentile among approved members (100 = the most)" />
        <CardContent class="space-y-3">
          <For each={Object.entries(props.c.percentiles)}>{([k, v]: [string, any]) => (
            <div><div class="mb-1 flex justify-between text-sm"><span>{METRIC_LABEL[k] ?? k}</span>
              <span class="text-xs text-muted-foreground tabular-nums">you {n(v.you)} · median {n(v.median)} · {v.percentile}th percentile</span></div>
              <Progress value={v.percentile} /></div>)}</For>
        </CardContent></Card>
      <Card><CardHeader title="Your cities, through the community's eyes" subtitle="Explorers who've been, your rank there, and the community favourites you've seen" />
        <CardContent class="space-y-2">
          <For each={props.c.cities.slice(0, 10)}>{(c: any) => (
            <div class="flex items-center gap-3 rounded-xl border p-2.5 text-sm">
              <div class="min-w-0 flex-1"><div class="truncate font-medium"><Flag cc={c.cc} country={c.country} class="mr-1.5" />{c.name}<span class="text-muted-foreground">, {c.country}</span></div>
                <div class="text-xs text-muted-foreground">{c.explorers} explorer{c.explorers === 1 ? "" : "s"} · you're #{c.your_rank} by checkins{c.community_rank ? ` · #${c.community_rank} city overall` : ""}</div></div>
              <Show when={c.community_favourites}><div class="text-right text-xs"><div class="font-semibold tabular-nums">{c.favourites_seen}/{c.community_favourites}</div>
                <div class="text-muted-foreground">favourites seen</div></div></Show>
            </div>)}</For>
        </CardContent></Card>
      <Show when={props.c.twins.length}>
        <Card class="lg:col-span-2"><CardHeader title="Explorers who share your cities" subtitle="Public profiles only · compare side by side" />
          <CardContent class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <For each={props.c.twins}>{(t: any) => (
              <Link to="/story/compare/$handle" params={{ handle: t.handle }} class="flex items-center gap-3 rounded-xl border p-3 hover:border-primary/40 hover:bg-muted/50">
                <img src={t.photo || ""} alt="" class="h-9 w-9 rounded-full bg-muted object-cover" />
                <div class="min-w-0 flex-1"><div class="truncate font-medium">{t.name}</div>
                  <div class="truncate text-xs text-muted-foreground">{t.shared} shared · {t.cities.join(", ")}</div></div>
              </Link>)}</For>
          </CardContent></Card>
      </Show>
    </div>
  );
}

/** Every place you've lived: all the stretches you spent there, how long in total, and your go-to spots. */
function Lived(props: { lived: any[] }) {
  const geo = () => ({ type: "FeatureCollection", features: props.lived.map((h: any) => ({ type: "Feature",
    geometry: { type: "Point", coordinates: [h.lng, h.lat] },
    properties: { id: h.home, name: h.home, category: `${h.months} months`, city: h.country ?? "", n: h.months, private: 0 } })) });
  const years = (m: number) => m >= 12 ? `${Math.round(m / 1.2) / 10} years` : `${m} months`;
  return (
    <Show when={props.lived.length}>
      <section class="poster-band mb-6 rounded-[24px] p-5 text-white md:p-6" data-testid="lived">
        <div class="eyebrow text-mint"><MapPin class="mr-1 inline h-3.5 w-3.5" />Places you lived</div>
        <h2 class="font-display mt-1 text-3xl font-semibold">{props.lived.length} home{props.lived.length === 1 ? "" : "s"}, and the spots you made your own</h2>
        <p class="mt-1 text-sm text-white/65">Longest first. Stays under about five weeks count as travel, not a home.</p>
        <div class="mt-4 grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <div class="overflow-hidden rounded-xl ring-1 ring-white/10"><MapView data={geo() as any} mode="checkins" height={380} fitOnData /></div>
          <div class="max-h-[380px] space-y-3 overflow-auto pr-1">
            <For each={props.lived}>{(h: any, i) => (
              <div class={`rounded-xl p-3 ring-1 ${i() === 0 ? "bg-white/15 ring-mint/50" : "bg-white/5 ring-white/10"}`}>
                <div class="flex flex-wrap items-baseline justify-between gap-2">
                  <div class="font-semibold"><Flag country={h.country} class="mr-1.5" />{h.home}<span class="text-white/60">{h.country ? `, ${h.country}` : ""}</span></div>
                  <div class="text-xs text-white/60">{years(h.months)} · {n(h.checkins)} checkins</div>
                </div>
                <div class="mt-1 flex flex-wrap gap-1"><For each={h.stints}>{(s: any) =>
                  <span class="rounded-full bg-white/10 px-2 py-0.5 text-[11px] tabular-nums">{span(s.from, s.to)}</span>}</For></div>
                <Show when={h.spots.length}><div class="mt-2 truncate text-xs text-white/60">Go-to: {h.spots.slice(0, 5).map((p: any) => p.name).join(" · ")}</div></Show>
              </div>)}</For>
          </div>
        </div>
      </section>
    </Show>
  );
}

function LovedCities(props: { rows: any[] }) {
  const cols: Col[] = [
    { accessorKey: "name", header: "City", cell: (c) => <div><a href={exploreUrl({ near: nearOf(c.getValue(), c.row.original.country) })} target="_blank" rel="noopener" class="font-medium hover:text-primary">{c.getValue()}</a>
      <div class="flex items-center gap-1 text-xs text-muted-foreground"><Flag cc={c.row.original.cc} country={c.row.original.country} />{c.row.original.country}{c.row.original.home ? " · lived here" : ""}</div></div> },
    { accessorKey: "days", header: "Days", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "trips", header: "Trips", meta: { class: "text-right tabular-nums" } },
    { accessorKey: "years", header: "Years", meta: { class: "text-right tabular-nums" } },
    { accessorKey: "places", header: "Places", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
  ];
  return (
    <Card><CardHeader title={<span class="flex items-center gap-2"><Heart class="h-4 w-4 text-primary" />Cities you loved</span>}
        subtitle="Where you keep returning and spend the most days" />
      <CardContent><DataTable data={props.rows} columns={cols} maxHeight={420} search={false} /></CardContent></Card>
  );
}

function Unloved(props: { rows: any[]; synced: boolean }) {
  const cols: Col[] = [
    { accessorKey: "name", header: "Place", cell: (c) => <div><GmapsLink id={c.row.original.id} name={c.row.original.name} class="mr-1 align-[-2px]" /><a href={venueUrl(c.row.original.id)} target="_blank" rel="noopener" class="font-medium hover:text-primary">{c.getValue()}</a>
      <div class="text-xs text-muted-foreground">{c.row.original.category}{c.row.original.city ? ` · ${c.row.original.city}` : ""}</div></div> },
    { accessorKey: "checkins", header: "Checkins", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "years", header: "Years", meta: { class: "text-right tabular-nums" } },
  ];
  return (
    <Card><CardHeader title={<span class="flex items-center gap-2"><Meh class="h-4 w-4 text-primary" />Places you go a lot but never loved</span>}
        subtitle="5+ visits, never liked or saved, on no list you follow — the necessities and the habits" />
      <CardContent><Show when={props.synced} fallback={<p class="py-6 text-center text-sm text-muted-foreground">Waiting for your likes and saves to sync — until then every regular would look unloved.</p>}>
        <DataTable data={props.rows} columns={cols} maxHeight={420} search={false} /></Show></CardContent></Card>
  );
}

const TREND_METRICS: [string, string, (v: number) => string][] = [
  ["checkins", "Checkins", (v) => n(v)], ["new_share", "New places %", (v) => `${v}%`], ["away_share", "Away from home %", (v) => `${v}%`],
  ["countries", "Countries", (v) => n(v)], ["days_away", "Days on trips", (v) => n(v)], ["active_days", "Days with checkins", (v) => n(v)],
];

/** How your travel changed year by year, with home eras shaded behind the bars. */
function Trends(props: { rows: any[]; eras: any[] }) {
  const [metric, setMetric] = createSignal("checkins");
  const m = () => TREND_METRICS.find((x) => x[0] === metric())!;
  const max = () => Math.max(1, ...props.rows.map((r) => r[metric()] ?? 0));
  const homeIn = (y: number) => [...props.eras].reverse().find((e: any) => Number(e.from.slice(0, 4)) <= y)?.home ?? "";
  const peak = (k: string) => props.rows.reduce((b, r) => (r[k] > (b?.[k] ?? -1) ? r : b), null as any);
  const cols: Col[] = [
    { accessorKey: "year", header: "Year", cell: (c) => <span class="font-semibold tabular-nums">{c.getValue()}</span> },
    { id: "home", header: "Home", cell: (c) => <span class="text-xs">{homeIn(c.row.original.year)}</span> },
    { accessorKey: "checkins", header: "Checkins", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "new_share", header: "New", cell: (c) => `${c.getValue()}%`, meta: { class: "text-right tabular-nums" } },
    { accessorKey: "away_share", header: "Away", cell: (c) => `${c.getValue()}%`, meta: { class: "text-right tabular-nums" } },
    { accessorKey: "countries", header: "Countries", meta: { class: "text-right tabular-nums" } },
    { accessorKey: "trips", header: "Trips", meta: { class: "text-right tabular-nums" } },
    { accessorKey: "top_category", header: "Most", cell: (c) => <span class="text-xs">{c.getValue() ?? "—"}</span> },
    { id: "fav", header: "Favourite of the year", cell: (c) => c.row.original.favourite
      ? <span class="text-xs"><b>{c.row.original.favourite.name}</b>{c.row.original.favourite.city ? ` · ${c.row.original.favourite.city}` : ""} · {c.row.original.favourite.checkins}×</span> : "—" },
  ];
  return (
    <Show when={props.rows.length > 1}>
      <Card class="mb-6"><CardHeader title={<span class="flex items-center gap-2"><Sparkles class="h-4 w-4 text-primary" />Trends</span>}
          subtitle={<>Busiest year {peak("checkins")?.year} · most countries {peak("countries")?.year} ({peak("countries")?.countries}) · most adventurous {peak("new_share")?.year} ({peak("new_share")?.new_share}% new places) · most time away {peak("days_away")?.year} ({n(peak("days_away")?.days_away ?? 0)} days)</>} />
        <CardContent>
          <div class="mb-3 flex flex-wrap gap-1.5">
            <For each={TREND_METRICS}>{([k, l]) => <button onClick={() => setMetric(k)}
              class={`rounded-full px-3 py-1 text-xs ring-1 ring-border ${metric() === k ? "vibrant text-white ring-0" : "hover:bg-muted"}`}>{l}</button>}</For>
          </div>
          <div class="flex h-44 items-end gap-1 overflow-x-auto rounded-xl border bg-card px-2 pb-1 pt-3">
            <For each={props.rows}>{(r: any, i) => {
              const changed = () => i() > 0 && homeIn(r.year) !== homeIn(props.rows[i() - 1].year);
              return (
                <div class={`group flex h-full min-w-7 flex-1 flex-col items-center justify-end gap-1 ${changed() ? "border-l border-dashed border-primary/40" : ""}`}
                  title={`${r.year} · ${homeIn(r.year)} · ${m()[1]}: ${m()[2](r[metric()] ?? 0)}`}>
                  <span class="text-[9px] tabular-nums text-muted-foreground opacity-0 group-hover:opacity-100">{m()[2](r[metric()] ?? 0)}</span>
                  <span class="w-full rounded-t bg-primary/60 group-hover:bg-primary" style={{ height: `${Math.max(2, (75 * (r[metric()] ?? 0)) / max())}%` }} />
                  <span class="text-[9px] tabular-nums text-muted-foreground">{String(r.year).slice(2)}</span>
                </div>);
            }}</For>
          </div>
          <p class="mb-4 mt-1 text-[11px] text-muted-foreground">Dashed lines mark a move to a new home.</p>
          <DataTable data={[...props.rows].reverse()} columns={cols} maxHeight={420} search={false} />
        </CardContent></Card>
    </Show>
  );
}
