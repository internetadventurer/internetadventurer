import { useQuery } from "@tanstack/solid-query";
import { Link } from "@tanstack/solid-router";
import { For, Show } from "solid-js";
import { BookOpen, ChevronRight } from "@lucide/solid";
import { get } from "~/lib/api";
import { n } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";

/** A slice of Your story for other pages; always links back to the full story. */
export function StoryTeaser(props: { show: "places" | "cities" | "eras"; title?: string; class?: string }) {
  const q = useQuery(() => ({ queryKey: ["story"], queryFn: () => get("/api/v1/story"), staleTime: 600_000 }));
  const top = () => q.data?.lists?.find((l: any) => l.key === "top20")?.places?.slice(0, 5) ?? [];
  const rows = (): [string, string][] => props.show === "places" ? top().map((p: any) => [p.name, `${p.city ?? ""} · ${n(p.checkins)}×`])
    : props.show === "cities" ? (q.data?.cities ?? []).slice(0, 5).map((c: any) => [`${c.name}, ${c.country}`, `${c.trips} trips`])
    : [...(q.data?.eras ?? [])].reverse().slice(0, 4).map((e: any) => [e.home, `${e.from.slice(0, 4)}–${e.to.slice(0, 4)} · ${e.cities[0]?.city ?? ""}`]);
  const title = () => props.title ?? (props.show === "places" ? "Your top places" : props.show === "cities" ? "Cities you keep going back to" : "Eras of your story");
  return (
    <Show when={rows().length}>
      <Card class={props.class}><CardHeader title={<span class="flex items-center gap-2"><BookOpen class="h-4 w-4 text-primary" />{title()}</span>}
          action={<Link to="/story" class="flex items-center text-xs font-medium text-primary">Your story<ChevronRight class="h-3.5 w-3.5" /></Link>} />
        <CardContent>
          <ol class="space-y-1.5 text-sm"><For each={rows()}>{([a, b], i) => (
            <li class="flex items-center gap-2"><span class="w-4 text-right text-xs tabular-nums text-muted-foreground">{i() + 1}</span>
              <span class="min-w-0 flex-1 truncate font-medium">{a}</span><span class="shrink-0 text-xs text-muted-foreground">{b}</span></li>)}</For></ol>
        </CardContent></Card>
    </Show>
  );
}
