/**
 * /places/best: best places to start fresh, a dashboard over the open data. Pick a profile (a fresh start, close to
 * nature, raising a family, working remotely…), a level (countries, US states, US metro areas, world cities), and
 * change any weight; the ranking recomputes on the server from every criterion with data, researched or gathered.
 * Every score opens to its parts, every value to its source. State lives in the address, so a view can be shared.
 */
import { Link, useNavigate, useSearch } from "@tanstack/solid-router";
import { useQuery } from "@tanstack/solid-query";
import { createMemo, createSignal, For, Show } from "solid-js";
import { ArrowUpRight, BookOpen, Compass, Info, Plane, RotateCcw, Scale, Sparkles, X } from "@lucide/solid";
import { get } from "~/lib/api";
import { cn, compact, n } from "~/lib/utils";
import { Flag } from "~/components/Flag";
import { PageHeader } from "~/components/Stat";
import { PlaceMap } from "~/components/PlaceMap";
import { Skeleton } from "~/components/ui/skeleton";

export const LEVEL_LABEL: Record<string, string> = { country: "Countries", region: "US states", metro: "US metro areas", city: "World cities" };
type S = { profile?: string; level?: string; cc?: string; [k: string]: string | undefined };

/** A value as people read it: a list's length, a rate with its unit, a ranking's rank. */
export function fmt(v: any, unit: string | null | undefined) {
  if (v == null) return "—";
  if (Array.isArray(v)) return `${v.length}`;
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "number") {
    if (unit === "percent") return `${Math.round(v * 100) / 100}%`;
    if (unit === "USD" || unit?.startsWith("USD")) return `$${n(Math.round(v))}${unit === "USD" ? "" : unit.slice(3)}`;
    if (unit === "rank") return `#${v}`;
    if (unit === "people" || unit === "arrivals") return compact(v);
    if (unit === "ratio" || unit === "index 0-1") return v.toFixed(2);
    return `${n(Math.round(v * 10) / 10)}${unit && !["text", "list"].includes(unit) ? ` ${unit}` : ""}`;
  }
  const s = String(v);
  return s.length > 60 ? `${s.slice(0, 57)}…` : s;
}

/** A thin score bar, labelled, never colour alone. */
export const Bar = (p: { value: number | null; label?: string; tone?: "primary" | "ok" | "muted" }) => (
  <div class="flex items-center gap-2" title={p.label}>
    <div class="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" role="presentation">
      <Show when={p.value != null}><div class={cn("h-full rounded-full", p.tone === "ok" ? "bg-ok" : p.tone === "muted" ? "bg-muted-foreground/50" : "bg-primary")} style={{ width: `${Math.max(2, Math.min(100, (p.value ?? 0) * 100))}%` }} /></Show>
    </div>
    <span class="w-10 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{p.value == null ? "—" : Math.round(p.value * 100)}</span>
  </div>
);

