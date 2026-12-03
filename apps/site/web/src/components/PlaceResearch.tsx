/**
 * The open data on a place page, every item annotated with where it came from:
 *   ResearchFacts  the researched criteria for this level (tax, cost, health, hazards, life on the road, company rules…),
 *                  each with its source, read or found, the date it describes and when it's next due; gaps say so
 *   PlaceRanks     where this place ranks under each profile, with what lifts and holds it back
 *   WhoDoesWhat    who handles each thing here (licences first), from the authorities archive
 *   HowItWorks     how the country (or region) is divided and the laws that set it up
 *   DeepDiscover   for editors: research this place now; findings wait for review
 */
import { Link } from "@tanstack/solid-router";
import { createSignal, For, Show } from "solid-js";
import { AlertTriangle, ArrowUpRight, BadgeCheck, Building2, CheckCircle2, Clock, Landmark, Search, Trophy } from "@lucide/solid";
import { cn, n } from "~/lib/utils";
import { fmt } from "~/routes/BestPlaces";

const Box = (p: { title: string; note?: string; id?: string; children: any; testid?: string }) => (
  <section id={p.id} class="space-y-3" data-testid={p.testid}>
    <div class="flex flex-wrap items-baseline gap-x-2"><h2 class="text-lg font-semibold tracking-tight">{p.title}</h2><Show when={p.note}><span class="text-xs text-muted-foreground">{p.note}</span></Show></div>
    {p.children}
  </section>
);
const show = (v: any, unit: string) => (Array.isArray(v) ? (v.length ? v.join(", ") : "None") : typeof v === "string" ? v : fmt(v, unit));

export function ResearchFacts(p: { r: any }) {
  const [gaps, setGaps] = createSignal(false);
  return (
    <Show when={p.r && p.r.total}>
      <Box title="Researched facts" id="research" testid="research-facts"
        note={`${p.r.filled} of ${p.r.total} researched · ${p.r.read} read on the source, ${p.r.found} found elsewhere · open data release ${p.r.release}`}>
        <div class="space-y-5">
          <For each={p.r.groups}>{(g: any) => (
            <Show when={gaps() || g.items.some((i: any) => i.value != null)}>
              <div class="space-y-2"><h3 class="text-sm font-semibold text-muted-foreground" title={g.description}>{g.label}</h3>
                <ul class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><For each={g.items.filter((i: any) => gaps() || i.value != null)}>{(i: any) => (
                  <li class={cn("rounded-3xl border bg-card p-4", i.value == null && "border-dashed")} data-testid="research-fact">
                    <div class="text-xs text-muted-foreground" title={i.description}>{i.label}</div>
                    <div class="mt-0.5 font-semibold">{i.value == null ? <span class="font-normal text-muted-foreground">Not researched yet</span> : show(i.value, i.unit)}</div>
                    <Show when={i.note}><p class="mt-1 text-xs text-muted-foreground">{i.note}</p></Show>
                    <div class="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                      <Show when={i.status}><span class={cn("inline-flex items-center gap-0.5 rounded-full px-1.5", i.status === "read" ? "bg-ok/15 text-foreground" : "bg-warn/15 text-foreground")}>
                        {i.status === "read" ? <CheckCircle2 class="h-3 w-3" /> : <Search class="h-3 w-3" />}{i.status === "read" ? "read on the source" : "found, to be checked"}</span></Show>
                      <Show when={i.source_url}><a href={i.source_url} target="_blank" rel="noopener" class="text-primary hover:underline">{i.publisher ?? "source"} <ArrowUpRight class="inline h-3 w-3" /></a></Show>
                      <Show when={i.as_of}><span>for {i.as_of}</span></Show>
                      <Show when={i.checked}><span>checked {i.checked}</span></Show>
                      <Show when={i.overdue}><span class="inline-flex items-center gap-0.5 text-warn"><Clock class="h-3 w-3" />due for a check</span></Show>
                      <Show when={i.set_by}><span>set by the {i.set_by}</span></Show>
                    </div>
                  </li>)}</For></ul></div>
            </Show>)}</For>
        </div>
        <div class="flex flex-wrap items-center gap-3 text-xs">
          <button type="button" class="text-primary hover:underline" onClick={() => setGaps(!gaps())} data-testid="research-gaps">{gaps() ? "Hide the gaps" : `Show what's still missing (${p.r.total - p.r.filled})`}</button>
          <Link to="/open/data/places" class="text-muted-foreground hover:text-primary">Every value comes from our open place research (CC0): its coverage and how to fill a gap</Link>
        </div>
      </Box>
    </Show>
  );
}

