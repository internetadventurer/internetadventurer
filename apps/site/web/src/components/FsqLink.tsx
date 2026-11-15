import { Show } from "solid-js";
import { ExternalLink } from "@lucide/solid";
import { exploreUrl, type ExploreCat } from "~/lib/fsq";
import { cn } from "~/lib/utils";

/** "Explore on Foursquare" for the current context: a named place, a point, a search term or an Explore section. */
export function ExploreLink(props: { near?: string | null; ll?: [number, number] | null; q?: string | null; cat?: ExploreCat;
  label?: string; class?: string; compact?: boolean }) {
  return (
    <Show when={props.near || props.ll}>
      <a href={exploreUrl(props)} target="_blank" rel="noopener" title={`Explore ${props.q ?? "the best places"} ${props.near ? `in ${props.near}` : "here"} on Foursquare`}
        class={cn(props.compact ? "inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-primary"
          : "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ring-1 ring-border hover:bg-muted", props.class)}
        onClick={(e) => e.stopPropagation()}>
        <ExternalLink class="h-3.5 w-3.5" />{props.label ?? "Explore on Foursquare"}</a>
    </Show>
  );
}
