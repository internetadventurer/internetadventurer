import { useQuery } from "@tanstack/solid-query";
import { For, Show } from "solid-js";
import { Heart, MessageCircle, Users } from "@lucide/solid";
import { get } from "~/lib/api";
import { date, n } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Badge } from "~/components/ui/badge";
import { Skeleton } from "~/components/ui/skeleton";
import { PageHeader, Stat } from "~/components/Stat";
import { DataTable, type Col } from "~/components/DataTable";

/** Who you travel with and who reacts to your checkins. */
export default function Friends() {
  const q = useQuery(() => ({ queryKey: ["friends"], queryFn: () => get("/api/v1/friends") }));
  const d = () => q.data;
  const companionCols: Col[] = [
    { accessorKey: "name", header: "Companion", cell: (c) => <span class="font-medium">{c.getValue()}{c.row.original.friend ? "" : <span class="ml-1 text-xs text-muted-foreground">(not a friend)</span>}</span> },
    { accessorKey: "checkins", header: "Checkins together", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "countries", header: "Countries", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "cities", header: "Cities", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "first_at", header: "First together", cell: (c) => date(c.getValue()) },
    { accessorKey: "last_at", header: "Most recent", cell: (c) => <span>{date(c.getValue())}{c.row.original.last_city ? ` · ${c.row.original.last_city}` : ""}</span> },
  ];
  const max = () => Math.max(1, ...(d()?.interactions ?? []).map((x: any) => x.together + x.likes + x.comments));
  return (
    <Show when={d()} fallback={<Skeleton class="h-96" />}>
      <PageHeader title={<>Your <span class="vibrant-text">travel crew</span></>} subtitle="Who you explore with most, where you've been together, and who cheers on your checkins" />
      <div class="mb-6 grid grid-cols-2 gap-4 md:grid-cols-5">
        <Stat big label="Friends" value={n(d().totals.friends)} />
        <Stat big label="Companions" value={n(d().totals.companions)} hint="people tagged on your checkins" />
        <Stat big label="Checkins with friends" value={n(d().totals.with_friends)} />
        <Stat big label="Likes received" value={n(d().totals.likes)} />
        <Stat big label="Comments received" value={n(d().totals.comments)} />
      </div>
      <div class="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader title="Closest explorers" subtitle="Checkins together, likes and comments, combined" />
          <CardContent>
            <Show when={d().interactions.length} fallback={<p class="text-sm text-muted-foreground">No one tagged, liking or commenting yet.</p>}>
              <ul class="space-y-2 text-sm">
                <For each={d().interactions.slice(0, 12)}>{(x: any) => (
                  <li>
                    <div class="flex items-center justify-between gap-2">
                      <span class="font-medium">{x.name}{x.friend ? "" : <Badge class="ml-2">not a friend</Badge>}</span>
                      <span class="flex gap-3 text-xs text-muted-foreground tabular-nums">
                        <span title="checkins together"><Users class="mr-0.5 inline h-3 w-3" />{n(x.together)}</span>
                        <span title="likes"><Heart class="mr-0.5 inline h-3 w-3" />{n(x.likes)}</span>
                        <span title="comments"><MessageCircle class="mr-0.5 inline h-3 w-3" />{n(x.comments)}</span></span>
                    </div>
                    <div class="mt-1 flex h-1.5 overflow-hidden rounded-full bg-muted">
                      <div class="bg-primary" style={{ width: `${(100 * x.together) / max()}%` }} />
                      <div class="bg-[#E25A7A]" style={{ width: `${(100 * x.likes) / max()}%` }} />
                      <div class="bg-[#14C79A]" style={{ width: `${(100 * x.comments) / max()}%` }} />
                    </div>
                  </li>
                )}</For>
              </ul>
            </Show>
          </CardContent></Card>
        <Card><CardHeader title="Top companions by year" subtitle="Who you checked in with most, each year" />
          <CardContent>
            <Show when={d().by_year.length} fallback={<p class="text-sm text-muted-foreground">No checkins with friends yet.</p>}>
              <div class="max-h-96 space-y-3 overflow-auto text-sm">
                <For each={[...new Set(d().by_year.map((r: any) => r.year))]}>{(y) => (
                  <div><div class="text-xs font-semibold text-muted-foreground">{String(y)}</div>
                    <div class="flex flex-wrap gap-2">
                      <For each={d().by_year.filter((r: any) => r.year === y)}>{(r: any) => <Badge>{r.name} · {n(r.checkins)}</Badge>}</For>
                    </div></div>
                )}</For>
              </div>
            </Show>
          </CardContent></Card>
      </div>
      <Card class="mt-6"><CardHeader title="Companions" subtitle="Everyone you've been tagged with, and where you've been together" />
        <CardContent><DataTable data={d().companions} columns={companionCols} maxHeight={520} /></CardContent></Card>
      <Card class="mt-6"><CardHeader title="Foursquare friends" subtitle={`${n(d().friends.length)} friends`} />
        <CardContent>
          <div class="flex flex-wrap gap-2 text-sm">
            <For each={d().friends}>{(f: any) => (
              <span class="flex items-center gap-2 rounded-full bg-muted/60 py-1 pl-1 pr-3">
                <Show when={f.photo} fallback={<span class="h-6 w-6 rounded-full bg-muted-foreground/20" />}><img src={f.photo} alt="" class="h-6 w-6 rounded-full" referrerpolicy="no-referrer" loading="lazy" /></Show>
                {f.name}{f.home_city ? <span class="text-xs text-muted-foreground">· {f.home_city}</span> : null}
              </span>
            )}</For>
          </div>
        </CardContent></Card>
    </Show>
  );
}
