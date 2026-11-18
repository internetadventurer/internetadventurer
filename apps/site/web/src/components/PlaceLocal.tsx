/**
 * The local view on a place page (docs/specs/world.md, "Global and local views"): a map with the place's outline where an
 * open source lets us keep one, your own progress when you're signed in, a city's best neighbourhoods and famous streets
 * (each with why), what's inside a neighbourhood or on a street, its parks, landmarks and culture, Michelin stars, the
 * community's favourites (only above a minimum group) and every best-of list that covers it, as links.
 */
import { Link } from "@tanstack/solid-router";
import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { ArrowUpRight, Award, CheckCircle2, GitCompare, Route, Users } from "@lucide/solid";
import { get } from "~/lib/api";
import { useSession } from "~/lib/session";
import { n } from "~/lib/utils";
import { PlaceMap, type Pin } from "~/components/PlaceMap";

type Child = { id: string; kind: string; name: string; slug: string; type?: string | null; lat?: number | null; lng?: number | null; population?: number | null };
const KIND_WORDS: Record<string, [string, string]> = { region: ["region", "regions"], city: ["city", "cities"], neighbourhood: ["neighbourhood", "neighbourhoods"],
  street: ["famous street or square", "famous streets and squares"], place: ["place worth knowing", "places worth knowing"] };
const when = (s: number) => new Date(s * 1000).toLocaleDateString(undefined, { year: "numeric", month: "short" });
const stars = (k: number | null) => (k ? "★".repeat(Math.min(3, k)) : "★");

const Section = (p: { title: string; note?: string; children: any; testid?: string }) => (
  <section class="space-y-3" data-testid={p.testid}>
    <div class="flex flex-wrap items-baseline gap-2"><h2 class="text-lg font-semibold tracking-tight">{p.title}</h2><Show when={p.note}><span class="text-xs text-muted-foreground">{p.note}</span></Show></div>
    {p.children}
  </section>
);
const Why = (p: { why: string[] }) => <Show when={p.why.length}><ul class="mt-1 space-y-0.5 text-xs text-muted-foreground"><For each={p.why}>{(w) => <li>· {w}</li>}</For></ul></Show>;

/** Your progress here: fetched only for a signed-in member, into a signal (never a disabled query). */
function useProgress(slug: () => string) {
  const ses = useSession();
  const [mine, setMine] = createSignal<any>(null);
  createEffect(() => [ses.data?.user?.id ?? null, slug()] as const, ([uid, s]) => {
    setMine(null);
    if (uid) get(`/api/v1/discover/progress/${s}`).then(setMine).catch(() => setMine(null));
  });
  return mine;
}