export function PlaceRanks(p: { ranks: any[]; kind: string; labels: Record<string, string> }) {
  const level = () => ({ country: "country", region: "region", metro: "metro", city: "city" } as Record<string, string>)[p.kind];
  return (
    <Show when={p.ranks?.length}>
      <Box title="Where it ranks" testid="place-ranks" note="Computed from the open data under each profile's weights; change them in the explorer">
        <ul class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <For each={p.ranks}>{(r: any) => (
            <li class="rounded-3xl border bg-card p-4"><div class="flex items-baseline justify-between gap-2"><span class="text-sm font-medium"><Trophy class="mr-1 inline h-3.5 w-3.5 text-warn" />{r.label}</span>
              <span class="font-display text-xl font-semibold tabular-nums">{r.rank ? `#${r.rank}` : "—"}<span class="text-xs font-normal text-muted-foreground">{r.rank ? ` of ${r.of}` : ""}</span></span></div>
              <div class="mt-1 text-[11px] text-muted-foreground">{r.rank ? `Score ${r.score}` : "Not enough data to rank"} · {Math.round(r.coverage * 100)}% of the weight has data</div>
              <Show when={r.strongest.length}><div class="mt-1 text-xs"><span class="text-ok">Lifted by</span> {r.strongest.slice(0, 2).map((c: string) => p.labels[c] ?? c).join(", ")}</div></Show>
              <Show when={r.weakest.length}><div class="text-xs"><span class="text-muted-foreground">Held back by</span> {r.weakest.slice(0, 2).map((c: string) => p.labels[c] ?? c).join(", ")}</div></Show>
              <Link to="/places/best" search={{ level: level(), profile: r.profile } as any} class="mt-2 inline-block text-xs text-primary hover:underline">See the ranking →</Link></li>)}</For>
        </ul>
      </Box>
    </Show>
  );
}

export function WhoDoesWhat(p: { a: any; name: string; slug?: string }) {
  return (
    <Show when={p.a && (p.a.groups.length || p.a.licences.length)}>
      <Box title={`Who does what in ${p.name}`} id="who-does-what" testid="who-does-what" note="From official sources, each dated; federations are marked where no government licence applies">
        <Show when={p.slug}>
          <Link to="/place/$slug/guide" params={{ slug: p.slug! }} class="mb-3 inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm font-medium hover:border-primary/40" data-testid="guide-link">
            Working with {p.name}: the full guide, with contacts →</Link>
        </Show>
        <Show when={p.a.licences.length}>
          <div class="space-y-2"><h3 class="text-sm font-semibold text-muted-foreground">Licences and permits</h3>
            <ul class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><For each={p.a.licences}>{(l: any) => (
              <li class="rounded-3xl border bg-card p-4"><Link to="/places/licences/$topic" params={{ topic: l.topic }} class="font-semibold hover:text-primary">{l.label}</Link>
                <ul class="mt-1 space-y-1.5"><For each={l.items}>{(r: any) => (
                  <li class="text-sm"><BadgeCheck class="mr-1 inline h-3.5 w-3.5 text-primary" /><span class="font-medium">{r.authority_name}</span>{r.authority_kind === "association" ? <span class="text-xs text-muted-foreground"> (federation)</span> : null}
                    <p class="text-xs text-muted-foreground">{r.what}</p>
                    <div class="text-[11px] text-muted-foreground">checked {r.checked} · <For each={r.sources.slice(0, 2)}>{(s: any, i) => <>{i() ? " · " : ""}<a href={s.url} target="_blank" rel="noopener" class="text-primary hover:underline">{s.title ?? "source"}</a></>}</For></div></li>)}</For></ul></li>)}</For></ul></div>
        </Show>
        <For each={p.a.groups.filter((g: any) => g.items.some((r: any) => !p.a.licences.some((l: any) => l.topic === r.topic)))}>{(g: any) => (
          <div class="space-y-2"><h3 class="text-sm font-semibold text-muted-foreground">{g.group}</h3>
            <ul class="grid gap-2 sm:grid-cols-2"><For each={g.items.filter((r: any) => !p.a.licences.some((l: any) => l.topic === r.topic))}>{(r: any) => (
              <li class="rounded-2xl border bg-card p-3 text-sm"><span class="font-medium">{r.label}</span>: {r.authority_name}<p class="text-xs text-muted-foreground">{r.what}</p>
                <Show when={r.url}><a href={r.url} target="_blank" rel="noopener" class="text-[11px] text-primary hover:underline">Official page ↗</a></Show></li>)}</For></ul></div>)}</For>
        <Show when={p.a.rates.length}>
          <div class="space-y-2"><h3 class="text-sm font-semibold text-muted-foreground">Rates</h3>
            <ul class="grid gap-2 sm:grid-cols-2"><For each={p.a.rates}>{(r: any) => <li class="rounded-2xl border bg-card p-3 text-sm"><span class="font-medium">{r.name}</span>: {r.value ?? "—"} {r.unit} <span class="text-xs text-muted-foreground">· {r.authority_name}{r.period ? ` · ${r.period}` : ""}</span> <a href={r.url} target="_blank" rel="noopener" class="text-[11px] text-primary hover:underline">source</a></li>}</For></ul></div>
        </Show>
      </Box>
    </Show>
  );
}

