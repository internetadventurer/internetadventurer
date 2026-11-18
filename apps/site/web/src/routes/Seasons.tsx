/**
 * /seasons: where explorers from a region (or a country) go in a month, from the community's own trips. Aggregates only,
 * shown once at least three people from that region went somewhere; nobody's trips are ever listed.
 */
import { useQuery } from "@tanstack/solid-query";
import { Link, useNavigate, useSearch } from "@tanstack/solid-router";
import { For, Show } from "solid-js";
import { Sun } from "@lucide/solid";
import { get } from "~/lib/api";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Skeleton } from "~/components/ui/skeleton";
import { PageHeader } from "~/components/Stat";
import { Flag } from "~/components/Flag";

const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const REGIONS = ["Europe", "USA", "Americas (ex-USA)", "Asia", "Middle East & Africa", "Oceania"];
const PEOPLE: Record<string, string> = { Europe: "Europeans", USA: "Americans", "Americas (ex-USA)": "people from the rest of the Americas", Asia: "people from Asia",
  "Middle East & Africa": "people from the Middle East and Africa", Oceania: "people from Oceania" };

export default function Seasons() {
  const search = useSearch({ from: "/seasons" }) as () => { from?: string; month?: string };
  const navigate = useNavigate();
  const from = () => search().from ?? "Europe", month = () => (search().month != null ? Number(search().month) : new Date().getMonth());
  const go = (s: Record<string, string>) => navigate({ to: "/seasons", search: { from: from(), month: String(month()), ...s } as any });
  const q = useQuery(() => ({ queryKey: ["seasons-where", from(), month()], queryFn: () => get("/api/v1/public/seasons/where", { from: from(), month: month() }) }));
  return (
    <div class="space-y-6" data-testid="seasons">
      <PageHeader title={<><Sun class="mr-2 inline h-7 w-7 text-primary" />Where people go</>}
        subtitle="Where explorers from each part of the world travel each month, from the community's own trips. A place shows once at least three people from that region went."
        actions={<Link to="/plans" class="text-sm font-medium">Planner →</Link>} />
      <div class="flex flex-wrap gap-2">
        <select aria-label="Home region" class="h-9 rounded-full border bg-card px-3 text-sm" value={from()} onChange={(e) => go({ from: e.currentTarget.value })}>
          <For each={REGIONS}>{(r) => <option value={r}>{PEOPLE[r] ?? r}</option>}</For></select>
        <select aria-label="Month" class="h-9 rounded-full border bg-card px-3 text-sm" value={String(month())} onChange={(e) => go({ month: e.currentTarget.value })}>
          <For each={MONTH}>{(m, i) => <option value={String(i())}>{m}</option>}</For></select>
      </div>
      <Show when={q.data} fallback={<Skeleton class="h-64" />}>{(d) => (
        <Card><CardHeader title={`Where ${PEOPLE[d().from] ?? `people from ${d().label}`} go in ${MONTH[d().month]}`}
          subtitle={`${d().explorers} explorer${d().explorers === 1 ? "" : "s"} from ${d().label} · away from their home city`} />
          <CardContent>
            <Show when={!d().too_few && d().places.length} fallback={<p class="text-sm text-muted-foreground">Not enough explorers from {d().label} went anywhere in {MONTH[d().month]} yet to show (at least {d().min_explorers} each).</p>}>
              <ol class="divide-y" data-testid="season-places">
                <For each={d().places}>{(p: any, i) => (
                  <li class="flex items-center gap-3 py-2 text-sm">
                    <span class="w-6 text-right text-xs tabular-nums text-muted-foreground">{i() + 1}.</span>
                    <Flag cc={p.cc} />
                    <Show when={p.slug} fallback={<span class="font-medium">{p.city}</span>}><Link to="/place/$slug" params={{ slug: p.slug }} class="font-medium hover:text-primary">{p.city}</Link></Show>
                    <span class="text-xs text-muted-foreground">{p.country}{p.abroad ? "" : " · close to home"}</span>
                    <span class="ml-auto text-xs tabular-nums text-muted-foreground">{p.explorers} explorers</span>
                  </li>)}</For>
              </ol>
            </Show>
          </CardContent></Card>)}</Show>
    </div>
  );
}
