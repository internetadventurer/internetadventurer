import { ExportLinks, viewOf } from "~/components/ExportLinks";
import { GmapsLink } from "~/components/GmapsLink";
/** Plan a trip of 1 week to 6 months through your Next journeys: a route with every leg and stop explained, saved plans,
 * and hand-offs to Google Maps and Foursquare. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/solid-query";
import { Link, useNavigate } from "@tanstack/solid-router";
import { createSignal, For, Show } from "solid-js";
import { BedDouble, Bookmark, CalendarDays, Car, ExternalLink, Plane, Route, Sparkles, Train, Trash2, Utensils } from "@lucide/solid";
import { get, post, errText } from "~/lib/api";
import { venueUrl, exploreUrl } from "~/lib/fsq";
import { n } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Badge } from "~/components/ui/badge";
import { Flag } from "~/components/Flag";
import { GoogleMapsShare } from "~/components/GoogleMapsShare";
import { MapView } from "~/components/MapView";

const PRESETS: [number, string][] = [[7, "1 week"], [14, "2 weeks"], [21, "3 weeks"], [30, "1 month"], [61, "2 months"], [91, "3 months"], [183, "6 months"]];
const length = (d: number) => d >= 28 ? `${Math.round(d / 30.4)} month${Math.round(d / 30.4) === 1 ? "" : "s"}` : `${Math.round(d / 7)} week${Math.round(d / 7) === 1 ? "" : "s"}`;

export function TripPlanner(props: { regions: any[] }) {
  const qc = useQueryClient();
  const [days, setDays] = createSignal(14);
  const [start, setStart] = createSignal("");
  const [shown, setShown] = createSignal<any>(null);   // { plan, id? }
  const [note, setNote] = createSignal("");
  const saved = useQuery(() => ({ queryKey: ["trip-plans"], queryFn: () => get("/api/v1/journeys/plans") }));
  const gen = useMutation(() => ({ mutationFn: () => post("/api/v1/journeys/plan", { days: days(), start: start() || null }),
    onSuccess: (r: any) => { setShown({ plan: r.plan }); setNote(""); }, onError: (e) => setNote(errText(e)) }));
  const save = useMutation(() => ({ mutationFn: () => post("/api/v1/journeys/plans", { days: days(), start: start() || null }),
    onSuccess: (r: any) => { setShown({ plan: r.plan, id: r.id }); setNote("Saved to your plans."); qc.invalidateQueries({ queryKey: ["trip-plans"] }); },
    onError: (e) => setNote(errText(e)) }));
  const del = useMutation(() => ({ mutationFn: (id: string) => fetch(`/api/v1/journeys/plans/${id}`, { method: "DELETE" }).then((r) => r.json()),
    onSuccess: (_r, id) => { if (shown()?.id === id) setShown(null); qc.invalidateQueries({ queryKey: ["trip-plans"] }); } }));
  const publish = useMutation(() => ({ mutationFn: (id: string) => post(`/api/v1/journeys/plans/${id}/publish`),
    onSuccess: () => { setNote("Publishing — the must-sees are matched to Foursquare and added over the next few minutes."); qc.invalidateQueries({ queryKey: ["trip-plans"] }); },
    onError: (e) => setNote(errText(e)) }));
  return (
    <Card data-testid="trip-planner">
      <CardHeader title={<><Route class="mr-1.5 inline h-4 w-4" />Plan a trip</>}
        subtitle="Pick how long you have. You get a route through your best unseen regions, with every stop explained." />
      <CardContent class="space-y-4">
        <div class="flex flex-wrap items-end gap-4">
          <div class="min-w-64 flex-1">
            <label class="text-xs font-semibold uppercase tracking-wider text-muted-foreground" for="trip-days">How long · <span class="text-foreground">{length(days())} ({days()} days)</span></label>
            <input id="trip-days" type="range" min="7" max="183" value={days()} onInput={(e) => setDays(Number(e.currentTarget.value))} class="mt-2 w-full accent-[var(--emerald)]" />
            <div class="mt-1 flex flex-wrap gap-1">
              <For each={PRESETS}>{([d, l]) => (
                <button onClick={() => setDays(d)} class={`rounded-full px-2.5 py-1 text-xs ${days() === d ? "aurora" : "ring-1 ring-border text-muted-foreground hover:bg-muted"}`}>{l}</button>
              )}</For>
            </div>
          </div>
          <label class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Start in
            <select value={start()} onChange={(e) => setStart(e.currentTarget.value)} class="mt-1 block w-64 rounded-lg border bg-background px-2 py-1.5 text-sm normal-case tracking-normal text-foreground">
              <option value="">Let it choose the best start</option>
              <For each={props.regions}>{(r: any) => <option value={r.id}>#{r.rank} {r.where}</option>}</For>
            </select></label>
          <Button disabled={gen.isPending} onClick={() => gen.mutate()}><Sparkles class="h-4 w-4" />{gen.isPending ? "Planning…" : "Plan my trip"}</Button>
        </div>
        <Show when={note()}><p role="status" class="text-xs text-muted-foreground">{note()} <Show when={/Turn on/.test(note())}><Link to="/account" class="text-primary underline">Account</Link></Show></p></Show>
        <Show when={(saved.data?.plans ?? []).length}>
          <div class="flex flex-wrap items-center gap-2 text-sm">
            <span class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Your plans</span>
            <For each={saved.data!.plans}>{(p: any) => (
              <span class="inline-flex items-center gap-1 rounded-full ring-1 ring-border">
                <button class="px-3 py-1 hover:text-primary" onClick={() => setShown({ plan: p.plan, id: p.id })}>{p.plan.title}</button>
                <button aria-label={`Delete ${p.plan.title}`} class="pr-2 text-muted-foreground hover:text-bad" onClick={() => del.mutate(p.id)}><Trash2 class="h-3.5 w-3.5" /></button>
              </span>)}</For>
          </div>
        </Show>
        <Show when={shown()}>{(s) => <TripView plan={s().plan} id={s().id} list={saved.data?.plans?.find((p: any) => p.id === s().id)?.list}
          onSave={() => save.mutate()} saving={save.isPending} onPublish={(id) => publish.mutate(id)} publishing={publish.isPending} />}</Show>
      </CardContent>
    </Card>
  );
}

function Arrive(props: { a: any }) {
  const Icon = props.a.by === "flight" ? Plane : props.a.by === "drive" ? Car : Train;
  return (
    <div class="flex items-center gap-2 py-1 pl-3 text-xs text-muted-foreground"><Icon class="h-3.5 w-3.5" />
      {props.a.by === "drive" ? "Drive" : props.a.by === "flight" ? "Fly" : "Train or short flight"} ~{n(props.a.km)} km from {props.a.from}
      {props.a.days ? ` · ${props.a.days === 0.5 ? "half a day" : `${props.a.days} day${props.a.days === 1 ? "" : "s"}`} of travel` : ""}</div>
  );
}

function TripView(props: { plan: any; id?: string; list?: any; onSave: () => void; saving: boolean; onPublish: (id: string) => void; publishing: boolean }) {
  const p = () => props.plan;
  const navigate = useNavigate();
  const [agendaErr, setAgendaErr] = createSignal("");
  // a saved route becomes a planned trip: days, bookings and a packing list, to share and tick off
  const agenda = async () => {
    setAgendaErr("");
    try { const r = await post("/api/v1/plans", { from_plan: props.id }); navigate({ to: "/plans/$id", params: { id: r.id } }); }
    catch (e) { setAgendaErr(errText(e)); }
  };
  const geo = () => ({ type: "FeatureCollection", features: p().legs.flatMap((l: any) => l.stops).map((s: any, i: number) => ({ type: "Feature",
    geometry: { type: "Point", coordinates: [s.lng, s.lat] }, properties: { id: `${i + 1}`, name: `${i + 1}. ${s.name}`, category: s.why[0] ?? "",
      city: s.state ?? s.country ?? "", visited: false, rank: i + 1, rating: "", ratings: 0 } })) });
  const offset = (i: number) => p().legs.slice(0, i).reduce((a: number, l: any) => a + l.stops.length, 0);
  return (
    <div class="space-y-4 rounded-2xl border p-4" data-testid="trip-plan">
      <div class="flex flex-wrap items-start gap-3">
        <div class="min-w-0 flex-1">
          <h3 class="font-display text-2xl font-semibold">{p().title}</h3>
          <p class="text-sm text-muted-foreground">{p().days} days · {p().stops} must-sees · {p().legs.length} regions · ~{n(p().km)} km
            <span class="ml-2 inline-flex gap-0.5 align-middle">{p().countries.map((c: string) => <Flag cc={c} />)}</span></p>
        </div>
        <Show when={props.id}><ExportLinks href={(f) => `/journeys/export.${f}?plan=${props.id}`} name={p().title}
          view={viewOf(p().legs.flatMap((l: any) => l.stops))} /></Show>
        <GoogleMapsShare name={p().title} groups={p().legs.map((l: any) => ({ name: l.where,
          points: l.stops.map((s: any) => ({ name: s.name, lat: s.lat, lng: s.lng, note: s.why.join("; ") })) }))} />
        <Show when={props.id} fallback={<Button size="sm" variant="outline" disabled={props.saving} onClick={props.onSave}><Bookmark class="h-4 w-4" />Save plan</Button>}>
          <Show when={props.list?.url}><a href={props.list.url} target="_blank" rel="noopener" class="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs ring-1 ring-border hover:bg-muted">
            <ExternalLink class="h-3.5 w-3.5" />On Foursquare · {n(props.list.published)}</a></Show>
          <Show when={!props.list}><Button size="sm" disabled={props.publishing} onClick={() => props.onPublish(props.id!)}>Save as Foursquare list</Button></Show>
          <Button size="sm" variant="outline" onClick={agenda} data-testid="make-agenda"><CalendarDays class="h-4 w-4" />Day-by-day agenda</Button>
        </Show>
        <Show when={agendaErr()}><p role="alert" class="w-full text-xs text-bad">{agendaErr()}</p></Show>
      </div>
      <ul class="space-y-1 rounded-xl bg-primary/5 p-3 text-sm">
        <For each={p().summary}>{(t: string) => <li class="flex gap-2"><Sparkles class="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />{t}</li>}</For>
      </ul>
      <MapView data={geo() as any} mode="places" height={340} ranked fitOnData />
      <ol class="space-y-3">
        <For each={p().legs}>{(l: any, i) => (
          <li>
            <Show when={l.arrive}><Arrive a={l.arrive} /></Show>
            <div class="rounded-xl border p-3">
              <div class="flex flex-wrap items-baseline gap-2">
                <span class="grid h-6 w-6 place-items-center rounded-md bg-muted text-xs font-bold">{i() + 1}</span>
                <span class="inline-flex items-center gap-1.5 font-semibold"><Flag cc={l.cc} />{l.where}</span>
                <span class="text-xs text-muted-foreground">{l.days} days</span>
                <Show when={l.fuzzy}><Badge variant="outline">plan loosely</Badge></Show>
                <Show when={l.dropped}><span class="text-xs text-muted-foreground">· {l.dropped} more if you have time</span></Show>
              </div>
              <p class="mt-1 text-sm text-muted-foreground">Why here: {l.why.join("; ")}.</p>
              <Show when={l.areas?.length}><p class="mt-1 text-xs text-muted-foreground">Bases: {l.areas.map((a: any) => `${a.name} (~${a.days}d)`).join(" → ")}</p></Show>
              <ol class="mt-2 space-y-1">
                <For each={l.stops}>{(s: any, j) => (
                  <li class="flex gap-2 text-sm"><span class="w-6 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{offset(i()) + j() + 1}.</span>
                    <div class="min-w-0"><a href={exploreUrl({ ll: [s.lat, s.lng], q: s.name })} target="_blank" rel="noopener" class="font-medium hover:text-primary">{s.name}</a>
                      <GmapsLink name={s.name} lat={s.lat} lng={s.lng} class="ml-1 align-[-2px]" />
                      <span class="text-xs text-muted-foreground"> · {s.why.join("; ")}</span></div></li>)}</For>
              </ol>
              <Show when={l.eat.length || l.stay.length}>
                <div class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                  <Show when={l.eat.length}><span class="inline-flex items-center gap-1"><Utensils class="h-3 w-3" />{l.eat.map((x: any) => <a href={venueUrl(x.id)} target="_blank" rel="noopener" class="mr-1.5 hover:text-primary">{x.name}</a>)}</span></Show>
                  <Show when={l.stay.length}><span class="inline-flex items-center gap-1"><BedDouble class="h-3 w-3" />{l.stay.map((x: any) => <a href={venueUrl(x.id)} target="_blank" rel="noopener" class="mr-1.5 hover:text-primary">{x.name}</a>)}</span></Show>
                </div>
              </Show>
            </div>
          </li>)}</For>
      </ol>
    </div>
  );
}