export function HowItWorks(p: { a: any }) {
  return (
    <Show when={p.a?.structure?.length}>
      <Box title="How it works" id="how-it-works" testid="how-it-works" note="How it's governed and divided, top down, with the laws that set it up">
        <ol class="space-y-3"><For each={p.a.structure}>{(j: any) => (
          <li class="rounded-3xl border bg-card p-4"><div class="flex items-baseline gap-2"><Landmark class="h-4 w-4 text-primary" /><span class="font-semibold">{j.name}</span><span class="text-xs capitalize text-muted-foreground">{j.level}</span></div>
            <Show when={j.summary}><p class="mt-1 text-sm text-muted-foreground">{j.summary}</p></Show>
            <Show when={j.tiers.length}><ul class="mt-2 grid gap-2 sm:grid-cols-3"><For each={j.tiers}>{(t: any) => (
              <li class="rounded-2xl bg-muted/50 p-3"><div class="font-display text-2xl font-semibold tabular-nums">{t.count != null ? n(t.count) : "—"}</div><div class="text-xs">{t.name}</div>
                <Show when={t.notes}><div class="mt-0.5 text-[11px] text-muted-foreground">{t.notes}</div></Show></li>)}</For></ul></Show>
            <Show when={j.laws.length}><ul class="mt-2 space-y-1 text-sm"><For each={j.laws}>{(l: any) => <li><a href={l.url} target="_blank" rel="noopener" class="hover:text-primary">{l.title}</a><Show when={l.summary}><span class="text-xs text-muted-foreground"> · {l.summary}</span></Show></li>}</For></ul></Show>
          </li>)}</For></ol>
      </Box>
    </Show>
  );
}

/** Editors only: research this place now (AI with web search). Every finding is a pending claim to review. */
export function DeepDiscover(p: { placeId: string }) {
  const [busy, setBusy] = createSignal(false), [msg, setMsg] = createSignal(""), [err, setErr] = createSignal("");
  const go = async () => {
    setBusy(true); setErr(""); setMsg("");
    const r = await fetch(`/api/v1/admin/opendata/discover/${encodeURIComponent(p.placeId)}`, { method: "POST", credentials: "same-origin" });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok) setMsg(`${j.found} finding${j.found === 1 ? "" : "s"} waiting for review in Admin${j.dropped?.length ? `; ${j.dropped.length} dropped (${j.dropped.slice(0, 3).join("; ")})` : ""}.`);
    else setErr(j.detail ?? j.message ?? "Discover couldn't run.");
  };
  return (
    <div class="rounded-3xl border border-dashed bg-card p-4 text-sm" data-testid="deep-discover">
      <div class="flex flex-wrap items-center justify-between gap-2"><span><Building2 class="mr-1 inline h-4 w-4 text-primary" /><b>Discover</b>: research this place's missing facts and who handles its licences, now. Findings wait for your review.</span>
        <button type="button" disabled={busy()} onClick={go} class="rounded-xl bg-primary px-3 py-1.5 font-semibold text-primary-foreground disabled:opacity-50">{busy() ? "Researching…" : "Discover"}</button></div>
      <Show when={msg()}><p role="status" class="mt-2 text-ok-fg">{msg()}</p></Show>
      <Show when={err()}><p role="alert" class="mt-2 text-bad"><AlertTriangle class="mr-1 inline h-4 w-4" />{err()}</p></Show>
    </div>
  );
}

