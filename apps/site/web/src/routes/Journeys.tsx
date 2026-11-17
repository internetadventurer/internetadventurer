import { ExportLinks, viewOf } from "~/components/ExportLinks";
import { GmapsLink } from "~/components/GmapsLink";
import { Reveal } from "~/components/Reveal";
import { Flag } from "~/components/Flag";
import { useMutation, useQuery, useQueryClient } from "@tanstack/solid-query";
import { exploreUrl } from "~/lib/fsq";
import { ExploreLink } from "~/components/FsqLink";
import { venueUrl } from "~/lib/fsq";
import { Link, useNavigate, useSearch } from "@tanstack/solid-router";
import { createMemo, createSignal, For, Show } from "solid-js";
import { BedDouble, Compass, ExternalLink, Plane, Utensils } from "@lucide/solid";
import { get, post, errText } from "~/lib/api";
import { cn, n } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Badge } from "~/components/ui/badge";
import { Skeleton } from "~/components/ui/skeleton";
import { PageHeader } from "~/components/Stat";
import { MapView } from "~/components/MapView";
import { GoogleMapsShare } from "~/components/GoogleMapsShare";
import { TripPlanner } from "~/components/TripPlanner";

const LABEL: Record<string, string> = { top50: "Greatest wonder", wonders: "Wonder of the world", nature_regions: "Nature region",
  us_national_parks: "US national park", us_state_parks: "State park", world_national_parks: "National park", unesco: "UNESCO",
  monuments: "Monument", art_museums: "Art museum", gardens: "Garden", wd_museums: "Art museum", wd_gardens: "Garden", wd_monuments: "Landmark" };
const CONTS: [string, string][] = [["NA", "North America"], ["SA", "South America"], ["EU", "Europe"], ["AS", "Asia"], ["AF", "Africa"], ["OC", "Oceania"]];
const CONT_NAME = Object.fromEntries(CONTS) as Record<string, string>;

/** Next journeys: regions ranked by what's left to explore, each with a route of must-sees and places to eat and stay. */
export default function Journeys() {
  const search = useSearch({ from: "/journeys" }) as () => { id?: string };
  const navigate = useNavigate();
  const q = useQuery(() => ({ queryKey: ["journeys"], queryFn: () => get("/api/v1/journeys") }));
  const [cont, setCont] = createSignal("");
  const all = () => q.data?.regions ?? [];
  const regions = () => all().filter((r: any) => !cont() || r.continent === cont());
  const cur = createMemo(() => regions().find((r: any) => r.id === search().id) ?? regions()[0]);
  return (
    <Show when={q.data} fallback={<Skeleton class="h-96" />}>
      <PageHeader title={<>Next <span class="vibrant-text">journeys</span></>}
        subtitle="Your 50 best next trips, on every continent: the wonders, parks, museums and gardens you haven't seen yet, grouped into trip-sized regions. Tell it how long you have, from a week to six months, and get a route with every stop explained."
        actions={<Link to="/wonders" class="text-sm font-medium text-primary">All wonders →</Link>} />
      <Show when={all().length} fallback={<Card class="p-10 text-center text-sm text-muted-foreground">Recommendations appear once the Wonders collections have loaded.</Card>}>
        <TripPlanner regions={all()} />
        <div class="mb-3 mt-6 flex flex-wrap gap-1.5" role="tablist" aria-label="Continent">
          <For each={[["", "All"], ...CONTS] as [string, string][]}>{([k, l]) => (
            <Show when={!k || q.data!.continents?.[k]}>
              <button role="tab" aria-selected={cont() === k ? "true" : "false"} onClick={() => setCont(k)}
                class={cn("rounded-full px-3 py-1.5 text-xs font-medium", cont() === k ? "aurora" : "ring-1 ring-border text-muted-foreground hover:bg-muted")}>
                {l} <span class="opacity-60">{k ? q.data!.continents[k] : all().length}</span></button>
            </Show>)}</For>
        </div>
        <div class="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <Card><CardHeader title="Top 50 journeys" subtitle="At least one on every continent · click one for the plan" />
            <CardContent class="max-h-[80vh] divide-y overflow-auto p-0" data-testid="journey-list">
              <For each={regions()}>{(r: any) => (
                <button onClick={() => navigate({ to: "/journeys", search: { id: r.id } as any })}
                  class={cn("flex w-full items-start gap-3 px-5 py-3 text-left hover:bg-muted/50", cur()?.id === r.id && "bg-primary/5 shadow-[inset_3px_0_0_var(--emerald)]")}>
                  <span class={cn("grid h-8 w-8 shrink-0 place-items-center rounded-lg text-sm font-bold", r.rank <= 3 ? "vibrant text-primary-foreground" : "bg-muted text-muted-foreground")}>{r.rank}</span>
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-1.5 truncate font-medium"><Flag cc={r.cc} />{r.where}</div>
                    <div class="truncate text-xs text-muted-foreground">{r.stops.slice(0, 3).map((s: any) => s.name).join(" · ")}</div>
                    <div class="mt-1 flex flex-wrap gap-1 text-[11px] text-muted-foreground">
                      <span>{r.left} to see</span><span>· {r.days_range ? `${r.days_range[0]}–${r.days_range[1]}` : r.days} days</span>
                      <Show when={r.continent_pick}><Badge variant="outline">best in {CONT_NAME[r.continent] ?? r.continent}</Badge></Show>
                      <Show when={r.distance_km != null}><span>· {n(r.distance_km)} km away</span></Show>
                      <Show when={r.saved}><span>· {n(r.saved)} saved</span></Show>
                      <Show when={r.long_haul}><Badge variant="outline">long-haul</Badge></Show>
                      <Show when={r.plan?.selected}><Badge variant="ok">saved list</Badge></Show>
                    </div>
                  </div>
                  <span class="text-sm font-semibold tabular-nums text-primary">{r.score}</span>
                </button>)}</For>
            </CardContent></Card>
          <Reveal on={cur()?.where ?? null}><Show when={cur()}>{(r) => <Plan r={r()} />}</Show></Reveal>
        </div>
      </Show>
    </Show>
  );
}

