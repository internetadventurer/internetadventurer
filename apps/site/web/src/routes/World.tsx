/**
 * The world's designated places (docs/specs/world.md, "Wonders and collections"), public, with your progress when
 * signed in:
 *   /places/heritage                      UNESCO in full: every category, and the leading countries
 *   /places/heritage/$category?cc=        one category (cultural, natural, mixed, danger, tentative, biosphere, geopark)
 *   /places/parks                         the world's park systems, by country
 *   /places/parks/system/$system          one park system and its parks
 *   /places/parks/country/$cc             every park system in a country
 *   /places/trails?type=&cc=              long-distance trails, pilgrimage routes and scenic routes
 * Facts come from Wikidata; UNESCO, Protected Planet and OpenStreetMap are linked, never copied.
 */
import { Link, useNavigate, useParams, useSearch } from "@tanstack/solid-router";
import { useQuery } from "@tanstack/solid-query";
import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { AlertTriangle, ArrowUpRight, CheckCircle2, Footprints, Landmark, Sparkles, Trees } from "@lucide/solid";
import { get } from "~/lib/api";
import { LOGIN, useSession } from "~/lib/session";
import { cn, n } from "~/lib/utils";
import { Flag } from "~/components/Flag";
import { PlaceMap } from "~/components/PlaceMap";
import { Skeleton } from "~/components/ui/skeleton";

type Progress = { visited: string[]; counts: Record<string, { visited: number; total: number }> };
/** Your progress through every list: fetched only when signed in, into a signal (never a disabled query). */
function useWorldProgress() {
  const ses = useSession();
  const [mine, setMine] = createSignal<Progress | null>(null);
  createEffect(() => ses.data?.user?.id ?? null, (uid) => {
    setMine(null);
    if (uid) get("/api/v1/world/progress").then(setMine).catch(() => setMine(null));
  });
  const visited = createMemo(() => new Set(mine()?.visited ?? []));
  return { mine, visited, signedIn: () => Boolean(ses.data?.user) };
}

