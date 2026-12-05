/**
 * /haunts: your most common places and your patterns: where you return, when you usually go, your favourite kinds of
 * place, your regular cities, and your week hour by hour. Shown through the privacy view apps get (home left out) or,
 * your choice, everything.
 */
import { useQuery } from "@tanstack/solid-query";
import { createSignal, For, Show } from "solid-js";
import { Link } from "@tanstack/solid-router";
import { get } from "~/lib/api";
import { date, n } from "~/lib/utils";
import { PageHeader } from "~/components/Stat";
import { Card, CardContent, CardHeader } from "~/components/ui/card";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SPANS: [number | undefined, string][] = [[undefined, "All time"], [365, "This year"], [90, "Last 90 days"]];

export default function Haunts() {
  const [raw, setRaw] = createSignal(false), [days, setDays] = createSignal<number | undefined>(undefined);
  const q = useQuery(() => ({ queryKey: ["haunts", raw(), days()], queryFn: () => get("/api/v1/haunts", { privacy: raw() ? "raw" : "filtered", days: days(), limit: 20 }) }));
  const max = () => Math.max(1, ...((q.data?.week ?? []) as number[][]).flat());
  const tab = (on: boolean) => `rounded-full px-3.5 py-1.5 text-sm ${on ? "bg-action text-on-action" : "bg-surface text-muted hover:text-ink"}`;
  return (
    <div class="space-y-6" data-testid="haunts">
      <PageHeader eyebrow="Story & stats" title="Your haunts" subtitle="The places you keep coming back to, and when." />
      <div class="flex flex-wrap items-center gap-2">
        <For each={SPANS}>{([d, label]) => <button type="button" class={tab(days() === d)} aria-pressed={String(days() === d) as "true" | "false"} onClick={() => setDays(d)}>{label}</button>}</For>
        <span class="mx-2 border-l" />
        <button type="button" class={tab(!raw())} aria-pressed={String(!raw()) as "true" | "false"} onClick={() => setRaw(false)}>Home left out</button>
        <button type="button" class={tab(raw())} aria-pressed={String(raw()) as "true" | "false"} onClick={() => setRaw(true)}>Everything</button>
      </div>
      <Show when={q.data}>{(d) => (
        <>
          <p class="text-sm text-muted">{n(d().checkins)} check-ins at {n(d().total_places)} places
            {d().privacy === "filtered" ? (d().zones ? `, leaving out ${d().filter === "area" ? `the area within ${d().area_km} km of` : ""} your ${n(d().zones)} privacy zone${d().zones > 1 ? "s" : ""}` : ", with no privacy zones set") : ""}.
            {" "}<Link to="/privacy-center" class="text-sky-ink hover:underline">Change what's left out</Link></p>
          <div class="grid gap-4 lg:grid-cols-3">
            <Card class="lg:col-span-2"><CardHeader title="Where you return" subtitle="Your most visited places, with when you usually go" />
              <CardContent><Show when={d().places.length} fallback={<p class="text-sm text-muted">No check-ins here yet.</p>}>
                <ol class="divide-y text-sm"><For each={d().places}>{(p: any, i) => (
                  <li class="flex items-baseline gap-3 py-2"><span class="w-6 text-right tabular-nums text-muted">{i() + 1}.</span>
                    <span class="min-w-0 flex-1"><span class="font-medium">{p.name}</span>
                      <span class="block text-xs text-muted">{[p.category, p.city, p.pattern, `since ${date(p.first)}`].filter(Boolean).join(" · ")}</span></span>
                    <span class="text-right tabular-nums"><b>{n(p.visits)}</b><span class="block text-xs text-muted">{p.share}%</span></span></li>)}</For></ol>
              </Show></CardContent></Card>
            <div class="space-y-4">
              <Card><CardHeader title="Your kinds of place" /><CardContent>
                <ol class="space-y-1 text-sm"><For each={d().kinds}>{(k: any) => <li class="flex justify-between gap-2"><span>{k.category}</span><span class="tabular-nums text-muted">{n(k.n)}</span></li>}</For></ol></CardContent></Card>
              <Card><CardHeader title="Your regular cities" /><CardContent>
                <ol class="space-y-1 text-sm"><For each={d().cities}>{(c: any) => <li class="flex justify-between gap-2"><span>{c.city}</span><span class="tabular-nums text-muted">{n(c.months)} months</span></li>}</For></ol></CardContent></Card>
            </div>
          </div>
          <Card><CardHeader title="Your week" subtitle="Check-ins by day and hour, in local time" />
            <CardContent>
              <div class="overflow-x-auto"><table class="text-[10px]" aria-label="Check-ins by day and hour">
                <thead><tr><th class="sr-only">Day</th><For each={Array.from({ length: 24 }, (_, h) => h)}>{(h) => <th class="w-5 font-normal text-muted">{h % 6 === 0 ? h : ""}</th>}</For></tr></thead>
                <tbody><For each={d().week as number[][]}>{(row, di) => (
                  <tr><th class="pr-2 text-right font-normal text-muted">{DAYS[di()]}</th>
                    <For each={row}>{(v, h) => <td title={`${DAYS[di()]} ${h()}:00, ${v} check-ins`} class="h-4 w-5 rounded-sm" style={{ background: v ? `color-mix(in oklab, var(--sky-ink) ${Math.round(15 + 85 * (v / max()))}%, transparent)` : "var(--surface)" }}><span class="sr-only">{v}</span></td>}</For></tr>)}</For></tbody>
              </table></div>
            </CardContent></Card>
        </>)}
      </Show>
      <p class="text-xs text-muted">From your own check-ins. "Home left out" is the same view apps get through the API; only you see this page.</p>
    </div>
  );
}
