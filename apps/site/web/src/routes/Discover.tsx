/**
 * Discover pages (docs/specs/world.md and trips.md):
 *   /weekend                      This weekend, for you (members)
 *   /places/world/$continent      a continent: its countries, leaders, biggest cities, explorers and lists
 *   /places/lists                 best-of lists: ranking facts, guides as links, Michelin stars and awards from open records
 *   /places/streets               famous streets, promenades and squares of the world, with your progress
 *   /places/compare?a=&b=         two neighbourhoods (or streets, or cities) side by side
 */
import { Link, useNavigate, useParams, useSearch } from "@tanstack/solid-router";
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { ArrowUpRight, Award, CalendarDays, CheckCircle2, CloudRain, Compass, MapPin, PartyPopper, Route, Star, Sun, Trophy, Users } from "@lucide/solid";
import { errText, get, put } from "~/lib/api";
import { useSession, LOGIN } from "~/lib/session";
import { cn, compact, n } from "~/lib/utils";
import { Flag } from "~/components/Flag";
import { PageHeader } from "~/components/Stat";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Skeleton } from "~/components/ui/skeleton";
import { PlaceMap } from "~/components/PlaceMap";

const fmt = (prop: string, v: number) => (prop === "population" || prop === "tourist_arrivals" ? compact(v) : prop === "hdi" ? v.toFixed(3) : prop === "area_km2" ? `${compact(v)} km²` : n(Math.round(v * 10) / 10));

/** Find a place by name (cities by default) and pick one. */
function PlacePicker(props: { kinds?: string; label: string; placeholder: string; onPick: (p: any) => void; testid?: string }) {
  const [q, setQ] = createSignal(""), [res, setRes] = createSignal<any[]>([]);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const run = (v: string) => {
    setQ(v);
    clearTimeout(timer);
    if (v.trim().length < 2) { setRes([]); return; }
    timer = setTimeout(() => get("/api/v1/public/places/search", { q: v, kind: props.kinds ?? "city" }).then((r) => setRes(r.places)).catch(() => setRes([])), 200);
  };
  return (
    <div class="relative w-full max-w-sm" data-testid={props.testid}>
      <input aria-label={props.label} placeholder={props.placeholder} class="w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm" value={q()} onInput={(e) => run(e.currentTarget.value)} />
      <Show when={res().length}>
        <ul class="absolute z-20 mt-1 w-full overflow-hidden rounded-xl border bg-card shadow-lg" role="listbox" aria-label={`${props.label}: results`}>
          <For each={res()}>{(p) => (
            <li><button type="button" role="option" aria-selected="false" class="flex w-full items-center gap-2 px-3.5 py-2 text-left text-sm hover:bg-muted"
              onClick={() => { props.onPick(p); setRes([]); setQ(p.name); }}>
              <Flag cc={p.cc} /><span class="flex-1">{p.name}</span><span class="text-xs text-muted-foreground">{p.kind}</span></button></li>)}</For>
        </ul>
      </Show>
    </div>
  );
}

// ------------------------------------------------------------------------------------------- this weekend
const REACHES: [string, string][] = [["near", "Close by"], ["drive", "A drive"], ["flight", "A short flight"]];
const SOURCE: Record<string, string> = { saved: "Saved", community: "Community", like_you: "Members like you", reference: "Open data", collection: "To tick off" };

