/**
 * /tours and /tours/$id: themed tours. Built-in tours from open data (every US national park, battlefields and forts,
 * every MLB ballpark, Route 66, dark sky parks…), tours members made and published, and each tour's public page: a map,
 * the stops in order, its source and the best season. Signed-in members see their progress (stops tick themselves off
 * from checkins and imported history), tick stops by hand, start a tour, make it their own or plan a trip from it.
 */
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { Link, useNavigate, useParams } from "@tanstack/solid-router";
import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { Check, CircleCheck, Copy, Flag as FlagIcon, Globe2, Navigation, Plus, Route as RouteIcon, Trash2, Users } from "@lucide/solid";
import { del, errText, get, patch, post, put } from "~/lib/api";
import { approved, LOGIN, useSession } from "~/lib/session";
import { n } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Badge } from "~/components/ui/badge";
import { Skeleton } from "~/components/ui/skeleton";
import { PageHeader } from "~/components/Stat";
import { MapView } from "~/components/MapView";
import { ExportLinks, viewOf } from "~/components/ExportLinks";
import { GmapsLink } from "~/components/GmapsLink";
import { Flag } from "~/components/Flag";
import { BestTime } from "~/components/BestTime";
import { PlaceSearch } from "~/components/PlaceSearch";

const bar = (pct: number) => <div class="h-1.5 w-full overflow-hidden rounded-full bg-muted"><div class="vibrant h-full" style={{ width: `${Math.min(100, pct)}%` }} /></div>;
const dateOf = (t: number | null) => (t ? new Date(t * 1000).toLocaleDateString(undefined, { year: "numeric", month: "short" }) : "");

