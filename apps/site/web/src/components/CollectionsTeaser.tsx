import { useQuery } from "@tanstack/solid-query";
import { Link } from "@tanstack/solid-router";
import { For, Show } from "solid-js";
import { ChevronRight, Mountain } from "@lucide/solid";
import { get } from "~/lib/api";
import { n } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Progress } from "~/components/ui/progress";

/** Wonders & parks progress, for other pages; links into each collection. */
export function CollectionsTeaser(props: { class?: string }) {
  const q = useQuery(() => ({ queryKey: ["collections"], queryFn: () => get("/api/v1/collections"), staleTime: 600_000 }));
  return (
    <Show when={q.data?.collections?.length}>
      <Card class={props.class}><CardHeader title={<span class="flex items-center gap-2"><Mountain class="h-4 w-4 text-primary" />Wonders & parks</span>}
          action={<Link to="/wonders" class="flex items-center text-xs font-medium text-primary">All collections<ChevronRight class="h-3.5 w-3.5" /></Link>} />
        <CardContent class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <For each={q.data.collections.filter((c: any) => c.total)}>{(c: any) => (
            <Link to="/wonders" search={{ key: c.key } as any} class="rounded-lg border p-3 transition hover:border-primary/50">
              <div class="flex justify-between text-sm"><span class="font-medium">{c.title}</span><span class="tabular-nums text-muted-foreground">{n(c.visited)}/{n(c.total)}</span></div>
              <Progress class="mt-2" value={c.pct} />
            </Link>)}</For>
        </CardContent></Card>
    </Show>
  );
}