/**
 * The atlas: the canonical record, theme by theme. Every fact we hold, with its source and licence, and where it stands
 * among peers (rank, the share it's above, the median) and beside the place above it.
 */
export function PlaceAtlas(p: { c: any; slug: string }) {
  const [theme, setTheme] = createSignal<string | null>(null);
  const cur = () => p.c.themes.find((t: any) => t.id === (theme() ?? p.c.themes[0]?.id));
  const val = (x: any) => (x.value == null ? "—" : typeof x.value === "object" && !Array.isArray(x.value) ? (x.value.rank ? `#${x.value.rank}` : JSON.stringify(x.value)) : show(x.value, x.unit ?? ""));
  return (
    <Show when={p.c?.themes?.length}>
      <Box title="The atlas" id="atlas" testid="atlas"
        note={`${p.c.totals.facts} facts in ${p.c.totals.themes} themes from ${p.c.totals.sources} sources; ${p.c.totals.in_context} compared with peers`}>
        <div class="flex flex-wrap gap-1.5" role="tablist" aria-label="Themes">
          <For each={p.c.themes}>{(t: any) => (
            <button type="button" role="tab" aria-selected={cur()?.id === t.id ? "true" : "false"} onClick={() => setTheme(t.id)}
              class={cn("rounded-full border px-3 py-1 text-xs", cur()?.id === t.id ? "border-primary bg-primary text-primary-foreground" : "hover:border-primary/40")}>{t.label} <span class="opacity-70">{t.items.length}</span></button>)}</For>
        </div>
        <Show when={cur()}>{(t) => (
          <div class="space-y-2" role="tabpanel">
            <p class="text-sm text-muted-foreground">{t().blurb}</p>
            <ul class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="atlas-facts">
              <For each={t().items}>{(x: any) => (
                <li class="rounded-3xl border bg-card p-4">
                  <div class="text-xs text-muted-foreground">{x.label}</div>
                  <div class="mt-0.5 font-semibold">{val(x)}</div>
                  <Show when={x.context?.rank}>
                    <div class="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={`Above ${x.context.above_pct}% of ${x.context.scope}`}>
                      <div class="h-full rounded-full bg-primary" style={{ width: `${Math.max(2, x.context.above_pct)}%` }} /></div>
                    <div class="mt-1 text-[11px] text-muted-foreground">#{x.context.rank} of {x.context.of} {x.context.scope} · higher than {x.context.above_pct}% · median {fmt(x.context.median, x.unit)}</div>
                  </Show>
                  <Show when={x.context?.parent}><div class="text-[11px] text-muted-foreground">{x.context.parent.name}: {typeof x.context.parent.value === "object" ? "—" : fmt(x.context.parent.value, x.unit)}</div></Show>
                  <Show when={x.note}><p class="mt-1 text-[11px] text-muted-foreground">{x.note}</p></Show>
                  <div class="mt-1.5 flex flex-wrap gap-x-2 text-[11px] text-muted-foreground">
                    <Show when={x.source}><span class="rounded-full bg-provenance-soft px-1.5 font-semibold text-provenance">{x.url ? <a href={x.url} target="_blank" rel="noopener" class="hover:underline">{x.source}</a> : x.source}</span></Show>
                    <Show when={x.status}><span>{x.status === "read" ? "read on the source" : "found, to be checked"}</span></Show>
                    <Show when={x.as_of}><span>for {x.as_of}</span></Show>
                    <Show when={x.others}><span>+{x.others} other source{x.others > 1 ? "s" : ""}</span></Show>
                  </div>
                </li>)}</For>
            </ul>
          </div>)}</Show>
        <p class="text-xs text-muted-foreground">The whole record, every fact with its source and context: <a href={`/api/v1/public/place/${encodeURIComponent(p.slug)}/canonical`} class="text-primary hover:underline">download it as JSON</a>. Every country at once: <a href="/api/v1/public/canonical/countries" class="text-primary hover:underline">the atlas of countries</a>.</p>
      </Box>
    </Show>
  );
}
