/**
 * @purpose /worlds-best: the discovery dashboard. The world's best places across every open collection, ranked, with each
 *   collection's top 10; signed in, it also ticks what you've seen and counts how far through the top 100 and 2,000 you are.
 * @why The place explorer's starting point, light enough for a first visit: one public, CDN-cached request, then the
 *   member's ticks. How the list is ranked is shown on the page and in docs/open-data.md. Data: GET /api/v1/public/worlds-best.
 */
import { useQuery } from "@tanstack/solid-query";
import { Link } from "@tanstack/solid-router";
import { createMemo, createSignal, For, Show } from "solid-js";
import { Check } from "@lucide/solid";
import { errText, get } from "~/lib/api";
import { n } from "~/lib/utils";
import { SIGNUP, useSession } from "~/lib/session";
import { PageHeader } from "~/components/Stat";
import { Flag } from "~/components/Flag";
import { Button } from "~/components/ui/button";
import { NearView } from "~/components/NearView";

const MAX = 2000;

export default function WorldsBest() {
  const ses = useSession();
  const member = () => Boolean(ses.data?.user && ses.data.user.status === "approved");
  const q = useQuery(() => ({ queryKey: ["worlds-best"], queryFn: () => get("/api/v1/public/worlds-best"), staleTime: 600_000 }));
  const seenQ = useQuery(() => ({ queryKey: ["worlds-best-seen"], queryFn: () => get("/api/v1/worlds-best/seen"), enabled: member(), staleTime: 300_000 }));
  const seen = createMemo(() => new Set<string>(seenQ.data?.seen ?? []));
  const [extra, setExtra] = createSignal<any[]>([]);
  const [shown, setShown] = createSignal(10);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const rows = () => [...(q.data?.rows ?? []), ...extra()];
  const more = async () => {
    if (rows().length > shown()) { setShown(Math.min(MAX, shown() < 100 ? 100 : shown() + 100)); return; }
    setBusy(true); setError("");
    try {
      const r = await get("/api/v1/public/worlds-best", { offset: rows().length, limit: 100 });
      setExtra([...extra(), ...r.rows]); setShown(Math.min(MAX, shown() + 100));
    } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };
  const hasMore = () => shown() < Math.min(MAX, q.data?.totals.places ?? 0);
  const ticked = (r: any) => seen().has(`${r.collection}:${r.id}`);
  const seenIn = (top: number) => rows().slice(0, top).filter(ticked).length;

  return (
    <div class="flex flex-col gap-8" data-testid="worlds-best">
      <PageHeader eyebrow="Discover" title={<>The world's <span class="text-beacon-ink">best</span></>}
        subtitle="Wonders, World Heritage, national parks, gardens, museums and landmarks, ranked into one list from open, sourced collections."
        actions={<Show when={!ses.data?.user}><a href={SIGNUP} class="inline-flex h-11 items-center rounded-full bg-action px-6 t-label text-on-action shadow-lift-hover">Tick off where you've been</a></Show>} />

      <Show when={q.data} fallback={<div class="h-40 animate-pulse rounded-[var(--radius-xl)] bg-surface" />}>{(d) => (
        <dl class="grid grid-cols-2 gap-4 lg:grid-cols-4" data-testid="worlds-best-stats">
          <div class="rounded-[var(--radius-xl)] bg-surface p-5"><dt class="t-label text-muted">Places ranked</dt><dd class="t-figure mt-2">{n(d().totals.places)}</dd></div>
          <div class="rounded-[var(--radius-xl)] bg-surface p-5"><dt class="t-label text-muted">Collections</dt><dd class="t-figure mt-2">{n(d().totals.collections)}</dd></div>
          <div class="rounded-[var(--radius-xl)] bg-surface p-5"><dt class="t-label text-muted">Countries</dt><dd class="t-figure mt-2">{n(d().totals.countries)}</dd></div>
          <Show when={member()} fallback={
            <div class="rounded-[var(--radius-xl)] bg-beacon-soft p-5"><dt class="t-label text-beacon-ink">Yours</dt><dd class="mt-2 t-body">Sign in to see how many you've seen.</dd></div>}>
            <div class="rounded-[var(--radius-xl)] bg-beacon-soft p-5" data-testid="worlds-best-mine"><dt class="t-label text-beacon-ink">You've seen</dt>
              <dd class="t-figure mt-2">{seenIn(Math.min(shown(), rows().length))}<span class="t-small"> of the top {n(Math.min(shown(), rows().length))}</span></dd></div>
          </Show>
        </dl>)}
      </Show>

      <section aria-labelledby="global-title">
        <h2 id="global-title" class="t-heading">The world's top {shown() <= 10 ? 10 : n(Math.min(shown(), rows().length))}</h2>
        <p class="t-small mt-2 max-w-3xl">{q.data?.method}</p>
        <ol class="mt-5 divide-y divide-line rounded-[var(--radius-xl)] border" data-testid="worlds-best-list">
          <For each={rows().slice(0, shown())}>{(r: any) => (
            <li class="flex flex-wrap items-center gap-3 px-5 py-3">
              <span class="w-10 shrink-0 text-right t-label tabular-nums text-muted">{r.rank}</span>
              <Show when={r.cc}><Flag cc={r.cc} /></Show>
              <span class="min-w-0 flex-1"><span class="t-label">{r.name}</span>
                <span class="t-small block">{[r.state, r.country].filter(Boolean).join(", ")}</span></span>
              <span class="rounded-full bg-sky-soft px-3 py-1 text-sm text-sky-ink">{r.list}</span>
              <Show when={member() && ticked(r)}><span class="inline-flex items-center gap-1 rounded-full bg-sea-soft px-3 py-1 text-sm font-bold text-sea-ink"><Check class="h-4 w-4" />Seen</span></Show>
            </li>)}</For>
        </ol>
        <div class="mt-3 flex flex-wrap items-center gap-3 text-sm">
          <Show when={hasMore()}>
            <Button variant="outline" size="sm" disabled={busy()} onClick={more}>{busy() ? "Loading…" : shown() < 100 ? "Show the top 100" : `Show the next 100 (to ${n(Math.min(MAX, shown() + 100))})`}</Button></Show>
          <span class="text-muted">Showing {n(Math.min(shown(), rows().length))}{shown() >= MAX ? ", the most we show; every list is open data" : ""}.</span>
          <Show when={error()}><span role="alert" class="text-danger">{error()}</span></Show>
        </div>
      </section>

      <NearView minHeight={600}>
        <section aria-labelledby="lists-title">
          <h2 id="lists-title" class="t-heading">Each list's top 10</h2>
          <div class="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <For each={q.data?.collections ?? []}>{(c: any) => (
              <article class="rounded-[var(--radius-xl)] border p-5 shadow-lift-hover" data-testid={`list-${c.key}`}>
                <h3 class="t-subheading">{c.title}</h3>
                <p class="t-small mt-1">{n(c.total)} places · {c.source}</p>
                <ol class="mt-3 space-y-1.5">
                  <For each={c.top}>{(s: any, i) => (
                    <li class="flex items-center gap-2 text-[0.9375rem]"><span class="w-6 text-right tabular-nums text-muted">{i() + 1}</span>
                      <Show when={s.cc}><Flag cc={s.cc} /></Show><span class="min-w-0 flex-1 truncate">{s.name}</span>
                      <Show when={member() && seen().has(`${c.key}:${s.id}`)}><Check class="h-4 w-4 text-sea-ink" aria-label="Seen" /></Show></li>)}</For>
                </ol>
                <Link to={member() ? "/wonders" : "/places/heritage"} class="mt-3 inline-block text-sm text-sky-ink underline">See all {n(c.total)}</Link>
              </article>)}</For>
          </div>
        </section>
      </NearView>

      <p class="t-small">Where this comes from: UNESCO's World Heritage List and Wikidata (both open), the National Park Service, OpenStreetMap,
        and lists curated here from public sources, each named on its card. <Link to="/open" class="text-sky-ink underline">How we research and rank</Link></p>
    </div>
  );
}