/** This weekend, for you: suggestions near home (or a city you pick) for the coming weekend, each saying why. */
export default function Weekend() {
  const search = useSearch({ from: "/weekend" }) as () => { city?: string; reach?: string };
  const navigate = useNavigate();
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["weekend", search().city ?? "", search().reach ?? ""], queryFn: () => get("/api/v1/weekend", { city: search().city, reach: search().reach }) }));
  const [err, setErr] = createSignal("");
  const setSearch = (s: Record<string, string | undefined>) => navigate({ to: "/weekend", search: { ...search(), ...s } as any });
  const saveOrigin = async (city: string | null) => {
    setErr("");
    try { await put("/api/v1/weekend/origin", { city }); setSearch({ city: undefined }); await qc.invalidateQueries({ queryKey: ["weekend"] }); }
    catch (e) { setErr(errText(e)); }
  };
  const d = () => q.data;
  const pins = createMemo(() => (d()?.suggestions ?? []).map((s: any) => ({ id: s.id, name: s.name, lat: s.lat, lng: s.lng, slug: s.slug, label: s.why[0] })));
  const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  return (
    <div class="space-y-6" data-testid="weekend">
      <PageHeader title={<>This weekend, <span class="vibrant-text">for you</span></>}
        subtitle="The best places to go this coming weekend from home, picked from your own history and saved places, the wonders you haven't seen, the place reference and what the community loves, with the weather in mind. Every pick says why." />
      <Show when={d()} fallback={q.isError ? <Card class="p-6 text-sm text-bad">{errText(q.error)}</Card> : <Skeleton class="h-96" />}>
        <Show when={!d().ask} fallback={
          <Card class="space-y-3 p-6" data-testid="weekend-ask">
            <h2 class="text-lg font-semibold">Where do your weekends start?</h2>
            <p class="text-sm text-muted-foreground">We couldn't tell where home is from your history yet. Pick a city once and we'll use it until your history says otherwise.</p>
            <PlacePicker label="Your city" placeholder="Find your city" onPick={(p) => saveOrigin(p.slug)} />
            <Show when={err()}><p role="alert" class="text-sm text-bad">{err()}</p></Show>
          </Card>}>
          <div class="flex flex-wrap items-center gap-3 text-sm">
            <span class="inline-flex items-center gap-1.5"><MapPin class="h-4 w-4 text-primary" />From <b>{d().origin.name}</b>
              <span class="text-muted-foreground">({d().origin.from === "home" ? "your home" : d().origin.from === "saved" ? "your city" : "chosen"})</span></span>
            <span class="text-muted-foreground">· {day(d().weekend.saturday)} and {day(d().weekend.sunday)}</span>
            <div class="inline-flex rounded-full bg-muted p-1 text-xs" role="group" aria-label="How far">
              <For each={REACHES}>{([k, l]) => (
                <button type="button" aria-pressed={d().reach === k ? "true" : "false"} onClick={() => setSearch({ reach: k })}
                  class={cn("rounded-full px-3 py-1.5", d().reach === k ? "bg-card font-semibold shadow-sm" : "text-muted-foreground")}>{l}</button>)}</For>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-3">
            <PlacePicker label="Start from another city" placeholder="Somewhere else this weekend?" onPick={(p) => setSearch({ city: p.slug })} testid="weekend-city" />
            <Show when={search().city}><button type="button" class="text-sm text-primary hover:underline" onClick={() => setSearch({ city: undefined })}>Back to home</button></Show>
            <Show when={d().origin.from === "saved"}><button type="button" class="text-sm text-muted-foreground hover:text-primary" onClick={() => saveOrigin(null)}>Forget my city</button></Show>
          </div>
          <Show when={d().weather} fallback={<p class="text-xs text-muted-foreground">No forecast right now; picks lean on the season ({d().season}).</p>}>
            <p class="flex flex-wrap items-center gap-3 text-sm" data-testid="weekend-weather">
              <For each={d().weather.days}>{(w: any) => (
                <span class="inline-flex items-center gap-1.5 rounded-full border px-3 py-1">{(w.rain_pct ?? 0) >= 60 ? <CloudRain class="h-4 w-4 text-primary" /> : <Sun class="h-4 w-4 text-warn" />}
                  {day(w.date)}: {w.max_c != null ? `${Math.round(w.max_c)}°` : "—"}, {w.rain_pct ?? "—"}% rain</span>)}</For>
              <span class="text-xs text-muted-foreground">Forecast: Open-Meteo</span>
            </p>
          </Show>
          <Show when={d().seasons}>{(se) => (
            <div class="flex flex-wrap items-center gap-2 text-sm" data-testid="weekend-season">
              <Show when={se().climate}><span class="inline-flex items-center gap-1.5 rounded-full border px-3 py-1"><CalendarDays class="h-4 w-4 text-primary" />
                {se().month}{se().at ? ` in ${se().at}` : ""}: highs around {Math.round(se().climate.tmax)}°, {Math.round(se().climate.rain_days)} rainy days{se().good ? " · one of the best months" : ""}</span></Show>
              <For each={se().holidays}>{(hd: any) => <span class="inline-flex items-center gap-1.5 rounded-full border border-warn/40 bg-warn/10 px-3 py-1"><PartyPopper class="h-4 w-4 text-warn" />{hd.day}: {hd.name}{se().long_weekend ? " · a long weekend" : ""}</span>}</For>
              <Show when={se().crowds?.peak}><span class="inline-flex items-center gap-1.5 rounded-full border px-3 py-1"><Users class="h-4 w-4 text-primary" />{se().month} is when explorers crowd in here</span></Show>
              <Show when={se().climate}><span class="text-xs text-muted-foreground">Climate: Open-Meteo normals{se().holidays.length ? "; holidays: Nager.Date" : ""}</span></Show>
            </div>)}
          </Show>
          <Show when={d().like_you}><p class="text-sm" data-testid="weekend-like-you"><Users class="mr-1 inline h-4 w-4 text-primary" />{n(d().like_you.explorers)} explorers with tastes like yours share their favourites; a place shows once at least two of them chose it.</p></Show>
          <Show when={d().thin}><p class="rounded-xl bg-muted px-4 py-3 text-sm">Your history is still short, so these lean on community favourites and open data. They get more personal with every check-in.</p></Show>
          <Show when={d().tastes?.length}><p class="text-xs text-muted-foreground">Your tastes: {d().tastes.map((t: any) => t.label).join(", ")}.</p></Show>
          <Show when={d().suggestions.length} fallback={<Card class="p-8 text-center text-sm text-muted-foreground">Nothing new within reach yet. Try a longer trip, or another city.</Card>}>
            <PlaceMap pins={pins()} center={{ lat: d().origin.lat, lng: d().origin.lng }} zoom={8} height={320} />
            <ol class="grid gap-3 md:grid-cols-2" data-testid="weekend-list">
              <For each={d().suggestions}>{(s: any, i) => (
                <li class="rounded-2xl border bg-card p-4">
                  <div class="flex items-start justify-between gap-3">
                    <div class="min-w-0">
                      <div class="font-semibold"><span class="mr-1.5 tabular-nums text-muted-foreground">{i() + 1}.</span>
                        <Show when={s.slug} fallback={s.name}><Link to="/place/$slug" params={{ slug: s.slug }} class="hover:text-primary">{s.name}</Link></Show></div>
                      <div class="text-xs text-muted-foreground">{s.category ?? ""}{s.category ? " · " : ""}{n(s.distance_km)} km · {s.travel}</div>
                    </div>
                    <span class="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">{SOURCE[s.source] ?? s.source}</span>
                  </div>
                  <ul class="mt-2 space-y-0.5 text-sm"><For each={s.why}>{(w: string) => <li class="text-muted-foreground">· {w}</li>}</For></ul>
                  <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${s.lat},${s.lng}`)}`} target="_blank" rel="noopener" class="mt-2 inline-block text-xs text-primary hover:underline">Open in Google Maps ↗</a>
                </li>)}</For>
            </ol>
          </Show>
        </Show>
      </Show>
    </div>
  );
}

