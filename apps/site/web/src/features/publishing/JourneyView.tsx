/**
 * A journey as readers see it: dates at its precision, the story, then day by day the cities, places and photos the
 * author chose to show, and the route on a map. The same view is the author's preview and the editor's review copy,
 * so what is approved is exactly what is shown.
 */
import { For, onCleanup, Show } from "solid-js";
import { Flag } from "~/components/Flag";
import { PlaceMap } from "~/components/PlaceMap";
import { render } from "~/lib/markdown";
import { track } from "~/lib/track";

export type Journey = {
  start: string; end: string; precision: "day" | "month"; km: number; countries: string[]; hidden?: number; photos: number;
  days: { label: string; date: string | null; cities: string[]; places?: { name: string; category: string | null; city: string | null; cc: string | null; note?: string }[];
    photos?: { id: string; width?: number; height?: number }[] }[];
  route?: [number, number][];
};

export function JourneyView(props: { journey: Journey; summary?: string | null; body?: string | null; slug?: string; preview?: boolean }) {
  const j = () => props.journey;
  // a published journey read to its end (the last line scrolled into view), counted once per page view
  const end = (el: HTMLElement) => {
    if (props.preview || !props.slug || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { track("story_end", undefined, { once: `end:${props.slug}` }); io.disconnect(); } });
    io.observe(el);
    onCleanup(() => io.disconnect());
  };
  const pins = () => (j().route ?? []).map(([lat, lng], i) => ({ id: String(i), name: `Stop ${i + 1}`, lat, lng }));
  return (
    <article class="space-y-6" data-testid="journey-view">
      <p class="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <For each={j().countries}>{(cc) => <Flag cc={cc} />}</For>
        <span>{j().start === j().end ? j().start : `${j().start} to ${j().end}`} · {j().days.length} day{j().days.length === 1 ? "" : "s"}{j().km ? ` · about ${j().km.toLocaleString("en-US")} km` : ""}</span>
      </p>
      <Show when={props.summary}><p class="text-lg">{props.summary}</p></Show>
      <Show when={props.body}><div class="md-content paper-prose paper rounded-3xl border p-6 md:p-8" innerHTML={render(props.body!)} /></Show>
      <Show when={pins().length}><PlaceMap pins={pins()} height={300} /></Show>
      <ol class="space-y-5">
        <For each={j().days}>{(d) => (
          <li>
            <h3 class="font-semibold">{d.label}{d.date ? <span class="ml-2 text-sm font-normal text-muted-foreground">{d.date}</span> : null}</h3>
            <Show when={d.cities.length}><p class="text-sm text-muted-foreground">{d.cities.join(" · ")}</p></Show>
            <Show when={d.places?.length}>
              <ul class="mt-1 space-y-0.5 text-sm"><For each={d.places}>{(p) => <li>{p.name}
                <Show when={p.category}><span class="text-muted-foreground"> · {p.category}</span></Show>
                <Show when={p.note}><span class="block text-muted-foreground">“{p.note}”</span></Show></li>}</For></ul>
            </Show>
            <Show when={d.photos?.length}>
              <Show when={props.slug && !props.preview} fallback={<p class="mt-1 text-xs text-muted-foreground">{d.photos!.length} photo{d.photos!.length === 1 ? "" : "s"}, shown once published</p>}>
                <div class="mt-2 flex flex-wrap gap-2"><For each={d.photos}>{(p) =>
                  <img src={`/api/v1/public/journeys/${props.slug}/photos/${p.id}?thumb=1`} alt={`${d.label}${d.cities[0] ? `, ${d.cities[0]}` : ""}`}
                    width="160" height="160" loading="lazy" class="h-40 w-40 rounded-xl object-cover" />}</For></div>
              </Show>
            </Show>
          </li>)}</For>
      </ol>
      <div ref={end} aria-hidden="true" />
      <Show when={props.preview && j().hidden}><p class="text-xs text-muted-foreground">{j().hidden} place{j().hidden === 1 ? "" : "s"} inside your privacy zones left out.</p></Show>
    </article>
  );
}