const Header = (p: { eyebrow: string; icon: any; title: string; blurb: string; children?: any }) => (
  <header class="space-y-3">
    <div class="text-xs font-semibold uppercase tracking-wider text-primary"><p.icon class="mr-1 inline h-3.5 w-3.5" />{p.eyebrow}</div>
    <h1 class="text-4xl font-semibold tracking-tight md:text-5xl">{p.title}</h1>
    <p class="max-w-2xl text-muted-foreground">{p.blurb}</p>
    {p.children}
  </header>
);
const Mine = (p: { w: ReturnType<typeof useWorldProgress>; k: string; what: string; total?: number }) => (
  <Show when={p.w.mine()} fallback={<Show when={!p.w.signedIn()}><p class="text-sm"><Link to={LOGIN} class="text-primary hover:underline">Sign in</Link> to tick off the ones you've been to.</p></Show>}>
    <p class="text-sm" data-testid="world-progress"><CheckCircle2 class="mr-1 inline h-4 w-4 text-ok" />You've been to <b>{n(p.w.mine()!.counts[p.k]?.visited ?? 0)}</b> of {n(p.total ?? p.w.mine()!.counts[p.k]?.total ?? 0)} {p.what}.</p>
  </Show>
);
const Chip = (p: { active?: boolean; children: any; onClick: () => void }) => (
  <button type="button" aria-pressed={p.active ? "true" : "false"} onClick={p.onClick}
    class={cn("rounded-full border px-3 py-1 text-xs", p.active ? "border-primary bg-primary/10 font-semibold" : "hover:border-primary/40")}>{p.children}</button>
);
/** One place in a list: its page, its country, what it is, a link out, and a tick when you've been. */
function Item(p: { x: any; visited: boolean; detail?: string; out?: { url: string; label: string } | null }) {
  return (
    <li class="flex items-start justify-between gap-2 rounded-xl border bg-card px-3.5 py-2.5 text-sm">
      <span class="min-w-0">
        <Link to="/place/$slug" params={{ slug: p.x.slug }} class="font-medium hover:text-primary">{p.x.name}</Link>
        <span class="block text-xs text-muted-foreground"><Flag cc={p.x.cc} /> {(p.x.ccs?.length > 1 ? p.x.ccs.join(", ") : p.x.country) ?? ""}{p.detail ? ` · ${p.detail}` : ""}
          <Show when={p.out}> · <a href={p.out!.url} target="_blank" rel="noopener" class="text-primary hover:underline">{p.out!.label} ↗</a></Show></span>
      </span>
      <Show when={p.visited}><CheckCircle2 class="h-4 w-4 shrink-0 text-ok" aria-label="You've been" /></Show>
    </li>
  );
}
const pinsOf = (xs: any[], visited: Set<string>) => xs.filter((x) => x.lat != null && x.lng != null).slice(0, 600)
  .map((x) => ({ id: x.id, name: x.name, slug: x.slug, lat: x.lat, lng: x.lng, visited: visited.has(x.id), label: x.system ?? x.category ?? null }));
const Loading = (p: { q: any; what: string }) => <Show when={p.q.isError} fallback={<Skeleton class="h-80" />}><p class="text-muted-foreground">We don't have {p.what}.</p></Show>;

// ------------------------------------------------------------------------------------------------- UNESCO
/** UNESCO in full: each category with its count and examples, your progress, and the leading countries. */
export default function Heritage() {
  const w = useWorldProgress();
  const q = useQuery(() => ({ queryKey: ["world-heritage"], queryFn: () => get("/api/v1/public/world/heritage") }));
  return (
    <div class="mx-auto max-w-5xl space-y-8 pb-12" data-testid="heritage">
      <Header eyebrow="UNESCO in full" icon={Landmark} title="World Heritage and beyond"
        blurb="Every World Heritage site by category, the sites in danger, the Tentative List, Biosphere Reserves and Global Geoparks. Facts from Wikidata; each site links to UNESCO's own page." />
      <Show when={q.data} fallback={<Loading q={q} what="these lists yet" />}>
        <ul class="grid gap-3 sm:grid-cols-2" data-testid="heritage-categories">
          <For each={q.data.categories}>{(c: any) => (
            <li class="flex flex-col rounded-2xl border bg-card p-4">
              <Link to="/places/heritage/$category" params={{ category: c.key }} class="flex items-center justify-between gap-2 font-semibold hover:text-primary">
                <span>{c.key === "danger" ? <AlertTriangle class="mr-1 inline h-4 w-4 text-warn" /> : null}{c.title}</span><span class="tabular-nums text-muted-foreground">{n(c.total)}</span></Link>
              <span class="mt-1 text-xs text-muted-foreground">{c.blurb}</span>
              <span class="mt-2 text-xs">{c.examples.map((e: any) => e.name).join(" · ")}</span>
              <span class="mt-auto flex flex-wrap items-center gap-3 pt-2 text-[11px] text-muted-foreground">{n(c.countries)} countries
                <Show when={w.mine()?.counts[`heritage:${c.key}`]}>{(m) => <span class="text-ok"><CheckCircle2 class="mr-0.5 inline h-3 w-3" />{m().visited} of {m().total} yours</span>}</Show>
                <a href={c.unesco} target="_blank" rel="noopener" class="text-primary hover:underline">UNESCO's list ↗</a></span>
            </li>)}</For>
        </ul>
        <Show when={!w.signedIn()}><p class="text-sm"><Link to={LOGIN} class="text-primary hover:underline">Sign in</Link> to see how many you've been to.</p></Show>
        <Show when={q.data.leaders.length}>
          <section class="space-y-2"><h2 class="text-lg font-semibold"><Sparkles class="mr-1 inline h-4 w-4 text-primary" />Leading countries</h2>
            <ul class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" data-testid="heritage-leaders">
              <For each={q.data.leaders}>{(l: any) => (
                <li class="rounded-2xl border bg-card p-4"><div class="text-xs font-medium text-muted-foreground">The {l.what}</div>
                  <ol class="mt-1 space-y-0.5 text-sm"><For each={l.top}>{(t: any) => <li><span class="mr-1 tabular-nums text-muted-foreground">{t.rank}.</span>
                    <Link to="/place/$slug" params={{ slug: t.slug }} class="hover:text-primary">{t.name}</Link> <span class="text-xs text-muted-foreground">{n(t.value)}</span></li>}</For></ol></li>)}</For>
            </ul></section>
        </Show>
        <p class="text-xs text-muted-foreground">{q.data.source}. <Link to="/places/parks" class="text-primary hover:underline">Park systems</Link> · <Link to="/places/trails" class="text-primary hover:underline">Trails and scenic routes</Link></p>
      </Show>
    </div>
  );
}

/** @public (loaded by name from the router) */
export function HeritageCategory() {
  const params = useParams({ strict: false }) as () => { category: string };
  const search = useSearch({ strict: false }) as () => { cc?: string };
  const navigate = useNavigate();
  const w = useWorldProgress();
  const q = useQuery(() => ({ queryKey: ["world-heritage", params().category, search().cc ?? ""], queryFn: () => get(`/api/v1/public/world/heritage/${params().category}`, { cc: search().cc }) }));
  const [filter, setFilter] = createSignal("");
  const rows = createMemo(() => (q.data?.places ?? []).filter((p: any) => !filter() || `${p.name} ${p.country ?? ""}`.toLowerCase().includes(filter().toLowerCase())));
  const done = () => (q.data?.places ?? []).filter((p: any) => w.visited().has(p.id)).length;
  const setCc = (cc?: string) => navigate({ to: "/places/heritage/$category", params: { category: params().category }, search: { cc } as any });
  return (
    <div class="mx-auto max-w-5xl space-y-6 pb-12" data-testid="heritage-category">
      <nav aria-label="Breadcrumb" class="text-sm text-muted-foreground"><Link to="/places/heritage" class="hover:text-primary">UNESCO in full</Link> › {q.data?.category.title ?? "…"}</nav>
      <Show when={q.data} fallback={<Loading q={q} what="that list" />}>
        <Header eyebrow="UNESCO" icon={q.data.category.key === "danger" ? AlertTriangle : Landmark} title={q.data.country ? `${q.data.category.title} in ${q.data.country}` : q.data.category.title} blurb={q.data.category.blurb}>
          <p class="text-sm">{n(q.data.total)} places · <a href={q.data.category.unesco} target="_blank" rel="noopener" class="text-primary hover:underline">UNESCO's own list ↗</a></p>
          <Show when={w.mine()} fallback={<Show when={!w.signedIn()}><p class="text-sm"><Link to={LOGIN} class="text-primary hover:underline">Sign in</Link> to tick off the ones you've been to.</p></Show>}>
            <p class="text-sm" data-testid="world-progress"><CheckCircle2 class="mr-1 inline h-4 w-4 text-ok" />You've been to <b>{n(done())}</b> of {n(q.data.total)}.</p>
          </Show>
        </Header>
        <div class="flex flex-wrap gap-2" role="group" aria-label="Country">
          <Chip active={!q.data.cc} onClick={() => setCc(undefined)}>Everywhere</Chip>
          <For each={q.data.countries.slice(0, 30)}>{(c: any) => <Chip active={q.data.cc === c.cc} onClick={() => setCc(c.cc)}><Flag cc={c.cc} /> {c.name} {c.n}</Chip>}</For>
        </div>
        <PlaceMap pins={pinsOf(q.data.places, w.visited())} height={320} />
        <input aria-label="Find a place" placeholder="Find a place or country" class="w-full max-w-sm rounded-xl border bg-background px-3.5 py-2.5 text-sm" value={filter()} onInput={(e) => setFilter(e.currentTarget.value)} />
        <Show when={rows().length} fallback={<p class="text-muted-foreground">Nothing here yet: the list fills in as the place reference loads it.</p>}>
          <ul class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" data-testid="heritage-list">
            <For each={rows()}>{(p: any) => <Item x={p} visited={w.visited().has(p.id)} detail={[p.kind === "unesco" && q.data.category.key === "danger" ? p.category : null, p.year ? `since ${p.year}` : null, p.danger && q.data.category.key !== "danger" ? "in danger" : null].filter(Boolean).join(" · ")}
              out={p.unesco ? { url: p.unesco, label: "UNESCO" } : null} />}</For>
          </ul>
        </Show>
        <p class="flex flex-wrap gap-3 text-sm"><For each={q.data.others}>{(o: any) => <Link to="/places/heritage/$category" params={{ category: o.key }} class="text-primary hover:underline">{o.title}</Link>}</For></p>
      </Show>
    </div>
  );
}

// -------------------------------------------------------------------------------------------------- parks
/** @public (loaded by name from the router) */
export function Parks() {
  const w = useWorldProgress();
  const q = useQuery(() => ({ queryKey: ["world-parks"], queryFn: () => get("/api/v1/public/world/parks") }));
  const [filter, setFilter] = createSignal("");
  const rows = createMemo(() => (q.data?.countries ?? []).filter((c: any) => !filter() || `${c.name} ${c.systems.map((s: any) => s.name).join(" ")}`.toLowerCase().includes(filter().toLowerCase())));
  return (
    <div class="mx-auto max-w-5xl space-y-6 pb-12" data-testid="parks">
      <Header eyebrow="Park systems" icon={Trees} title="The world's park systems"
        blurb="National parks and the systems like them, country by country, from Wikidata. Each park links to Protected Planet for its official record." />
      <Show when={q.data} fallback={<Loading q={q} what="park systems yet" />}>
        <p class="text-sm">{n(q.data.total.parks)} parks in {n(q.data.total.systems)} systems across {n(q.data.total.countries)} countries.</p>
        <Show when={!w.signedIn()}><p class="text-sm"><Link to={LOGIN} class="text-primary hover:underline">Sign in</Link> to see how many you've been to.</p></Show>
        <input aria-label="Find a country or system" placeholder="Find a country or system" class="w-full max-w-sm rounded-xl border bg-background px-3.5 py-2.5 text-sm" value={filter()} onInput={(e) => setFilter(e.currentTarget.value)} />
        <ul class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="park-countries">
          <For each={rows()}>{(c: any) => (
            <li class="rounded-2xl border bg-card p-4">
              <Link to="/places/parks/country/$cc" params={{ cc: c.cc }} class="flex items-center justify-between gap-2 font-semibold hover:text-primary"><span><Flag cc={c.cc} /> {c.name}</span>
                <span class="text-xs tabular-nums text-muted-foreground">{n(c.parks)}</span></Link>
              <ul class="mt-2 space-y-0.5 text-sm"><For each={c.systems}>{(s: any) => (
                <li class="flex justify-between gap-2"><Link to="/places/parks/system/$system" params={{ system: s.key }} class="hover:text-primary">{s.name}</Link>
                  <span class="text-xs tabular-nums text-muted-foreground">{w.mine()?.counts[`park:${s.key}`] ? `${w.mine()!.counts[`park:${s.key}`].visited}/` : ""}{n(s.parks)}</span></li>)}</For></ul>
            </li>)}</For>
        </ul>
        <p class="text-xs text-muted-foreground">{q.data.source}.</p>
      </Show>
    </div>
  );
}

/** @public (loaded by name from the router) */
export function ParkSystem() {
  const params = useParams({ strict: false }) as () => { system: string };
  const w = useWorldProgress();
  const q = useQuery(() => ({ queryKey: ["world-park-system", params().system], queryFn: () => get(`/api/v1/public/world/parks/system/${params().system}`) }));
  return (
    <div class="mx-auto max-w-5xl space-y-6 pb-12" data-testid="park-system">
      <nav aria-label="Breadcrumb" class="text-sm text-muted-foreground"><Link to="/places/parks" class="hover:text-primary">Park systems</Link>
        <Show when={q.data}> › <Link to="/places/parks/country/$cc" params={{ cc: q.data.system.cc }} class="hover:text-primary">{q.data.system.country}</Link></Show></nav>
      <Show when={q.data} fallback={<Loading q={q} what="that park system" />}>
        <Header eyebrow="Park system" icon={Trees} title={q.data.system.name} blurb={`${n(q.data.system.parks)} ${q.data.system.type ?? "park"}${q.data.system.parks === 1 ? "" : "s"} in ${q.data.system.country}, from Wikidata.`}>
          <Mine w={w} k={`park:${q.data.system.key}`} what="of them" total={q.data.system.parks} />
          <Show when={q.data.protected_planet}><a href={q.data.protected_planet} target="_blank" rel="noopener" class="text-sm text-primary hover:underline">Protected areas of {q.data.system.country} on Protected Planet ↗</a></Show>
        </Header>
        <PlaceMap pins={pinsOf(q.data.parks, w.visited())} height={320} />
        <ul class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" data-testid="park-list">
          <For each={q.data.parks}>{(p: any) => <Item x={p} visited={w.visited().has(p.id)} detail={[p.iucn, p.year ? `since ${p.year}` : null].filter(Boolean).join(" · ")} />}</For>
        </ul>
        <Show when={q.data.others.length}><p class="flex flex-wrap gap-3 text-sm">Also in {q.data.system.country}: <For each={q.data.others}>{(o: any) => <Link to="/places/parks/system/$system" params={{ system: o.key }} class="text-primary hover:underline">{o.name} ({o.parks})</Link>}</For></p></Show>
      </Show>
    </div>
  );
}

/** @public (loaded by name from the router) */
export function ParkCountry() {
  const params = useParams({ strict: false }) as () => { cc: string };
  const w = useWorldProgress();
  const q = useQuery(() => ({ queryKey: ["world-park-country", params().cc], queryFn: () => get(`/api/v1/public/world/parks/country/${params().cc}`) }));
  return (
    <div class="mx-auto max-w-5xl space-y-6 pb-12" data-testid="park-country">
      <nav aria-label="Breadcrumb" class="text-sm text-muted-foreground"><Link to="/places/parks" class="hover:text-primary">Park systems</Link> › {q.data?.country ?? "…"}</nav>
      <Show when={q.data} fallback={<Loading q={q} what="parks there" />}>
        <Header eyebrow="Parks by country" icon={Trees} title={`Parks of ${q.data.country}`} blurb={`${n(q.data.total)} parks in ${n(q.data.systems.length)} systems, from Wikidata.`}>
          <Mine w={w} k={`parks:${q.data.cc}`} what="of them" total={q.data.total} />
          <p class="flex flex-wrap gap-3 text-sm"><Show when={q.data.slug}><Link to="/place/$slug" params={{ slug: q.data.slug }} class="text-primary hover:underline">{q.data.country}'s page</Link></Show>
            <Show when={q.data.protected_planet}><a href={q.data.protected_planet} target="_blank" rel="noopener" class="text-primary hover:underline">Every protected area on Protected Planet ↗</a></Show></p>
        </Header>
        <PlaceMap pins={pinsOf(q.data.systems.flatMap((s: any) => s.parks), w.visited())} height={320} />
        <For each={q.data.systems} fallback={<p class="text-muted-foreground">No parks listed here yet.</p>}>{(s: any) => (
          <section class="space-y-2"><h2 class="text-lg font-semibold"><Link to="/places/parks/system/$system" params={{ system: s.key }} class="hover:text-primary">{s.name}</Link> <span class="text-sm font-normal text-muted-foreground">{n(s.parks.length)}</span></h2>
            <ul class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3"><For each={s.parks}>{(p: any) => <Item x={p} visited={w.visited().has(p.id)} detail={p.iucn ?? undefined} />}</For></ul></section>)}</For>
      </Show>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------- trails
const km = (v: number | null) => (v == null ? null : `${n(v)} km`);
/** @public (loaded by name from the router) */
export function Trails() {
  const search = useSearch({ strict: false }) as () => { type?: string; cc?: string };
  const navigate = useNavigate();
  const w = useWorldProgress();
  const q = useQuery(() => ({ queryKey: ["world-trails", search().type ?? "", search().cc ?? ""], queryFn: () => get("/api/v1/public/world/trails", { type: search().type, cc: search().cc }) }));
  const set = (s: Record<string, string | undefined>) => navigate({ to: "/places/trails", search: { ...search(), ...s } as any });
  const done = () => (q.data?.trails ?? []).filter((t: any) => w.visited().has(t.id)).length;
  return (
    <div class="mx-auto max-w-5xl space-y-6 pb-12" data-testid="trails">
      <Header eyebrow="Trails and scenic routes" icon={Footprints} title={q.data?.type?.title ?? "Trails and scenic routes"}
        blurb={q.data?.type?.blurb ?? "Long-distance trails, pilgrimage routes and scenic byways, from Wikidata. Each route opens on OpenStreetMap, where it's drawn."}>
        <Show when={q.data && w.mine()} fallback={<Show when={!w.signedIn()}><p class="text-sm"><Link to={LOGIN} class="text-primary hover:underline">Sign in</Link> to tick off the routes you've been on.</p></Show>}>
          <p class="text-sm" data-testid="world-progress"><CheckCircle2 class="mr-1 inline h-4 w-4 text-ok" />You've been on <b>{n(done())}</b> of {n(q.data.total)} (a check-in at its start, its end or its marked point).</p>
        </Show>
      </Header>
      <Show when={q.data} fallback={<Loading q={q} what="routes of that kind" />}>
        <div class="flex flex-wrap gap-2" role="group" aria-label="Kind of route">
          <Chip active={!q.data.type} onClick={() => set({ type: undefined })}>All</Chip>
          <For each={q.data.types}>{(t: any) => <Chip active={q.data.type?.slug === t.slug} onClick={() => set({ type: t.slug })}>{t.title} {t.n}</Chip>}</For>
        </div>
        <div class="flex flex-wrap gap-2" role="group" aria-label="Country">
          <Chip active={!q.data.cc} onClick={() => set({ cc: undefined })}>Everywhere</Chip>
          <For each={q.data.countries.slice(0, 30)}>{(c: any) => <Chip active={q.data.cc === c.cc} onClick={() => set({ cc: c.cc })}><Flag cc={c.cc} /> {c.name} {c.n}</Chip>}</For>
        </div>
        <Show when={q.data.trails.length} fallback={<p class="text-muted-foreground">No routes listed here yet.</p>}>
          <ul class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" data-testid="trail-list">
            <For each={q.data.trails}>{(t: any) => <Item x={t} visited={w.visited().has(t.id)} detail={[t.category, km(t.length_km)].filter(Boolean).join(" · ")} />}</For>
          </ul>
        </Show>
        <p class="text-xs text-muted-foreground">{q.data.note} Lengths from Wikidata, or from OpenStreetMap's own distance tag. <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener" class="text-primary hover:underline">© OpenStreetMap contributors <ArrowUpRight class="inline h-3 w-3" /></a></p>
      </Show>
    </div>
  );
}