// -------------------------------------------------------------------------------------------- continents
/** @public (loaded by name from the router) */
export function Continent() {
  const params = useParams({ strict: false }) as () => { continent: string };
  const q = useQuery(() => ({ queryKey: ["continent", params().continent], queryFn: () => get(`/api/v1/public/places/continent/${params().continent}`) }));
  return (
    <Show when={q.data} fallback={<div class="mx-auto max-w-5xl py-16 text-center text-muted-foreground">{q.isError ? "We don't have that continent." : "Loading…"}</div>}>
      {(d) => (
        <article class="mx-auto max-w-5xl space-y-8 pb-12" data-testid="continent">
          <header class="space-y-3">
            <nav aria-label="Breadcrumb" class="text-sm text-muted-foreground"><Link to="/places/world" class="hover:text-primary">World</Link> › {d().continent.name}</nav>
            <h1 class="text-4xl font-semibold tracking-tight md:text-5xl">{d().continent.name}</h1>
            <p class="text-sm text-muted-foreground">{n(d().countries.length)} countries{d().explorers ? ` · ${n(d().explorers)} explorers with a public profile have been` : ""}</p>
          </header>
          <Show when={d().leaders.length}>
            <section class="space-y-2"><h2 class="text-lg font-semibold">Leaders</h2>
              <ul class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" data-testid="continent-leaders">
                <For each={d().leaders}>{(l: any) => (
                  <li class="rounded-2xl border bg-card p-4"><div class="text-xs font-medium text-muted-foreground">The {l.what} in {d().continent.name}</div>
                    <ol class="mt-1 space-y-0.5 text-sm"><For each={l.top}>{(t: any) => <li><span class="mr-1 tabular-nums text-muted-foreground">{t.rank}.</span>
                      <Link to="/place/$slug" params={{ slug: t.slug }} class="hover:text-primary">{t.name}</Link> <span class="text-xs text-muted-foreground">{fmt(l.property, t.value)}{t.as_of ? ` · ${t.as_of}` : ""}</span></li>}</For></ol></li>)}</For>
              </ul></section>
          </Show>
          <section class="space-y-2"><h2 class="text-lg font-semibold">Countries</h2>
            <ul class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              <For each={d().countries}>{(c: any) => (
                <li><Link to="/place/$slug" params={{ slug: c.slug }} class="flex items-center gap-3 rounded-xl border bg-card px-3.5 py-2.5 text-sm hover:border-primary/40">
                  <Flag cc={c.cc} /><span class="flex-1 font-medium">{c.name}</span><span class="text-xs tabular-nums text-muted-foreground">{c.population ? compact(c.population) : ""}</span></Link></li>)}</For>
            </ul></section>
          <Show when={d().cities.length}>
            <section class="space-y-2"><h2 class="text-lg font-semibold">Biggest cities</h2>
              <ul class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                <For each={d().cities}>{(c: any) => (
                  <li><Link to="/place/$slug" params={{ slug: c.slug }} class="flex items-center gap-3 rounded-xl border bg-card px-3.5 py-2.5 text-sm hover:border-primary/40">
                    <Flag cc={c.cc} /><span class="flex-1 font-medium">{c.name}</span><span class="text-xs tabular-nums text-muted-foreground">{c.population ? compact(c.population) : ""}</span></Link></li>)}</For>
              </ul></section>
          </Show>
          <Show when={d().community}>{(c) => (
            <section class="space-y-2"><h2 class="text-lg font-semibold">Explorers' favourites</h2>
              <p class="text-xs text-muted-foreground">From {n(c().explorers)} explorers; a place shows once at least {c().min_members} chose it</p>
              <ul class="grid gap-2 sm:grid-cols-2"><For each={c().places}>{(p: any) => <li class="flex justify-between rounded-xl border bg-card px-3.5 py-2.5 text-sm"><span>{p.name}</span><span class="text-xs text-muted-foreground"><Users class="mr-1 inline h-3.5 w-3.5" />{p.members}</span></li>}</For></ul>
            </section>)}
          </Show>
          <ListCards lists={d().lists} />
        </article>
      )}
    </Show>
  );
}