function Plan(props: { r: any }) {
  const qc = useQueryClient();
  const [note, setNote] = createSignal("");
  const act = useMutation(() => ({
    mutationFn: (on: boolean) => on ? post(`/api/v1/journeys/${props.r.id}/publish`)
      : fetch(`/api/v1/journeys/${props.r.id}/publish`, { method: "DELETE" }).then((x) => x.json()),
    onSuccess: (_d, on) => { setNote(on ? "Saving — the must-sees are matched to Foursquare and added over the next few minutes." : "Stopped updating; the list stays on Foursquare.");
      qc.invalidateQueries({ queryKey: ["journeys"] }); },
    onError: (e: any) => setNote(errText(e)),
  }));
  const geo = () => ({ type: "FeatureCollection", features: [
    ...props.r.stops.map((s: any) => ({ type: "Feature", geometry: { type: "Point", coordinates: [s.lng, s.lat] },
      properties: { id: `${s.order}`, name: `${s.order}. ${s.name}`, category: LABEL[s.collections[0].collection] ?? "", city: s.state ?? s.country ?? "",
        visited: false, rank: s.order, rating: "", ratings: 0 } })),
    ...[...props.r.eat, ...props.r.stay].map((x: any) => ({ type: "Feature", geometry: { type: "Point", coordinates: [x.lng, x.lat] },
      properties: { id: x.id, name: x.name, category: x.category ?? "", city: x.city ?? "", visited: true, rating: "", ratings: 0 } })),
  ] });
  return (
    <Card><CardContent class="space-y-4 pt-5">
      <div class="flex flex-wrap items-start gap-3">
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">#{props.r.rank} · {props.r.where}
            <ExploreLink compact ll={[props.r.lat, props.r.lng]} label="Explore on Foursquare" /></div>
          <h2 class="font-display text-2xl font-semibold">{props.r.name.split(": ")[1] ?? props.r.name}</h2>
          <p class="text-sm text-muted-foreground">{props.r.days_range ? `${props.r.days_range[0]}–${props.r.days_range[1]}` : props.r.days} days · {props.r.left} places to see · {n(props.r.route_km)} km route
            {props.r.distance_km != null ? ` · ${n(props.r.distance_km)} km from home` : ""} · you've seen {props.r.seen} wonders here ({props.r.seen_pct}%)</p>
        </div>
        <ExportLinks href={(f) => `/journeys/export.${f}?id=${encodeURIComponent(props.r.id)}`} name={`Next journey - ${props.r.where}`}
          view={viewOf(props.r.stops)} />
        <GoogleMapsShare name={`Next journey ${props.r.where}`} groups={[{ name: props.r.where,
          points: props.r.stops.map((s: any) => ({ name: s.name, lat: s.lat, lng: s.lng, note: s.collections.map((c: any) => LABEL[c.collection]).filter(Boolean).join(", ") })) }]} />
        <Show when={props.r.plan?.url}><a href={props.r.plan.url} target="_blank" rel="noopener" class="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs ring-1 ring-border hover:bg-muted">
          <ExternalLink class="h-3.5 w-3.5" />On Foursquare · {n(props.r.plan.published)}</a></Show>
        <Show when={props.r.plan?.selected} fallback={<Button size="sm" disabled={act.isPending} onClick={() => act.mutate(true)}><Compass class="h-4 w-4" />Save as Foursquare list</Button>}>
          <Button size="sm" variant="ghost" disabled={act.isPending} onClick={() => act.mutate(false)}>Stop updating</Button></Show>
      </div>
      <Show when={note()}><p role="status" class="text-xs text-muted-foreground">{note()} <Show when={/Turn on/.test(note())}><Link to="/account" class="text-primary underline">Account</Link></Show></p></Show>
      <MapView data={geo() as any} mode="places" height={360} ranked fitOnData />
      <Show when={props.r.areas?.length}>
        <div class="rounded-xl bg-primary/5 p-3 text-sm">
          <div class="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">A big region · plan it loosely, by area</div>
          <ol class="flex flex-wrap gap-x-2 gap-y-1">
            <For each={props.r.areas}>{(a: any, i) => <li>{i() + 1}. {a.name} <span class="text-xs text-muted-foreground">~{a.days}d</span>{i() < props.r.areas.length - 1 ? " →" : ""}</li>}</For>
          </ol>
        </div>
      </Show>
      <div>
        <div class="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Route · must-sees in order</div>
        <ol class="space-y-1.5">
          <For each={props.r.stops}>{(s: any) => (
            <li class="flex items-center gap-3 rounded-xl border p-2.5 text-sm">
              <span class="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-muted text-xs font-bold tabular-nums">{s.order}</span>
              <div class="min-w-0 flex-1"><a href={exploreUrl({ ll: [s.lat, s.lng], q: s.name })} target="_blank" rel="noopener" class="block truncate font-medium hover:text-primary">{s.name}</a>
                <div class="flex flex-wrap gap-1 text-[11px] text-muted-foreground">
                  <For each={[...new Set(s.collections.map((c: any) => LABEL[c.collection] ?? c.collection))]}>{(l) => <span class="rounded-full bg-muted px-1.5">{String(l)}</span>}</For>
                  <span class="inline-flex items-center gap-1"><Flag cc={s.cc} country={s.country} />{s.state ? `${s.state}, ` : ""}{s.country}</span></div></div>
              <GmapsLink name={s.name} lat={s.lat} lng={s.lng} />
              <ExploreLink compact ll={[s.lat, s.lng]} label="Nearby" />
              <span class="shrink-0 text-xs text-muted-foreground">{s.days} day{s.days === 1 ? "" : "s"}</span>
            </li>)}</For>
        </ol>
      </div>
      <div class="grid gap-4 md:grid-cols-2">
        <Spots title="Where to eat" icon={<Utensils class="h-3.5 w-3.5" />} rows={props.r.eat} empty="Save restaurants here on Foursquare and they'll show up."
          more={exploreUrl({ ll: [props.r.stops[0].lat, props.r.stops[0].lng], cat: "food" })} />
        <Spots title="Where to stay" icon={<BedDouble class="h-3.5 w-3.5" />} rows={props.r.stay} empty="No saved hotels near these stops yet."
          more={exploreUrl({ ll: [props.r.stops[0].lat, props.r.stops[0].lng], q: "Hotel" })} />
      </div>
      <p class="flex items-center gap-1.5 text-xs text-muted-foreground"><Plane class="h-3.5 w-3.5" />Ranked by the wonders left here (greatest wonders count most), {n(props.r.saved)} places you saved, {n(props.r.community)} community favourites, and distance from home.</p>
    </CardContent></Card>
  );
}

function Spots(props: { title: string; icon: any; rows: any[]; empty: string; more?: string }) {
  return (
    <div class="rounded-xl bg-muted/50 p-3">
      <div class="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{props.icon}{props.title}</div>
      <Show when={props.rows.length} fallback={<div class="text-xs text-muted-foreground">{props.empty}</div>}>
        <ul class="space-y-1 text-sm"><For each={props.rows}>{(x: any) => (
          <li class="flex items-baseline justify-between gap-2"><GmapsLink id={x.id} name={x.name} /><a href={venueUrl(x.id)} target="_blank" rel="noopener" class="min-w-0 flex-1 truncate font-medium hover:text-primary">{x.name}</a>
            <span class="shrink-0 text-[11px] text-muted-foreground">{x.why === "saved" ? "you saved" : "explorers love"}</span></li>)}</For></ul>
      </Show>
      <Show when={props.more}><a href={props.more} target="_blank" rel="noopener" class="mt-2 inline-block text-xs text-primary hover:underline">Find more on Foursquare ↗</a></Show>
    </div>
  );
}
