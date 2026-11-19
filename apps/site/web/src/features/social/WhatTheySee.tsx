/**
 * What someone in only this circle sees, straight from the server's own computation (counts and a few examples), so
 * the preview is exactly their view. Someone in several circles sees the widest of them.
 */
import { For, Show } from "solid-js";
import { date } from "~/lib/utils";

type Preview = { countries: number | null; cities: number | null; places: number | null; lists: number | null; trips: number | null;
  latest?: any; examples: Record<string, string[]> };

const ROWS: [keyof Preview & string, string][] = [["countries", "Countries"], ["cities", "Cities"], ["places", "Places"], ["lists", "Lists"], ["trips", "Trips"]];

export function WhatTheySee(props: { preview: Preview; name: string }) {
  const shown = () => ROWS.filter(([k]) => props.preview[k] != null);
  return (
    <section aria-labelledby="what-they-see" class="rounded-2xl border bg-muted/30 p-4 text-sm" data-testid="what-they-see">
      <h3 id="what-they-see" class="mb-2 font-semibold">What {props.name} sees</h3>
      <Show when={shown().length} fallback={<p class="text-muted-foreground">None of your history: only that you're connected.</p>}>
        <dl class="grid gap-2 sm:grid-cols-2">
          <For each={shown()}>{([k, label]) => <div>
            <dt class="text-xs text-muted-foreground">{label}</dt>
            <dd><b>{props.preview[k] as number}</b><Show when={props.preview.examples[k]?.length}>
              <span class="text-muted-foreground"> · {props.preview.examples[k].join(", ")}{(props.preview[k] as number) > props.preview.examples[k].length ? "…" : ""}</span></Show></dd>
          </div>}</For>
        </dl>
      </Show>
      <Show when={props.preview.latest !== undefined}>
        <p class="mt-2 text-xs">Latest check-in: <Show when={props.preview.latest} fallback="nothing yet">
          {(l) => <>{[l().name, l().city, l().cc].filter(Boolean).join(", ")}{l().at ? ` · ${date(l().at)}` : ""}</>}</Show></p>
      </Show>
    </section>
  );
}