/** Every tour: yours first (when signed in), the built-in ones by theme, and the community's. */
export default function Tours() {
  const ses = useSession();
  const navigate = useNavigate();
  const q = useQuery(() => ({ queryKey: ["tours"], queryFn: () => get("/api/v1/public/tours") }));
  const [mine, setMine] = createSignal<any>(null);
  // members only: loaded into a signal, so visitors and pending members never wait on it
  createEffect(() => approved(ses.data), (ok) => { if (ok) get("/api/v1/tours/mine").then(setMine).catch(() => setMine(null)); });
  const themes = createMemo(() => [...new Set<string>((q.data?.tours ?? []).map((t: any) => t.theme))]);
  const [title, setTitle] = createSignal(""), [ordered, setOrdered] = createSignal(false), [err, setErr] = createSignal("");
  const make = async (e: Event) => {
    e.preventDefault(); setErr("");
    try { const r = await post("/api/v1/tours", { title: title(), ordered: ordered() }); navigate({ to: "/tours/$id", params: { id: r.id } }); }
    catch (x) { setErr(errText(x)); }
  };
  return (
    <div class="space-y-6" data-testid="tours">
      <PageHeader title={<>Themed <span class="vibrant-text">tours</span></>}
        subtitle="Finishable sets of places from open data: every US national park, battlefields and forts, every MLB ballpark, Route 66, dark sky parks and more. Stops you've been to tick themselves off from your history." />
      <Show when={mine()}>{(m) => (
        <Card data-testid="my-tours"><CardHeader title="Your tours" subtitle="Tours you started, and tours you made" />
          <CardContent class="space-y-4">
            <Show when={m().started.length} fallback={<p class="text-sm text-muted-foreground">Start any tour below to follow your progress here.</p>}>
              <ul class="grid gap-2 sm:grid-cols-2">
                <For each={m().started}>{(t: any) => (
                  <li><Link to="/tours/$id" params={{ id: t.id }} class="block space-y-1.5 rounded-xl border p-3 hover:border-primary/40">
                    <div class="flex items-center justify-between gap-2"><span class="font-medium">{t.title}</span>
                      <span class="text-xs tabular-nums text-muted-foreground">{t.done}/{t.total}</span></div>
                    {bar(t.total ? (100 * t.done) / t.total : 0)}
                    <div class="text-xs text-muted-foreground">{t.finished ? `Finished ${dateOf(t.finished)}` : t.next ? `Next: ${t.next.name}${t.next.km != null ? ` (${n(t.next.km)} km)` : ""}` : ""}</div>
                  </Link></li>)}</For>
              </ul>
            </Show>
            <Show when={m().own.length}>
              <div class="flex flex-wrap gap-2 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Made by you</span>
                <For each={m().own}>{(t: any) => <Link to="/tours/$id" params={{ id: t.id }} class="rounded-full px-3 py-1 ring-1 ring-border hover:bg-muted">{t.title} · {t.total}{t.public ? " · published" : ""}</Link>}</For></div>
            </Show>
            <form onSubmit={make} class="flex flex-wrap items-center gap-2">
              <Input aria-label="New tour title" placeholder="Make a tour: e.g. Every lighthouse I want to see" class="max-w-md" value={title()} onInput={(e) => setTitle(e.currentTarget.value)} />
              <label class="inline-flex items-center gap-1.5 text-xs"><input type="checkbox" checked={ordered()} onChange={(e) => setOrdered(e.currentTarget.checked)} />A route, in order</label>
              <Button type="submit" size="sm" disabled={!title().trim()}><Plus class="h-4 w-4" />Make a tour</Button>
              <Show when={err()}><span role="alert" class="text-xs text-bad">{err()}</span></Show>
            </form>
          </CardContent></Card>)}</Show>
      <Show when={q.data} fallback={<Skeleton class="h-96" />}>
        <For each={themes()}>{(th) => (
          <section class="space-y-2">
            <h2 class="text-lg font-semibold tracking-tight">{th}</h2>
            <ul class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <For each={q.data!.tours.filter((t: any) => t.theme === th)}>{(t: any) => (
                <li><Link to="/tours/$id" params={{ id: t.id }} class="flex h-full flex-col gap-2 rounded-3xl border bg-card p-4 transition hover:border-primary/40" data-testid={`tour-${t.id}`}>
                  <span class="flex items-center gap-2 font-semibold">{t.ordered ? <RouteIcon class="h-4 w-4 text-primary" /> : <FlagIcon class="h-4 w-4 text-primary" />}{t.title}</span>
                  <span class="text-sm text-muted-foreground">{t.blurb}</span>
                  <span class="mt-auto flex flex-wrap items-center gap-2 pt-1 text-xs text-muted-foreground">
                    <Show when={t.total} fallback={<Badge variant="outline">{t.status === "error" ? "Data unavailable for now" : "Being built from open data"}</Badge>}>
                      <span>{n(t.total)} {t.ordered ? "stops in order" : "places"}</span></Show>
                    <span>· {t.source}</span></span>
                </Link></li>)}</For>
            </ul>
          </section>)}</For>
        <Show when={q.data!.community.length}>
          <section class="space-y-2">
            <h2 class="flex items-center gap-2 text-lg font-semibold tracking-tight"><Users class="h-4 w-4" />Made by members</h2>
            <ul class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              <For each={q.data!.community}>{(t: any) => (
                <li><Link to="/tours/$id" params={{ id: t.id }} class="block rounded-xl border bg-card p-3 hover:border-primary/40">
                  <div class="font-medium">{t.title}</div>
                  <div class="text-xs text-muted-foreground">{n(t.total)} stops{t.by ? ` · by ${t.by.name}` : ""}</div></Link></li>)}</For>
            </ul>
          </section>
        </Show>
        <Show when={!ses.data?.user}>
          <p class="text-sm text-muted-foreground"><Link to={LOGIN} class="text-primary hover:underline">Sign in</Link> to follow your progress: places you've already been tick themselves off.</p>
        </Show>
      </Show>
    </div>
  );
}