export function PlaceLocal(props: { d: any; slug: string }) {
  const local = () => props.d.local ?? {};
  const place = () => props.d.place;
  const mine = useProgress(() => props.slug);
  const visited = createMemo(() => new Set<string>(mine()?.visited_ids ?? []));
  const pins = createMemo<Pin[]>(() => {
    const kids = (props.d.children as Child[]).filter((c) => c.lat != null && c.lng != null && (place().kind !== "country" || c.kind === "city"));
    const inside = (local().inside?.places ?? []) as Child[];
    const xs = place().kind === "neighbourhood" || place().kind === "street" ? inside : kids;
    return xs.slice(0, 400).map((c) => ({ id: c.id, name: c.name, slug: c.slug, lat: c.lat!, lng: c.lng!, visited: visited().has(c.id), label: c.type ?? KIND_WORDS[c.kind]?.[0] ?? c.kind }));
  });
  const center = () => (place().lat != null ? { lat: place().lat, lng: place().lng } : null);
  const zoom = () => ({ country: 4, region: 6, city: 11, neighbourhood: 14, street: 15, place: 15 } as Record<string, number>)[place().kind] ?? 10;
  const michelinGuide = () => (local().lists ?? []).find((l: any) => l.id === "michelin_guide")?.url ?? "https://guide.michelin.com";
  const allHoods = () => (props.d.children as Child[]).filter((c) => c.kind === "neighbourhood");
  const other = () => (props.d.children as Child[]).filter((c) => c.kind === "place" && !(local().groups ?? []).some((g: any) => g.places.some((p: any) => p.id === c.id)));
  return (
    <>
      <Show when={pins().length || local().shape || center()}>
        <Section title="Map" note={local().shape ? "Outline and what's in it" : undefined} testid="place-map-section">
          <PlaceMap outline={local().shape?.geometry ?? null} pins={pins()} center={center()} zoom={zoom()} height={place().kind === "country" ? 380 : 320} />
          <p class="text-xs text-muted-foreground" data-testid="outline-credit">
            <Show when={local().shape} fallback={<>{place().kind === "neighbourhood" || place().kind === "street" ? `No open outline we may keep yet, so "in it" means within ${local().inside?.how?.replace("within ", "") ?? "a short walk"} of its centre.` : ""}</>}>
              Outline: <a href={local().shape.licence_url ?? "#"} target="_blank" rel="noopener" class="text-primary hover:underline">{local().shape.attribution ?? local().shape.source_name}</a>, licence {local().shape.license}.
              <Show when={local().shape.record}> <a href={local().shape.record} target="_blank" rel="noopener" class="text-primary hover:underline">See the record ↗</a></Show>
            </Show>
          </p>
        </Section>
      </Show>

      <Show when={mine()}>{(m) => (
        <Section title="Your progress" testid="your-progress">
          <div class="space-y-2 rounded-2xl border bg-card p-4 text-sm">
            <p class="flex items-center gap-2"><CheckCircle2 class={`h-4 w-4 ${m().visited ? "text-ok" : "text-muted-foreground"}`} />
              {m().visited ? `You've been here: ${n(m().checkins)} check-in${m().checkins === 1 ? "" : "s"} at ${n(m().places)} place${m().places === 1 ? "" : "s"}${m().first ? `, first in ${when(m().first)}` : ""}${m().last && m().last !== m().first ? `, last in ${when(m().last)}` : ""}.` : "Not yet: nothing in your history here."}</p>
            <div class="flex flex-wrap gap-2">
              <For each={Object.entries(m().children ?? {}) as [string, { visited: number; total: number }][]}>{([k, c]) => (
                <span class="rounded-full bg-muted px-3 py-1 text-xs"><b>{c.visited}</b> of {c.total} {KIND_WORDS[k]?.[c.total === 1 ? 0 : 1] ?? k}</span>)}</For>
            </div>
          </div>
        </Section>)}
      </Show>

      <Show when={local().neighbourhoods?.length}>
        <Section title="Best neighbourhoods" note="Named by ranking publishers, loved by the community, and most written about" testid="best-neighbourhoods">
          <ol class="grid gap-2 sm:grid-cols-2">
            <For each={local().neighbourhoods}>{(h: any) => (
              <li class="rounded-2xl border bg-card p-4">
                <div class="flex items-start justify-between gap-2">
                  <Link to="/place/$slug" params={{ slug: h.slug }} class="font-medium hover:text-primary"><span class="mr-1.5 text-muted-foreground tabular-nums">{h.rank}.</span>{h.name}</Link>
                  <Show when={visited().has(h.id)}><CheckCircle2 class="h-4 w-4 shrink-0 text-ok" aria-label="You've been" /></Show>
                </div>
                <Why why={h.why} />
              </li>)}</For>
          </ol>
          <Show when={allHoods().length > (local().neighbourhoods?.length ?? 0)}>
            <details class="text-sm"><summary class="cursor-pointer text-primary">All {allHoods().length} neighbourhoods</summary>
              <ul class="mt-2 flex flex-wrap gap-2"><For each={allHoods()}>{(c) => <li><Link to="/place/$slug" params={{ slug: c.slug }} class="rounded-full border px-3 py-1 text-xs hover:border-primary/40">{c.name}</Link></li>}</For></ul>
            </details>
          </Show>
        </Section>
      </Show>

      <Show when={local().streets?.length}>
        <Section title="Famous streets and squares" note="Most written-about first" testid="famous-streets">
          <ol class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <For each={local().streets}>{(s: any) => (
              <li class="rounded-2xl border bg-card p-4">
                <div class="flex items-start justify-between gap-2">
                  <Link to="/place/$slug" params={{ slug: s.slug }} class="font-medium hover:text-primary"><Route class="mr-1 inline h-3.5 w-3.5 text-primary" />{s.name}</Link>
                  <Show when={visited().has(s.id)}><CheckCircle2 class="h-4 w-4 shrink-0 text-ok" aria-label="You've walked it" /></Show>
                </div>
                <Why why={s.why} />
              </li>)}</For>
          </ol>
          <Link to="/places/streets" class="text-sm text-primary hover:underline">Famous streets of the world →</Link>
        </Section>
      </Show>

      <Show when={local().inside}>
        <Section title={place().kind === "street" ? `On ${place().name}` : `In ${place().name}`} note={local().inside.how === "outline" ? "Inside its outline" : `Within ${local().inside.how.replace("within ", "")} of its centre`} testid="inside">
          <Show when={local().inside.places.length} fallback={<p class="text-sm text-muted-foreground">We don't know of anything notable here yet.</p>}>
            <ul class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              <For each={local().inside.places}>{(x: any) => (
                <li><Link to="/place/$slug" params={{ slug: x.slug }} class="flex items-center justify-between gap-2 rounded-xl border bg-card px-3.5 py-2.5 text-sm hover:border-primary/40">
                  <span class="min-w-0"><span class="font-medium">{x.name}</span> <span class="text-xs text-muted-foreground">{x.type ?? x.kind}</span></span>
                  <Show when={visited().has(x.id)}><CheckCircle2 class="h-4 w-4 text-ok" /></Show></Link></li>)}</For>
            </ul>
          </Show>
        </Section>
      </Show>

      <Show when={local().compare?.length}>
        <Section title="Compare" testid="compare-picks">
          <div class="flex flex-wrap gap-2 text-sm"><GitCompare class="h-4 w-4 text-primary" />
            <For each={local().compare}>{(x: any) => <Link to="/places/compare" search={{ a: props.slug, b: x.slug } as any} class="rounded-full border px-3 py-1 text-xs hover:border-primary/40">{place().name} vs {x.name}</Link>}</For>
          </div>
        </Section>
      </Show>

      <For each={local().groups ?? []}>{(g: any) => (
        <Section title={g.label} note={g.key === "food" ? "Michelin stars are open award records from Wikidata; the guide has the details" : undefined} testid={`group-${g.key}`}>
          <ul class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <For each={g.places}>{(c: any) => {
              const m = () => (local().michelin ?? []).find((x: any) => x.id === c.id);
              return (
                <li><Link to="/place/$slug" params={{ slug: c.slug }} class="flex items-center justify-between gap-2 rounded-xl border bg-card px-3.5 py-2.5 text-sm hover:border-primary/40">
                  <span class="min-w-0"><span class="font-medium">{c.name}</span> <span class="text-xs text-muted-foreground">{m() ? `${stars(m().stars)} Michelin${m().year ? ` ${m().year}` : ""}` : c.type ?? ""}</span></span>
                  <Show when={visited().has(c.id)}><CheckCircle2 class="h-4 w-4 text-ok" /></Show></Link></li>);
            }}</For>
          </ul>
          <Show when={g.key === "food"}><a href={michelinGuide()} target="_blank" rel="noopener" class="text-sm text-primary hover:underline">Open the MICHELIN Guide ↗</a></Show>
        </Section>)}</For>
      <Show when={other().length}>
        <Section title="More places worth knowing" note="Most written-about first">
          <ul class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <For each={other()}>{(c) => <li><Link to="/place/$slug" params={{ slug: c.slug }} class="flex items-center justify-between gap-2 rounded-xl border bg-card px-3.5 py-2.5 text-sm hover:border-primary/40">
              <span class="min-w-0"><span class="font-medium">{c.name}</span> <span class="text-xs text-muted-foreground">{c.type ?? ""}</span></span></Link></li>}</For>
          </ul>
        </Section>
      </Show>

      <Show when={local().community}>{(c) => (
        <Section title="Explorers' favourites here" note={`From ${n(c().explorers)} explorers who share their favourites; a place shows once at least ${c().min_members} of them chose it`} testid="community-favourites">
          <Show when={c().places.length} fallback={<p class="text-sm text-muted-foreground">No place here is a favourite of {c().min_members} explorers yet.</p>}>
            <ul class="grid gap-2 sm:grid-cols-2">
              <For each={c().places}>{(p: any) => (
                <li class="flex items-center justify-between gap-2 rounded-xl border bg-card px-3.5 py-2.5 text-sm">
                  <span class="min-w-0"><span class="font-medium">{p.name}</span> <span class="text-xs text-muted-foreground">{p.category ?? ""}</span></span>
                  <span class="flex shrink-0 items-center gap-1 text-xs text-muted-foreground"><Users class="h-3.5 w-3.5" />{p.members}</span></li>)}</For>
            </ul>
          </Show>
        </Section>)}
      </Show>

      <Show when={local().lists?.length}>
        <Section title="Best-of lists that cover it" note="Links only: each publisher's list lives on its own site" testid="place-lists">
          <ul class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <For each={local().lists}>{(l: any) => (
              <li><a href={l.url} target="_blank" rel="noopener" class="flex h-full flex-col rounded-2xl border bg-card p-4 transition hover:border-primary/40">
                <span class="flex items-center justify-between gap-2 font-medium">{l.title}<ArrowUpRight class="h-4 w-4 shrink-0 text-muted-foreground" /></span>
                <span class="mt-1 text-xs text-muted-foreground">{l.what}</span>
                <span class="mt-auto pt-2 text-[11px] text-muted-foreground">{l.scope === "guide" ? `${l.publisher}: a guide for here` : `${l.publisher}: worldwide`}{l.edition ? ` · ${l.edition}` : ""}</span>
              </a></li>)}</For>
          </ul>
          <Link to="/places/lists" class="text-sm text-primary hover:underline">Every best-of list we cite or link to →</Link>
        </Section>
      </Show>
    </>
  );
}

/** Awards from open award records, newest first. */
export function Awards(props: { awards: any }) {
  const list = () => (Array.isArray(props.awards?.value) ? props.awards.value : []) as { name: string; year: string | null }[];
  return (
    <Show when={list().length}>
      <Section title="Awards" note="Open award records (Wikidata), with the year" testid="awards">
        <ul class="grid gap-2 sm:grid-cols-2">
          <For each={list()}>{(a) => <li class="flex items-center gap-3 rounded-2xl border bg-card p-4 text-sm"><Award class="h-4 w-4 shrink-0 text-warn" /><span><b>{a.name}</b>{a.year ? ` · ${a.year}` : ""}</span></li>}</For>
        </ul>
      </Section>
    </Show>
  );
}
