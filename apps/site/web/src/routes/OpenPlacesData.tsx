/**
 * /open/data/places: our open place research, in the open. What the release holds, how much of it is read on the
 * source, found elsewhere or still missing (criterion by criterion), every research run, the publishers we cite and
 * what their licences let us do, and how anyone can add to it. The whole release downloads as one CC0 file.
 */
import { Link } from "@tanstack/solid-router";
import { useQuery } from "@tanstack/solid-query";
import { createMemo, createSignal, For, Show } from "solid-js";
import { Download, GitPullRequest, Search } from "@lucide/solid";
import { get } from "~/lib/api";
import { cn, n } from "~/lib/utils";
import { PageHeader } from "~/components/Stat";
import { Skeleton } from "~/components/ui/skeleton";
import { LEVEL_LABEL } from "./BestPlaces";

export default function OpenPlacesData() {
  const q = useQuery(() => ({ queryKey: ["opendata"], queryFn: () => get("/api/v1/public/opendata") }));
  const [filter, setFilter] = createSignal("");
  const crit = createMemo(() => new Map<string, any>((q.data?.criteria ?? []).map((c: any) => [c.id, c])));
  const rows = createMemo(() => (q.data?.coverage ?? []).filter((r: any) => { const c: any = crit().get(r.criterion); return !filter() || `${c?.label} ${r.criterion}`.toLowerCase().includes(filter().toLowerCase()); }));
  const fromApp = createMemo(() => (q.data?.criteria ?? []).filter((c: any) => c.from));
  return (
    <div class="space-y-8" data-testid="open-places-data">
      <PageHeader eyebrow="Open data" title="Our place research"
        subtitle="The facts behind the place pages, the rankings and who does what: each value with its source, read on the page or found elsewhere, and when it's next checked. CC0, kept in an open data repository that opens with the first public release."
        actions={<a href="/api/v1/public/opendata/download" class="rounded-full bg-white/15 px-4 py-2 text-sm font-semibold text-white hover:bg-white/25"><Download class="mr-1 inline h-4 w-4" />Download the release</a>} />
      <Show when={q.data} fallback={<Skeleton class="h-96" />}>
        <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-5" data-testid="opendata-totals">
          <For each={[["Values", q.data.totals.values], ["Read on the source", q.data.totals.read], ["Found, not yet checked", q.data.totals.found], ["Missing", q.data.totals.missing], ["Authorities", q.data.totals.authorities]] as [string, number][]}>{([l, v]) => (
            <div class="rounded-3xl border bg-card p-4"><div class="text-xs text-muted-foreground">{l}</div><div class="font-display text-3xl font-semibold tabular-nums">{n(v ?? 0)}</div></div>)}</For>
        </div>
        <p class="text-sm text-muted-foreground">Release <code>{q.data.version}</code> · {n(q.data.totals.places)} places · {n(q.data.totals.criteria)} criteria · {n(q.data.totals.runs)} research runs · {n(q.data.totals.jurisdictions)} jurisdictions. Licence: {q.data.licence}, each value citing its own source.</p>

        <section class="space-y-3" data-testid="coverage">
          <div class="flex flex-wrap items-center justify-between gap-2"><h2 class="text-lg font-semibold">Coverage, criterion by criterion</h2>
            <label class="relative"><Search class="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><input aria-label="Find a criterion" placeholder="Find a criterion" class="rounded-xl border bg-background py-2 pl-8 pr-3 text-sm" value={filter()} onInput={(e) => setFilter(e.currentTarget.value)} /></label></div>
          <p class="text-xs text-muted-foreground">Read: the research opened the page and it shows the value. Found: weaker evidence, to be checked. Missing: unknown or not researched yet; never scored, never guessed.</p>
          <div class="overflow-x-auto rounded-3xl border bg-card"><table class="w-full text-sm">
            <thead class="text-left text-xs text-muted-foreground"><tr><th class="px-4 py-2">Criterion</th><th class="px-2 py-2">Level</th><th class="px-2 py-2">Coverage</th><th class="px-2 py-2 text-right">Read</th><th class="px-2 py-2 text-right">Found</th><th class="px-4 py-2 text-right">Missing</th></tr></thead>
            <tbody class="divide-y"><For each={rows()}>{(r: any) => { const c: any = crit().get(r.criterion); return (
              <tr><td class="px-4 py-2"><span class="font-medium">{c?.label ?? r.criterion}</span><span class="block text-[11px] text-muted-foreground">{c?.description}</span></td>
                <td class="px-2 py-2 text-xs">{LEVEL_LABEL[r.level] ?? r.level}</td>
                <td class="w-40 px-2 py-2"><div class="flex h-1.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${r.read} read, ${r.found} found, ${r.missing} missing`}>
                  <div class="bg-ok" style={{ width: `${(r.read / r.places) * 100}%` }} /><div class="bg-warn" style={{ width: `${(r.found / r.places) * 100}%` }} /></div></td>
                <td class="px-2 py-2 text-right tabular-nums">{r.read}</td><td class="px-2 py-2 text-right tabular-nums">{r.found}</td><td class={cn("px-4 py-2 text-right tabular-nums", r.missing && "text-muted-foreground")}>{r.missing}</td></tr>); }}</For></tbody>
          </table></div>
          <p class="text-xs text-muted-foreground">Also used in the rankings, from the sources the app gathers itself: {fromApp().map((c: any) => c.label).join(", ")}.</p>
        </section>

        <section class="grid gap-4 lg:grid-cols-2">
          <div class="space-y-2"><h2 class="text-lg font-semibold">Research runs</h2>
            <ul class="space-y-2" data-testid="runs"><For each={[...q.data.runs].reverse()}>{(r: any) => (
              <li class="rounded-2xl border bg-card p-3 text-sm"><div class="flex justify-between gap-2"><span class="font-medium">{r.title}</span><span class="text-xs tabular-nums text-muted-foreground">{r.date}</span></div>
                <div class="text-xs text-muted-foreground">{n(r.values)} values · by {r.by} · {r.method}{r.prompt ? ` · following ${r.prompt}` : ""} · <code class="text-[11px]">{r.file}</code></div></li>)}</For></ul></div>
          <div class="space-y-2"><h2 class="text-lg font-semibold">Who we cite, and what their terms allow</h2>
            <ul class="space-y-1 text-sm" data-testid="publishers"><For each={q.data.sources}>{(s: any) => (
              <li class="flex items-baseline justify-between gap-2 border-b py-1"><a href={s.url} target="_blank" rel="noopener" class="hover:text-primary">{s.name}</a>
                <span class={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px]", s.mode === "link" ? "bg-bad/10 text-bad" : s.mode === "aggregate" ? "bg-warn/15" : "bg-ok/15")}>{s.mode === "store" ? "values kept, cited" : s.mode === "aggregate" ? "rank and year only" : "link only"}</span></li>)}</For></ul>
            <Show when={q.data.visa}><p class="text-xs text-muted-foreground">Visas: <a href={q.data.visa.url} target="_blank" rel="noopener" class="text-primary hover:underline">{q.data.visa.publisher}</a> ({q.data.visa.licence}), as of {q.data.visa.as_of}.</p></Show></div>
        </section>

        <section class="rounded-3xl border bg-card p-5" data-testid="contribute">
          <h2 class="text-lg font-semibold"><GitPullRequest class="mr-1 inline h-5 w-5 text-primary" />Add to it</h2>
          <ul class="mt-2 grid gap-3 text-sm md:grid-cols-3">
            <li><b>Suggest a fact</b> on any place page, with the page that shows it. An editor checks it, then it joins the open data.</li>
            <li><b>Research a batch</b>: take a list of gaps, follow the research prompt (<code>research/PROMPT.md</code>) by hand or with an agent, and open a pull request.</li>
            <li><b>Add a criterion, a place or an authority</b>: the contributing guide (<code>CONTRIBUTING.md</code>) walks through each, and <code>uv run ia-data check</code> tells you what to fix.</li>
          </ul>
          <p class="mt-3 text-xs text-muted-foreground">The repository is private until the first public release; until then, suggest facts on place pages. <Link to="/open/source" class="text-primary hover:underline">How to contribute</Link>.</p>
          <p class="mt-1 text-xs text-muted-foreground">See it at work: <Link to="/places/best" class="text-primary hover:underline">best places to start fresh</Link> · <Link to="/places/move" class="text-primary hover:underline">where to move from here</Link> · <Link to="/places/licences" class="text-primary hover:underline">licences and who issues them</Link>.</p>
        </section>
      </Show>
    </div>
  );
}