export default function BestPlaces() {
  const search = useSearch({ strict: false }) as () => S;
  const navigate = useNavigate();
  const set = (s: Partial<S>) => navigate({ to: "/places/best", search: { ...search(), ...s } as any, replace: true });
  const level = () => search().level ?? "country";
  const profile = () => search().profile ?? "start-fresh";
  const weights = () => Object.fromEntries(Object.entries(search()).filter(([k, v]) => k.startsWith("w.") && v != null)) as Record<string, string>;
  const q = useQuery(() => ({ queryKey: ["rankings", profile(), level(), search().cc ?? "", weights()],
    queryFn: () => get("/api/v1/public/rankings", { profile: profile(), level: level(), cc: search().cc, ...weights() }), placeholderData: (prev: any) => prev }));
  const [open, setOpen] = createSignal<string | null>(null);
  const [compare, setCompare] = createSignal<string[]>([]);
  const crit = createMemo(() => new Map<string, any>((q.data?.criteria ?? []).map((c: any) => [c.id, c])));
  const groupLabel = createMemo(() => new Map<string, string>((q.data?.groups ?? []).map((g: any) => [g.id, g.label])));
  /** The groups that can move this ranking: those with a scored criterion that has data here. */
  const groups = createMemo(() => {
    const ids = new Set((q.data?.criteria ?? []).filter((c: any) => c.better && c.places > 0).map((c: any) => c.group));
    return (q.data?.groups ?? []).filter((g: any) => ids.has(g.id));
  });
  const ranked = createMemo(() => (q.data?.places ?? []).filter((p: any) => p.rank));
  const apart = createMemo(() => (q.data?.places ?? []).filter((p: any) => !p.rank));
  const profiles = createMemo(() => (q.data?.profiles ?? []).filter((p: any) => p.levels.includes(level())));
  const weightOf = (g: string) => Number(weights()[`w.${g}`] ?? q.data?.profile?.weights?.[g] ?? 0);
  const changed = () => Object.keys(weights()).length > 0;
  const selected = createMemo(() => (q.data?.places ?? []).find((p: any) => p.id === open()));
  const label = (id: string) => crit().get(id)?.label ?? id;
  const used = createMemo(() => (q.data?.criteria ?? []).filter((c: any) => c.better && weightOf(c.group) > 0 && c.places > 0));
  const mean = createMemo(() => { const r = ranked(); return r.length ? r.reduce((s: number, p: any) => s + p.coverage, 0) / r.length : 0; });

  return (
    <div class="space-y-8" data-testid="best-places">
      <PageHeader eyebrow="Best places" title="Best places to start fresh"
        subtitle="Countries, US states, metro areas and cities, ranked by what matters to you, on every open source we have and our own research. Every value links to its source."
        actions={<Link to="/places/move" class="rounded-full bg-white/15 px-4 py-2 text-sm font-semibold text-white hover:bg-white/25"><Plane class="mr-1 inline h-4 w-4" />Where should I move from here?</Link>} />

      <section class="space-y-3" aria-label="What to rank">
        <div class="flex flex-wrap gap-2" role="tablist" aria-label="Level" data-testid="levels">
          <For each={["country", "region", "metro", "city"]}>{(l) => (
            <button type="button" role="tab" aria-selected={level() === l ? "true" : "false"} onClick={() => set({ level: l, cc: undefined, ...(profiles().some((p: any) => p.id === profile()) ? {} : { profile: undefined }) })}
              class={cn("rounded-full border px-4 py-1.5 text-sm", level() === l ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:border-primary/40")}>{LEVEL_LABEL[l]}</button>)}</For>
        </div>
        <div class="flex flex-wrap gap-2" data-testid="profiles">
          <For each={profiles()}>{(p: any) => (
            <button type="button" aria-pressed={profile() === p.id ? "true" : "false"} title={p.description}
              onClick={() => navigate({ to: "/places/best", search: { level: level(), profile: p.id } as any, replace: true })}
              class={cn("rounded-full border px-3 py-1 text-xs", profile() === p.id ? "border-primary bg-primary/10 font-semibold" : "hover:border-primary/40")}>{p.label}</button>)}</For>
        </div>
        <Show when={q.data?.profile}><p class="text-sm text-muted-foreground">{q.data.profile.description}</p></Show>
      </section>

      <div class="grid gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <aside class="space-y-4">
          <div class="rounded-3xl border bg-card p-4" data-testid="weights">
            <div class="mb-2 flex items-center justify-between"><h2 class="font-semibold"><Scale class="mr-1 inline h-4 w-4 text-primary" />Weights</h2>
              <Show when={changed()}><button type="button" class="text-xs text-primary hover:underline" onClick={() => navigate({ to: "/places/best", search: { level: level(), profile: profile() } as any, replace: true })}><RotateCcw class="mr-0.5 inline h-3 w-3" />Reset</button></Show></div>
            <p class="mb-3 text-xs text-muted-foreground">0 leaves a group out; 5 counts most. A group's weight is shared among its criteria.</p>
            <ul class="space-y-2.5">
              <For each={groups()}>{(g: any) => (
                <li><label class="flex items-center justify-between text-sm"><span>{g.label}</span><span class="tabular-nums text-muted-foreground">{weightOf(g.id)}</span></label>
                  <input type="range" min="0" max="5" step="1" aria-label={`Weight for ${g.label}`} value={weightOf(g.id)} class="w-full accent-[var(--color-primary)]"
                    onChange={(e) => set({ [`w.${g.id}`]: e.currentTarget.value })} /></li>)}</For>
            </ul>
          </div>
          <div class="rounded-3xl border bg-card p-4 text-sm" data-testid="method">
            <h2 class="mb-1 font-semibold"><Info class="mr-1 inline h-4 w-4 text-primary" />How it's calculated</h2>
            <p class="text-muted-foreground">Each criterion is scored across the places shown, from 0 (worst) to 100 (best), flipped where lower is better. Missing data is skipped, never counted as good. A place with under half the weight covered is listed apart. A country's value stands in for its cities where the criterion allows, and says so.</p>
            <p class="mt-2 text-xs text-muted-foreground">There is no single best place: a ranking only reflects the weights. Check each source before you move.</p>
            <Link to="/open/data/places" class="mt-2 inline-block text-xs text-primary hover:underline"><BookOpen class="mr-1 inline h-3 w-3" />The data, its coverage and how to add to it →</Link>
          </div>
        </aside>

        <div class="min-w-0 space-y-4">
          <Show when={q.data} fallback={<div class="space-y-2"><Skeleton class="h-24" /><Skeleton class="h-96" /></div>}>
            <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" data-testid="summary">
              <div class="rounded-3xl border bg-card p-4"><div class="text-xs text-muted-foreground">Ranked</div><div class="font-display text-3xl font-semibold tabular-nums">{n(ranked().length)}</div><div class="text-xs text-muted-foreground">{apart().length ? `${n(apart().length)} more without enough data` : "every place has enough data"}</div></div>
              <div class="rounded-3xl border bg-card p-4"><div class="text-xs text-muted-foreground">Criteria scored</div><div class="font-display text-3xl font-semibold tabular-nums">{used().length}</div><div class="text-xs text-muted-foreground">in {new Set(used().map((c: any) => c.group)).size} groups</div></div>
              <div class="rounded-3xl border bg-card p-4"><div class="text-xs text-muted-foreground">Data coverage</div><div class="font-display text-3xl font-semibold tabular-nums">{Math.round(mean() * 100)}%</div><div class="text-xs text-muted-foreground">of the weight, on average</div></div>
              <div class="rounded-3xl border bg-card p-4"><div class="text-xs text-muted-foreground">Top under these weights</div>
                <Show when={ranked()[0]} fallback={<div class="text-sm">—</div>}>{(t) => <div class="truncate font-display text-xl font-semibold"><Flag cc={t().cc} /> {t().name}</div>}</Show>
                <div class="text-xs text-muted-foreground">{ranked()[0] ? `score ${ranked()[0].score}` : ""}</div></div>
            </div>

            <Show when={ranked().some((p: any) => p.lat != null)}>
              <div class="overflow-hidden rounded-3xl border" data-testid="best-map">
                <PlaceMap height={300} pins={ranked().slice(0, 25).filter((p: any) => p.lat != null).map((p: any) => ({ id: p.id, name: `${p.rank}. ${p.name}`, slug: p.slug, lat: p.lat, lng: p.lng, label: String(p.rank) }))} />
              </div>
            </Show>

            <div class="rounded-3xl border bg-card" data-testid="ranking">
              <div class="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3"><h2 class="font-semibold">Ranking</h2>
                <Show when={compare().length}><button type="button" class="text-xs text-primary hover:underline" onClick={() => setCompare([])}>Clear the comparison ({compare().length})</button></Show></div>
              <ol class="divide-y">
                <For each={ranked()}>{(p: any) => (
                  <li class={cn("grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-3 px-4 py-3 sm:grid-cols-[2.5rem_minmax(0,14rem)_minmax(0,1fr)_auto]", open() === p.id && "bg-primary/5")}>
                    <span class="font-display text-xl font-semibold tabular-nums text-muted-foreground">{p.rank}</span>
                    <button type="button" class="min-w-0 text-left" onClick={() => setOpen(open() === p.id ? null : p.id)} aria-expanded={open() === p.id ? "true" : "false"}>
                      <span class="block truncate font-medium hover:text-primary"><Flag cc={p.cc} /> {p.name}</span>
                      <span class="block text-xs text-muted-foreground">{p.strongest.slice(0, 2).map(label).join(" · ")}</span></button>
                    <div class="col-span-2 mt-2 sm:col-span-1 sm:mt-0"><Bar value={p.score / 100} label={`Score ${p.score}`} />
                      <span class="text-[11px] text-muted-foreground">{Math.round(p.coverage * 100)}% of the weight has data</span></div>
                    <label class="col-span-2 mt-1 flex items-center gap-1 text-xs text-muted-foreground sm:col-span-1 sm:mt-0">
                      <input type="checkbox" checked={compare().includes(p.id)} disabled={!compare().includes(p.id) && compare().length >= 3}
                        onChange={(e) => setCompare(e.currentTarget.checked ? [...compare(), p.id] : compare().filter((x) => x !== p.id))} />Compare</label>
                    <Show when={open() === p.id && selected()}>{(s) => <Detail p={s()} crit={crit()} groupLabel={groupLabel()} />}</Show>
                  </li>)}</For>
              </ol>
            </div>

            <Show when={compare().length >= 2}><Comparison ids={compare()} places={q.data.places} crit={crit()} used={used()} onClose={() => setCompare([])} /></Show>

            <Show when={apart().length}>
              <details class="rounded-3xl border bg-card p-4" data-testid="not-ranked"><summary class="cursor-pointer text-sm font-medium">Not enough data to rank ({apart().length})</summary>
                <p class="mt-2 text-xs text-muted-foreground">Under half of the weight has data for these. Help fill the gaps from each place's page, or in the open data repository.</p>
                <ul class="mt-2 flex flex-wrap gap-2 text-sm"><For each={apart()}>{(p: any) => <li><Link to="/place/$slug" params={{ slug: p.slug }} class="rounded-full border px-2.5 py-1 hover:border-primary/40">{p.name}</Link></li>}</For></ul>
              </details>
            </Show>
          </Show>
        </div>
      </div>
      <p class="text-xs text-muted-foreground"><Sparkles class="mr-1 inline h-3 w-3" />Sources: the World Bank (CC BY 4.0), Wikidata (CC0), UNESCO's lists, the final CIA World Factbook, published rankings (rank and year only) and Internet Adventurer's open research (CC0), each value citing its own source. <Link to="/open/data/places" class="text-primary hover:underline">About the data</Link>.</p>
    </div>
  );
}

/** One place's score, part by part: each criterion's value, where it came from, and how it scored against the rest. */
function Detail(p: { p: any; crit: Map<string, any>; groupLabel: Map<string, string> }) {
  const parts = () => [...p.p.parts].filter((x: any) => x.weight > 0).sort((a: any, b: any) => (b.weight - a.weight) || ((b.normalised ?? -1) - (a.normalised ?? -1)));
  return (
    <div class="col-span-full mt-3 space-y-3 rounded-2xl border bg-background p-4" data-testid="score-detail">
      <div class="flex flex-wrap items-center justify-between gap-2"><span class="text-sm font-semibold">Why {p.p.name} scores {p.p.score}</span>
        <Link to="/place/$slug" params={{ slug: p.p.slug }} class="text-xs text-primary hover:underline">Its page <ArrowUpRight class="inline h-3 w-3" /></Link></div>
      <ul class="grid gap-x-6 gap-y-2 md:grid-cols-2">
        <For each={parts()}>{(x: any) => { const c = p.crit.get(x.criterion), v = p.p.values[x.criterion]; return (
          <li class="text-sm"><div class="flex items-baseline justify-between gap-2"><span class="truncate">{c?.label ?? x.criterion}</span>
            <span class="shrink-0 text-xs tabular-nums">{fmt(v?.value, c?.unit)}</span></div>
            <Bar value={x.normalised} tone={x.normalised == null ? "muted" : "primary"} label={`${c?.label}: ${x.normalised == null ? "no data" : Math.round(x.normalised * 100)}`} />
            <div class="text-[11px] text-muted-foreground">{p.groupLabel.get(c?.group) ?? c?.group}{v?.as_of ? ` · ${v.as_of}` : ""}{v?.inherited ? " · the country's value" : ""}
              {v ? <> · {v.url ? <a href={v.url} target="_blank" rel="noopener" class="text-primary hover:underline">{v.source === "research" ? (v.status === "read" ? "source (read)" : "source (found)") : v.source}</a> : v.source}</> : " · no data"}</div></li>); }}</For>
      </ul>
    </div>
  );
}

/** Two or three places side by side on the criteria that count. */
function Comparison(p: { ids: string[]; places: any[]; crit: Map<string, any>; used: any[]; onClose: () => void }) {
  const ps = () => p.ids.map((id) => p.places.find((x) => x.id === id)).filter(Boolean);
  return (
    <section class="rounded-3xl border bg-card p-4" data-testid="comparison">
      <div class="mb-3 flex items-center justify-between"><h2 class="font-semibold"><Compass class="mr-1 inline h-4 w-4 text-primary" />Side by side</h2>
        <button type="button" aria-label="Close the comparison" onClick={p.onClose}><X class="h-4 w-4" /></button></div>
      <div class="overflow-x-auto"><table class="w-full text-sm">
        <thead><tr><th class="py-1 text-left font-medium text-muted-foreground">Criterion</th><For each={ps()}>{(x: any) => <th class="py-1 text-right font-semibold"><Flag cc={x.cc} /> {x.name}</th>}</For></tr></thead>
        <tbody class="divide-y">
          <tr><td class="py-1.5">Score</td><For each={ps()}>{(x: any) => <td class="py-1.5 text-right font-semibold tabular-nums">{x.score ?? "—"}</td>}</For></tr>
          <For each={p.used}>{(c: any) => <tr><td class="py-1.5 text-muted-foreground">{c.label}</td><For each={ps()}>{(x: any) => <td class="py-1.5 text-right tabular-nums">{fmt(x.values[c.id]?.value, c.unit)}</td>}</For></tr>}</For>
        </tbody></table></div>
    </section>
  );
}
