/**
 * /popular: the most popular places this week, month and year, with everyone (distinct explorers, at least 3 a place)
 * and, signed in, for you (your own check-ins). Ten first, then the top 100, then 100 more at a time.
 */
import { useQuery } from "@tanstack/solid-query";
import { createSignal, For, Show } from "solid-js";
import { get } from "~/lib/api";
import { approved, useSession } from "~/lib/session";
import { n } from "~/lib/utils";
import { PageHeader } from "~/components/Stat";
import { Card, CardContent, CardHeader } from "~/components/ui/card";

type Period = "week" | "month" | "year";
const PERIODS: [Period, string][] = [["week", "This week"], ["month", "This month"], ["year", "This year"]];

export default function Popular() {
  const ses = useSession();
  const [period, setPeriod] = createSignal<Period>("week"), [scope, setScope] = createSignal<"community" | "me">("community");
  const [extra, setExtra] = createSignal<any[]>([]);
  const q = useQuery(() => ({ queryKey: ["popular", period(), scope()], queryFn: () => { setExtra([]); return get("/api/v1/public/popular", { period: period(), scope: scope(), limit: 10 }); } }));
  const rows = () => [...(q.data?.places ?? []), ...extra()];
  const more = async () => { const r = await get("/api/v1/public/popular", { period: period(), scope: scope(), limit: 100, offset: rows().length }); setExtra([...extra(), ...r.places]); };
  const tab = (on: boolean) => `rounded-full px-3.5 py-1.5 text-sm ${on ? "bg-action text-on-action" : "bg-surface text-muted hover:text-ink"}`;
  return (
    <div class="space-y-6" data-testid="popular">
      <PageHeader eyebrow="Discover" title="What's popular" subtitle="The places people checked in at most, counted by different explorers so no one person tips the scales." />
      <div class="flex flex-wrap gap-2" role="group" aria-label="Period">
        <For each={PERIODS}>{([k, label]) => <button type="button" class={tab(period() === k)} aria-pressed={String(period() === k) as "true" | "false"} onClick={() => setPeriod(k)}>{label}</button>}</For>
        <Show when={approved(ses.data)}>
          <span class="mx-2 border-l" />
          <button type="button" class={tab(scope() === "community")} aria-pressed={String(scope() === "community") as "true" | "false"} onClick={() => setScope("community")}>Everyone</button>
          <button type="button" class={tab(scope() === "me")} aria-pressed={String(scope() === "me") as "true" | "false"} onClick={() => setScope("me")}>You</button>
        </Show>
      </div>
      <div class="grid gap-4 lg:grid-cols-3">
        <Card class="lg:col-span-2"><CardHeader title={scope() === "me" ? "Your most visited" : "Most popular places"} subtitle={scope() === "me" ? "By your check-ins" : "By different explorers, at least 3 a place"} />
          <CardContent>
            <Show when={rows().length} fallback={<p class="text-sm text-muted">{q.isLoading ? "Loading…" : scope() === "me" ? "No check-ins in this period." : "Not enough explorers have checked in yet in this period."}</p>}>
              <ol class="divide-y text-sm"><For each={rows()}>{(p: any, i) => (
                <li class="flex items-baseline gap-3 py-2"><span class="w-7 text-right tabular-nums text-muted">{i() + 1}.</span>
                  <span class="min-w-0 flex-1"><span class="font-medium">{p.name}</span><span class="block text-xs text-muted">{[p.category, p.city].filter(Boolean).join(" · ")}</span></span>
                  <span class="tabular-nums text-muted">{n(p.n)} {scope() === "me" ? "check-ins" : "explorers"}</span></li>)}</For></ol>
              <Show when={rows().length < Math.min(q.data?.total ?? 0, 2000)}>
                <button type="button" class="mt-3 text-sm font-medium text-sky-ink hover:underline" onClick={more}>{rows().length < 100 ? "Show the top 100" : "Show the next 100"}</button></Show>
            </Show>
          </CardContent></Card>
        <Show when={scope() === "community"}>
          <Card><CardHeader title="Busiest cities" subtitle="By different explorers" />
            <CardContent><Show when={q.data?.cities?.length} fallback={<p class="text-sm text-muted">Not enough yet.</p>}>
              <ol class="space-y-1 text-sm"><For each={q.data.cities}>{(c: any, i) => <li class="flex justify-between"><span>{i() + 1}. {c.city}</span><span class="tabular-nums text-muted">{n(c.n)}</span></li>}</For></ol>
            </Show></CardContent></Card>
        </Show>
      </div>
      <p class="text-xs text-muted">From check-ins by members who share their activity with the community (Privacy Center), never private places or homes; yours from your own history.</p>
    </div>
  );
}