/** @public (loaded by name from the router) */
export function TourPage() {
  const params = useParams({ strict: false }) as () => { id: string };
  const ses = useSession();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const q = useQuery(() => ({ queryKey: ["tour", params().id], queryFn: () => get(`/api/v1/public/tours/${encodeURIComponent(params().id)}`) }));
  const [prog, setProg] = createSignal<any>(null), [note, setNote] = createSignal(""), [err, setErr] = createSignal("");
  const load = () => { if (approved(ses.data)) get(`/api/v1/tours/${encodeURIComponent(params().id)}/progress`).then(setProg).catch(() => setProg(null)); };
  createEffect(() => [approved(ses.data), params().id] as const, () => { setProg(null); load(); });
  const t = () => q.data?.tour;
  const mineTour = () => t()?.owner?.id && t()?.owner?.id === ses.data?.user?.id;
  const act = async (fn: () => Promise<any>, ok = "") => {
    setErr(""); setNote("");
    try { const r = await fn(); setNote(ok); load(); return r; } catch (e) { setErr(errText(e)); return null; }
  };
  const refresh = () => { qc.invalidateQueries({ queryKey: ["tour", params().id] }); load(); };
  const stopsShown = createMemo(() => {
    const s = q.data?.stops ?? [], order = prog()?.order as string[] | null | undefined;
    if (!order) return s;
    const by = new Map(s.map((x: any) => [x.id, x]));
    return [...s.filter((x: any) => prog()?.stops[x.id]), ...order.map((id) => by.get(id)).filter(Boolean)];
  });
  const geo = () => ({ type: "FeatureCollection", features: (q.data?.stops ?? []).map((s: any, i: number) => ({ type: "Feature",
    geometry: { type: "Point", coordinates: [s.lng, s.lat] }, properties: { id: s.id, name: t()?.ordered ? `${i + 1}. ${s.name}` : s.name, category: t()?.title ?? "",
      city: s.state ?? s.cc ?? "", visited: Boolean(prog()?.stops?.[s.id]), rank: t()?.ordered ? i + 1 : 0, rating: "", ratings: 0 } })) });
  const countries = createMemo(() => {
    const m = new Map<string, number>();
    for (const s of q.data?.stops ?? []) if (s.cc) m.set(s.cc, (m.get(s.cc) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  });
  return (
    <Show when={q.data} fallback={<div class="py-16 text-center text-muted-foreground">{q.isError ? "No such tour (or it isn't published)." : "Loading…"}</div>}>
      <article class="space-y-6" data-testid="tour-page">
        <PageHeader title={t().title} subtitle={t().blurb ?? undefined}
          crumbs={<><Link to="/tours">← All tours</Link><span class="stamp">{t().kind === "member" ? "A member's tour" : t().theme}</span></>}
          actions={<ExportLinks href={(f) => `/tours/export.${f}?id=${encodeURIComponent(t().id)}`} name={t().title} view={viewOf(q.data!.stops)} />} />
        <div class="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <Badge variant="outline">{n(t().total)} {t().ordered ? "stops, in order" : "places"}</Badge>
          <span>Source: <Show when={t().source_url} fallback={t().source}><a href={t().source_url} target="_blank" rel="noopener" class="hover:text-primary">{t().source} ↗</a></Show></span>
          <Show when={t().owner?.name}><span>· by {t().owner.name}</span></Show>
          <Show when={t().scope}><Link to="/tours/$id" params={{ id: t().key }} class="text-primary hover:underline">· see every country</Link></Show>
        </div>
        <Show when={t().kind === "builtin" && !t().scope && countries().length > 1}>
          <label class="flex flex-wrap items-center gap-2 text-sm">Just one country:
            <select class="rounded-full border bg-card px-3 py-1.5 text-sm" onChange={(e) => e.currentTarget.value && navigate({ to: "/tours/$id", params: { id: `${t().key}~${e.currentTarget.value}` } })}>
              <option value="">Pick a country</option>
              <For each={countries()}>{([cc, k]) => <option value={cc}>{cc} ({k})</option>}</For>
            </select></label>
        </Show>

        <Show when={approved(ses.data)} fallback={<Show when={!ses.data?.user}><Card class="p-4 text-sm"><Link to={LOGIN} class="font-medium text-primary hover:underline">Sign in</Link> to see which stops you've already been to, and follow this tour.</Card></Show>}>
          <Card data-testid="tour-progress"><CardContent class="space-y-3">
            <Show when={prog()} fallback={<Skeleton class="h-10" />}>{(p) => (
              <>
                <div class="flex flex-wrap items-center gap-3">
                  <span class="text-2xl font-semibold tabular-nums" data-testid="tour-done">{p().done}<span class="text-base text-muted-foreground">/{p().total}</span></span>
                  <div class="min-w-40 flex-1">{bar(p().pct)}</div>
                  <Show when={p().finished}><Badge variant="ok"><CircleCheck class="h-3.5 w-3.5" />Finished {dateOf(p().finished)}</Badge></Show>
                  <Show when={p().started} fallback={<Button size="sm" onClick={() => act(() => post(`/api/v1/tours/${encodeURIComponent(t().id)}/start`), "Started: it's on your Tours page.")}>Start this tour</Button>}>
                    <Button size="sm" variant="ghost" onClick={() => act(() => del(`/api/v1/tours/${encodeURIComponent(t().id)}/start`))}>Stop following</Button></Show>
                  <Button size="sm" variant="outline" onClick={async () => { const r = await act(() => post(`/api/v1/tours/${encodeURIComponent(t().id)}/fork`)); if (r) navigate({ to: "/tours/$id", params: { id: r.id } }); }}>
                    <Copy class="h-4 w-4" />Make it mine</Button>
                  <Button size="sm" variant="outline" onClick={async () => { const r = await act(() => post("/api/v1/plans", { from_tour: t().id })); if (r) navigate({ to: "/plans/$id", params: { id: r.id } }); }}>
                    <Navigation class="h-4 w-4" />Plan a trip</Button>
                </div>
                <Show when={p().next}>{(nx) => (
                  <p class="text-sm">Next: <b>{nx().name}</b>{nx().km != null ? ` · ${n(nx().km)} km${nx().from ? ` from ${nx().from}` : ""}` : ""} <span class="text-muted-foreground">({nx().why})</span>
                    <GmapsLink name={nx().name} lat={nx().lat} lng={nx().lng} class="ml-1 align-[-2px]" /></p>)}</Show>
                <Show when={p().next?.season}><BestTime season={p().next.season} title={`When to go to ${p().next.name}`} compact /></Show>
              </>)}</Show>
            <Show when={note()}><p role="status" class="text-xs text-muted-foreground">{note()}</p></Show>
            <Show when={err()}><p role="alert" class="text-xs text-bad">{err()}</p></Show>
          </CardContent></Card>
        </Show>

        <Show when={q.data!.season}><BestTime season={q.data!.season} title="Best season for this tour" /></Show>
        <Show when={mineTour()}><TourEditor tour={t()} stops={q.data!.stops} onChange={refresh} /></Show>
        <MapView data={geo() as any} mode="places" height={380} ranked={t().ordered} fitOnData />
        <Card><CardHeader title={t().ordered ? "The route" : prog()?.order ? "Suggested order" : "Every stop"}
          subtitle={t().ordered ? "In order, start to finish" : prog()?.order ? "Places you've been first, then the rest nearest-first from home" : undefined} />
          <CardContent class="p-0">
            <ol class="divide-y" data-testid="tour-stops">
              <For each={stopsShown()}>{(s: any, i) => {
                const v = () => prog()?.stops?.[s.id];
                return (
                  <li class="flex items-start gap-3 px-5 py-2.5 text-sm" data-testid="tour-stop">
                    <span class="w-7 shrink-0 pt-0.5 text-right text-xs tabular-nums text-muted-foreground">{i() + 1}.</span>
                    <div class="min-w-0 flex-1">
                      <span class="font-medium">{s.name}</span>
                      <span class="ml-1.5 inline-flex align-[-2px]"><Flag cc={s.cc} /></span>
                      <GmapsLink name={s.name} lat={s.lat} lng={s.lng} class="ml-1 align-[-2px]" />
                      <Show when={s.link}><a href={s.link} target="_blank" rel="noopener" class="ml-2 text-xs text-muted-foreground hover:text-primary">source ↗</a></Show>
                      <Show when={s.guide}><a href={s.guide} target="_blank" rel="noopener" class="ml-2 text-xs text-muted-foreground hover:text-primary">Michelin Guide ↗</a></Show>
                      <Show when={s.state}><span class="ml-2 text-xs text-muted-foreground">{s.state}</span></Show>
                      <Show when={s.note}><div class="text-xs text-muted-foreground">{s.note}</div></Show>
                      <Show when={v()}><div class="text-xs text-ok-fg">{v().how === "checkin" ? `Been: ${v().venue ?? "checked in"}` : v().how === "import" ? "Been: from your location history"
                        : v().how === "visit" ? `Been: ${v().venue ?? "a visit"} (a visit in your history)` : "Ticked off by you"}{v().when ? ` · ${dateOf(v().when)}` : ""}</div></Show>
                    </div>
                    <Show when={prog() && (!v() || v().ticked)}>
                      <button class={`shrink-0 rounded-full px-2.5 py-1 text-xs ring-1 ${v()?.ticked ? "bg-primary text-primary-foreground ring-primary" : "ring-border hover:bg-muted"}`}
                        aria-pressed={v()?.ticked ? "true" : "false"} aria-label={`${v()?.ticked ? "Untick" : "Tick off"} ${s.name}`}
                        onClick={() => act(() => v()?.ticked ? del(`/api/v1/tours/${encodeURIComponent(t().id)}/ticks/${encodeURIComponent(s.id)}`)
                          : put(`/api/v1/tours/${encodeURIComponent(t().id)}/ticks/${encodeURIComponent(s.id)}`))}>
                        <Check class="inline h-3 w-3" /> {v()?.ticked ? "Ticked" : "Been here"}</button>
                    </Show>
                  </li>);
              }}</For>
            </ol>
            <Show when={!q.data!.stops.length}><p class="p-5 text-sm text-muted-foreground"><Globe2 class="mr-1 inline h-4 w-4" />This tour's places are still being loaded from open data. Check back soon.</p></Show>
          </CardContent></Card>
      </article>
    </Show>
  );
}

/** For a tour you made: rename, publish, add and remove stops, delete it. */
function TourEditor(props: { tour: any; stops: any[]; onChange: () => void }) {
  const navigate = useNavigate();
  const [title, setTitle] = createSignal(props.tour.title), [err, setErr] = createSignal(""), [sure, setSure] = createSignal(false);
  const run = async (fn: () => Promise<any>) => { setErr(""); try { await fn(); props.onChange(); } catch (e) { setErr(errText(e)); } };
  const id = () => encodeURIComponent(props.tour.id);
  return (
    <Card class="relative focus-within:z-20" data-testid="tour-editor"><CardHeader title="Your tour" subtitle={props.tour.public ? "Published: anyone can see it on the Tours page" : "Private: only you can see it until you publish it"} />
      <CardContent class="space-y-3">
        <div class="flex flex-wrap items-center gap-2">
          <Input aria-label="Tour title" class="max-w-sm" value={title()} onInput={(e) => setTitle(e.currentTarget.value)} />
          <Button size="sm" variant="outline" onClick={() => run(() => patch(`/api/v1/tours/${id()}`, { title: title() }))}>Rename</Button>
          <Button size="sm" variant={props.tour.public ? "outline" : "default"} aria-pressed={props.tour.public ? "true" : "false"}
            onClick={() => run(() => patch(`/api/v1/tours/${id()}`, { public: !props.tour.public }))}>{props.tour.public ? "Unpublish" : "Publish to the community"}</Button>
          <Button size="sm" variant={sure() ? "destructive" : "ghost"} onBlur={() => setSure(false)}
            onClick={async () => { if (!sure()) { setSure(true); return; } try { await del(`/api/v1/tours/${id()}`); navigate({ to: "/tours" }); } catch (e) { setErr(errText(e)); } }}>
            <Trash2 class="h-4 w-4" />{sure() ? "Delete it for good" : "Delete"}</Button>
        </div>
        <PlaceSearch label="Add a stop" placeholder="Add a stop: search places, landmarks and your own places"
          onPick={(p) => p.lat != null ? run(() => post(`/api/v1/tours/${id()}/stops`, { name: p.name, lat: p.lat, lng: p.lng, cc: p.cc, ref: p.ref })) : setErr("Pick a place with a location.")} />
        <Show when={props.stops.length}>
          <ul class="flex flex-wrap gap-1.5 text-xs">
            <For each={props.stops}>{(s: any) => (
              <li class="inline-flex items-center gap-1 rounded-full py-0.5 pl-2.5 pr-1 ring-1 ring-border">{s.name}
                <button aria-label={`Remove ${s.name}`} class="rounded-full p-0.5 text-muted-foreground hover:text-bad" onClick={() => run(() => del(`/api/v1/tours/${id()}/stops/${encodeURIComponent(s.id)}`))}>
                  <Trash2 class="h-3 w-3" /></button></li>)}</For>
          </ul>
        </Show>
        <Show when={err()}><p role="alert" class="text-xs text-bad">{err()}</p></Show>
      </CardContent></Card>
  );
}