const ListCards = (p: { lists: any[] }) => (
  <section class="space-y-2"><h2 class="text-lg font-semibold">Best-of lists and guides</h2><p class="text-xs text-muted-foreground">Links only: each list lives on its publisher's site</p>
    <ul class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      <For each={p.lists}>{(l: any) => (
        <li><a href={l.url} target="_blank" rel="noopener" class="flex h-full flex-col rounded-2xl border bg-card p-4 hover:border-primary/40">
          <span class="flex items-center justify-between gap-2 font-medium">{l.title}<ArrowUpRight class="h-4 w-4 shrink-0 text-muted-foreground" /></span>
          <span class="mt-1 text-xs text-muted-foreground">{l.what}</span><span class="mt-auto pt-2 text-[11px] text-muted-foreground">{l.publisher}{l.edition ? ` · ${l.edition}` : ""}</span></a></li>)}</For>
    </ul></section>
);

// ------------------------------------------------------------------------------------------ best-of lists
/** @public (loaded by name from the router) */
export function BestLists() {
  const q = useQuery(() => ({ queryKey: ["best-lists"], queryFn: () => get("/api/v1/public/places/lists") }));
  const byCity = createMemo(() => {
    const m = new Map<string, any[]>();
    for (const r of q.data?.michelin ?? []) (m.get(r.city ?? "Elsewhere") ?? m.set(r.city ?? "Elsewhere", []).get(r.city ?? "Elsewhere")!).push(r);
    return [...m.entries()];
  });
  return (
    <div class="mx-auto max-w-5xl space-y-8 pb-12" data-testid="best-lists">
      <header class="space-y-3">
        <div class="text-xs font-semibold uppercase tracking-wider text-primary"><Trophy class="mr-1 inline h-3.5 w-3.5" />Best-of lists</div>
        <h1 class="text-4xl font-semibold tracking-tight md:text-5xl">Every list worth knowing</h1>
        <p class="max-w-2xl text-muted-foreground">Rankings we state as facts (rank and year, with the publisher's citation), the guides we point to, and Michelin stars and awards from open award records. The lists themselves stay on their publishers' sites.</p>
      </header>
      <Show when={q.data} fallback={<Skeleton class="h-80" />}>
        <section class="space-y-3"><h2 class="text-lg font-semibold">Rankings</h2>
          <div class="grid gap-3 md:grid-cols-2">
            <For each={q.data.rankings}>{(r: any) => (
              <Card data-testid={`ranking-${r.source}`}><CardHeader title={`${r.name} ${r.edition ?? ""}`} subtitle={`Ranks ${r.of ?? "places"}; we keep rank and year only`}
                action={<a href={r.citation ?? r.url} target="_blank" rel="noopener" class="text-xs text-primary hover:underline">Source ↗</a>} />
                <CardContent><ol class="space-y-1 text-sm"><For each={r.entries.slice(0, 10)}>{(e: any) => (
                  <li class="flex items-center gap-2"><span class="w-6 tabular-nums text-muted-foreground">#{e.rank}</span><Flag cc={e.cc} /><Link to="/place/$slug" params={{ slug: e.slug }} class="hover:text-primary">{e.name}</Link></li>)}</For></ol></CardContent></Card>)}</For>
          </div>
        </section>
        <section class="space-y-3"><h2 class="text-lg font-semibold">Guides and lists we link to</h2>
          <ul class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" data-testid="guides">
            <For each={q.data.guides}>{(l: any) => (
              <li><a href={l.url} target="_blank" rel="noopener" class="flex h-full flex-col rounded-2xl border bg-card p-4 hover:border-primary/40">
                <span class="flex items-center justify-between gap-2 font-medium">{l.title}<ArrowUpRight class="h-4 w-4 shrink-0 text-muted-foreground" /></span>
                <span class="mt-1 text-xs text-muted-foreground">{l.what}</span>
                <span class="mt-auto pt-2 text-[11px] text-muted-foreground">{l.publisher} · {l.covers === "world" ? "worldwide" : `${l.covers.length} city guides`}</span></a></li>)}</For>
          </ul>
        </section>
        <Show when={q.data.michelin.length}>
          <section class="space-y-3" data-testid="michelin"><h2 class="text-lg font-semibold"><Star class="mr-1 inline h-4 w-4 text-warn" />Michelin-starred, from open records</h2>
            <p class="text-xs text-muted-foreground">Stars and years as recorded on Wikidata. The <a href="https://guide.michelin.com" target="_blank" rel="noopener" class="text-primary hover:underline">MICHELIN Guide ↗</a> has the current list.</p>
            <div class="grid gap-3 md:grid-cols-2"><For each={byCity()}>{([city, rs]) => (
              <Card><CardHeader title={city} /><CardContent><ul class="space-y-1 text-sm"><For each={rs}>{(r: any) => (
                <li class="flex justify-between gap-2"><Link to="/place/$slug" params={{ slug: r.slug }} class="hover:text-primary">{r.name}</Link><span class="text-xs text-muted-foreground">{r.stars ? "★".repeat(Math.min(3, r.stars)) : "starred"}{r.year ? ` · ${r.year}` : ""}</span></li>)}</For></ul></CardContent></Card>)}</For></div>
          </section>
        </Show>
        <Show when={q.data.awards.length}>
          <section class="space-y-3" data-testid="awards-index"><h2 class="text-lg font-semibold"><Award class="mr-1 inline h-4 w-4 text-warn" />Awards</h2>
            <div class="grid gap-3 md:grid-cols-2"><For each={q.data.awards}>{(a: any) => (
              <Card><CardHeader title={a.award} subtitle={`${n(a.places)} place${a.places === 1 ? "" : "s"}`} action={<a href={`https://www.wikidata.org/wiki/${a.wikidata}`} target="_blank" rel="noopener" class="text-xs text-primary hover:underline">Record ↗</a>} />
                <CardContent><ul class="space-y-1 text-sm"><For each={a.items}>{(x: any) => <li><Link to="/place/$slug" params={{ slug: x.slug }} class="hover:text-primary">{x.name}</Link>{x.year ? <span class="text-xs text-muted-foreground"> · {x.year}</span> : ""}</li>}</For></ul></CardContent></Card>)}</For></div>
          </section>
        </Show>
      </Show>
    </div>
  );
}

// ---------------------------------------------------------------------------------------- famous streets
/** @public (loaded by name from the router) */
export function Streets() {
  const ses = useSession();
  const q = useQuery(() => ({ queryKey: ["streets"], queryFn: () => get("/api/v1/public/places/streets") }));
  const [walked, setWalked] = createSignal<Set<string> | null>(null);
  createEffect(() => ses.data?.user?.id ?? null, (uid) => {
    setWalked(null);
    if (uid) get("/api/v1/discover/streets").then((r) => setWalked(new Set<string>(r.visited))).catch(() => setWalked(null));
  });
  const [filter, setFilter] = createSignal("");
  const rows = createMemo(() => (q.data?.streets ?? []).filter((s: any) => !filter() || `${s.name} ${s.city ?? ""}`.toLowerCase().includes(filter().toLowerCase())));
  const done = () => (q.data?.streets ?? []).filter((s: any) => walked()?.has(s.id)).length;
  return (
    <div class="mx-auto max-w-5xl space-y-6 pb-12" data-testid="streets">
      <header class="space-y-3">
        <div class="text-xs font-semibold uppercase tracking-wider text-primary"><Route class="mr-1 inline h-3.5 w-3.5" />A collection</div>
        <h1 class="text-4xl font-semibold tracking-tight md:text-5xl">Famous streets, promenades and squares</h1>
        <p class="max-w-2xl text-muted-foreground">The streets the world writes most about, from open data. Each has its own page with its facts, what's on it and where to find more.</p>
        <Show when={walked()} fallback={<Show when={!ses.data?.user}><p class="text-sm"><Link to={LOGIN} class="text-primary hover:underline">Sign in</Link> to tick off the ones you've walked.</p></Show>}>
          <p class="text-sm" data-testid="streets-progress"><CheckCircle2 class="mr-1 inline h-4 w-4 text-ok" />You've walked <b>{n(done())}</b> of {n(q.data?.streets?.length ?? 0)}.</p>
        </Show>
        <input aria-label="Find a street" placeholder="Find a street or city" class="w-full max-w-sm rounded-xl border bg-background px-3.5 py-2.5 text-sm" value={filter()} onInput={(e) => setFilter(e.currentTarget.value)} />
      </header>
      <Show when={q.data} fallback={<Skeleton class="h-80" />}>
        <Show when={rows().length} fallback={<p class="text-muted-foreground">The collection fills in as the place reference loads cities' streets.</p>}>
          <ol class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <For each={rows()}>{(s: any) => (
              <li><Link to="/place/$slug" params={{ slug: s.slug }} class="flex items-start justify-between gap-2 rounded-xl border bg-card px-3.5 py-2.5 text-sm hover:border-primary/40">
                <span class="min-w-0"><span class="font-medium">{s.name}</span><span class="block text-xs text-muted-foreground"><Flag cc={s.cc} /> {s.city ?? ""}{s.type ? ` · ${s.type}` : ""}{s.notability ? ` · ${s.notability} Wikipedias` : ""}</span></span>
                <Show when={walked()?.has(s.id)}><CheckCircle2 class="h-4 w-4 shrink-0 text-ok" aria-label="Walked" /></Show></Link></li>)}</For>
          </ol>
        </Show>
      </Show>
    </div>
  );
}

// -------------------------------------------------------------------------------------------- compare two
const FACT_ROWS: [string, string][] = [["type", "Type"], ["population", "Population"], ["area_km2", "Area"], ["length_m", "Length"], ["inception", "Since"], ["heritage", "Heritage"], ["notability", "Wikipedia articles"]];
const showFact = (k: string, f: any) => {
  if (!f) return "—";
  const v = f.value;
  if (typeof v === "number") return k === "area_km2" ? `${n(v)} km²` : k === "length_m" ? (v >= 1000 ? `${(v / 1000).toFixed(1)} km` : `${n(v)} m`) : n(v);
  return String(v).slice(0, k === "inception" ? 4 : 80);
};
/** @public (loaded by name from the router) */
export function Compare() {
  const search = useSearch({ from: "/places/compare" }) as () => { a?: string; b?: string };
  const navigate = useNavigate();
  // fetched into a signal when both are chosen (never a disabled query)
  const [data, setData] = createSignal<any>(null), [err, setErr] = createSignal("");
  createEffect(() => [search().a ?? "", search().b ?? ""] as const, ([a, b]) => {
    setData(null); setErr("");
    if (a && b) get("/api/v1/public/places/compare", { a, b }).then(setData).catch((e) => setErr(errText(e)));
  });
  const pick = (k: "a" | "b") => (p: any) => navigate({ to: "/places/compare", search: { ...search(), [k]: p.slug } as any });
  const side = (k: "a" | "b") => data()?.[k];
  return (
    <div class="mx-auto max-w-5xl space-y-6 pb-12" data-testid="compare">
      <header class="space-y-3">
        <div class="text-xs font-semibold uppercase tracking-wider text-primary"><Compass class="mr-1 inline h-3.5 w-3.5" />Compare</div>
        <h1 class="text-4xl font-semibold tracking-tight md:text-5xl">Two neighbourhoods, side by side</h1>
        <p class="max-w-2xl text-muted-foreground">What's there, its parks and landmarks, how to get around, what the community loves and which lists name it. Streets and cities compare too.</p>
        <div class="grid gap-3 sm:grid-cols-2">
          <PlacePicker kinds="neighbourhood,street,city" label="First place" placeholder={search().a ? "Change the first place" : "A neighbourhood"} onPick={pick("a")} testid="compare-a" />
          <PlacePicker kinds="neighbourhood,street,city" label="Second place" placeholder={search().b ? "Change the second place" : "Another neighbourhood"} onPick={pick("b")} testid="compare-b" />
        </div>
      </header>
      <Show when={err()}><p role="alert" class="text-sm text-bad">{err()}</p></Show>
      <Show when={data()} fallback={<Show when={search().a && search().b && !err()}><Skeleton class="h-80" /></Show>}>
        <div class="overflow-x-auto rounded-2xl border bg-card">
          <table class="w-full text-sm" data-testid="compare-table">
            <thead><tr class="border-b text-left"><th class="p-3" />
              <For each={["a", "b"] as const}>{(k) => <th class="p-3"><Link to="/place/$slug" params={{ slug: side(k).place.slug }} class="text-base font-semibold hover:text-primary">{side(k).place.name}</Link>
                <div class="text-xs font-normal text-muted-foreground">{side(k).parent?.name ?? ""} · {side(k).place.kind}</div></th>}</For></tr></thead>
            <tbody class="divide-y">
              <For each={FACT_ROWS.filter(([k]) => side("a").facts[k] || side("b").facts[k])}>{([k, l]) => (
                <tr><th class="p-3 text-left font-medium text-muted-foreground">{l}</th><For each={["a", "b"] as const}>{(s) => <td class="p-3">{showFact(k, side(s).facts[k])}</td>}</For></tr>)}</For>
              <For each={data().groups}>{(g: any) => (
                <tr><th class="p-3 text-left font-medium text-muted-foreground">{g.label}</th><For each={["a", "b"] as const}>{(s) => <td class="p-3 tabular-nums">{n(side(s).counts[g.key] ?? 0)}</td>}</For></tr>)}</For>
              <tr><th class="p-3 text-left font-medium text-muted-foreground">Explorers' favourites</th><For each={["a", "b"] as const}>{(s) => <td class="p-3">{side(s).community ? `${n(side(s).community.explorers)} explorers` : `Fewer than ${data().min_members} explorers`}</td>}</For></tr>
              <tr><th class="p-3 text-left font-medium text-muted-foreground">Named by lists</th><For each={["a", "b"] as const}>{(s) => <td class="p-3">{side(s).ranks.length ? side(s).ranks.map((r: any) => `#${r.rank} ${r.name} ${r.edition ?? ""}`).join("; ") : "—"}</td>}</For></tr>
              <tr><th class="p-3 text-left font-medium text-muted-foreground">Outline</th><For each={["a", "b"] as const}>{(s) => <td class="p-3 text-xs text-muted-foreground">{side(s).outline ? "From open boundaries" : side(s).inside_how ? `Counted ${side(s).inside_how} of its centre` : "—"}</td>}</For></tr>
              <tr><th class="p-3 text-left font-medium text-muted-foreground">Highlights</th><For each={["a", "b"] as const}>{(s) => <td class="p-3 text-xs">
                <For each={side(s).highlights}>{(x: any, i) => <>{i() ? " · " : ""}<Link to="/place/$slug" params={{ slug: x.slug }} class="hover:text-primary">{x.name}</Link></>}</For></td>}</For></tr>
            </tbody>
          </table>
        </div>
        <p class="text-xs text-muted-foreground">Signed in? Each place's page shows how much of it you've covered.</p>
      </Show>
    </div>
  );
}
