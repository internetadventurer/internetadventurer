import { For, Show } from "solid-js";
import { Check, ExternalLink, Star } from "@lucide/solid";
import { cn, compact } from "~/lib/utils";

/** The ten best places in the current scope as cards: rank, rating, popularity, visited (green) / to go (blue). */
export function TopCards(props: { rows: any[]; title?: string; limit?: number; class?: string }) {
  const rows = () => (props.rows ?? []).slice(0, props.limit ?? 10);
  return (
    <Show when={rows().length}>
      <section class={cn("mb-6", props.class)}>
        <div class="mb-3 flex items-baseline justify-between">
          <h2 class="text-sm font-semibold tracking-tight">{props.title ?? "Top 10 here"}</h2>
          <span class="text-xs text-muted-foreground">ranked by rating × popularity</span>
        </div>
        <div class="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-2 scrollbar-thin xl:grid xl:grid-cols-5 xl:overflow-visible">
          <For each={rows()}>{(r, i) => {
            const visited = () => r.Status === "Visited";
            return (
              <a href={r.Foursquare} target="_blank" rel="noopener"
                class="group relative flex w-60 shrink-0 snap-start flex-col rounded-xl border bg-card p-3.5 transition glow hover:-translate-y-0.5 hover:border-primary/60 xl:w-auto">
                <div class="flex items-start gap-2.5">
                  <span class={cn("grid h-8 w-8 shrink-0 place-items-center rounded-lg text-sm font-bold text-white tabular-nums",
                    i() < 3 ? "vibrant" : "bg-navy dark:bg-primary/70")}>{i() + 1}</span>
                  <div class="min-w-0">
                    <div class="line-clamp-2 text-sm font-semibold leading-snug group-hover:text-primary">{r.Name}</div>
                    <div class="mt-0.5 truncate text-[11px] text-muted-foreground">{r.Category}</div>
                  </div>
                </div>
                <div class="mt-auto pt-3">
                  <div class="truncate text-[11px] text-muted-foreground">{[r.City, r.Province && r.Province !== r.City ? r.Province : "", r.State].filter(Boolean).join(" · ") || r.Country}</div>
                  <div class="mt-1.5 flex items-center gap-2 text-xs">
                    <span class="inline-flex items-center gap-1 font-semibold tabular-nums"><Star class="h-3.5 w-3.5 fill-primary text-primary" />{r.Rating || r.Score}</span>
                    <span class="text-muted-foreground tabular-nums">{r.Rating ? `${compact(r.Ratings)} ratings` : "favorites score"}</span>
                    <span class={cn("ml-auto inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold",
                      visited() ? "bg-ok-soft text-ok-fg" : "bg-ice text-primary")}>
                      {visited() ? <><Check class="h-3 w-3" />been</> : "to go"}
                    </span>
                  </div>
                </div>
                <ExternalLink class="absolute right-2.5 top-2.5 h-3 w-3 text-muted-foreground opacity-0 transition group-hover:opacity-100" />
              </a>
            );
          }}</For>
        </div>
      </section>
    </Show>
  );
}

/** rows -> GeoJSON points with a `rank` (for numbered pins) */
export const rankedGeo = (rows: any[], rankKey = "Rank") => ({
  type: "FeatureCollection" as const,
  features: (rows ?? []).filter((r) => r.Latitude != null).map((r, i) => ({
    type: "Feature", geometry: { type: "Point", coordinates: [r.Longitude, r.Latitude] },
    properties: { id: r.fsq_id, name: r.Name, rating: r.Rating, ratings: r.Ratings, category: r.Category, city: r.City,
      visited: r.Status === "Visited" ? 1 : 0, rank: r[rankKey] ?? i + 1, top: (r[rankKey] ?? i + 1) <= 10 ? 1 : 0 },
  })),
});
