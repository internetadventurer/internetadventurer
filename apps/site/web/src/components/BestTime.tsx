/**
 * The best time to go: twelve months scored from climate normals (Open-Meteo, credited) and, where enough explorers
 * have been, when the community goes. Used on place pages, tour pages and the planner.
 */
import { For, Show } from "solid-js";
import { CalendarRange, CloudRain, Sun, Users } from "@lucide/solid";

const M = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function BestTime(props: { season: any; title?: string; compact?: boolean }) {
  const s = () => props.season;
  const best = () => new Set<number>(s()?.best?.months ?? []);
  const peak = () => new Set<number>(s()?.community?.peak ?? []);
  const height = (i: number) => {
    const sc = s()?.best?.scores?.[i];
    if (sc != null) return Math.max(8, Math.round(sc * 100));
    const sh = s()?.community?.share?.[i] ?? 0, top = Math.max(...(s()?.community?.share ?? [0]), 0.0001);
    return Math.max(8, Math.round((sh / top) * 100));
  };
  return (
    <div class="space-y-3 rounded-2xl border bg-card p-4" data-testid="best-time">
      <div class="flex flex-wrap items-baseline gap-2">
        <CalendarRange class="h-4 w-4 self-center text-primary" />
        <span class="font-semibold">{props.title ?? "Best time to go"}</span>
        <Show when={s()?.best} fallback={<span class="text-sm text-muted-foreground">{s()?.pending ? "Climate data is on its way for this place; check back soon." : "Not enough data yet."}</span>}>
          <span class="text-sm"><b class="text-primary" data-testid="best-months">{s().best.text}</b>
            <Show when={s().best.quieter}><span class="text-muted-foreground"> · quieter: {s().best.quieter.text}</span></Show></span>
        </Show>
      </div>
      <Show when={s()?.best}>
        <p class="text-xs text-muted-foreground">{s().best.basis === "climate" ? "Usually " : ""}{s().best.why.join("; ")}.
          <Show when={s().best.avoid}> Hardest: {s().best.avoid.text}.</Show>
          <Show when={s()?.place?.name && props.compact}> Measured at {s().climate?.at ?? s().place.name}{s().km != null ? ` (${s().km} km away)` : ""}.</Show></p>
        <Show when={!props.compact}>
          <div class="grid grid-cols-12 items-end gap-1" role="img" aria-label={`Best months: ${s().best.text}`}>
            <For each={M}>{(m, i) => (
              <div class="flex flex-col items-center gap-1" title={`${MONTH[i()]}${s()?.climate ? `: highs ${Math.round(s().climate.months[i()].tmax)} °C, ${Math.round(s().climate.months[i()].rain_days)} rainy days` : ""}${peak().has(i()) ? " · busiest" : ""}`}>
                <div class="flex h-16 w-full items-end">
                  <div class={`w-full rounded-t ${best().has(i()) ? "vibrant" : "bg-muted-foreground/25"}`} style={{ height: `${height(i())}%` }} />
                </div>
                <span class={`text-[11px] ${best().has(i()) ? "font-semibold text-primary" : "text-muted-foreground"}`}>{m}</span>
                <Show when={peak().has(i())}><Users class="h-3 w-3 text-warn" aria-label="busiest" /></Show>
              </div>)}</For>
          </div>
          <Show when={s()?.climate}>
            <div class="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
              <span class="inline-flex items-center gap-1"><Sun class="h-3 w-3" />Highs {Math.round(Math.min(...s().climate.months.map((x: any) => x.tmax)))}–{Math.round(Math.max(...s().climate.months.map((x: any) => x.tmax)))} °C over the year</span>
              <span class="inline-flex items-center gap-1"><CloudRain class="h-3 w-3" />{Math.round(s().climate.months.reduce((a: number, x: any) => a + x.precip_mm, 0))} mm of rain a year</span>
              <Show when={s().community}><span class="inline-flex items-center gap-1"><Users class="h-3 w-3" />Busiest months from {s().community.explorers} explorers' visits</span></Show>
            </div>
          </Show>
        </Show>
        <Show when={s()?.climate}>
          <p class="text-[11px] text-muted-foreground">Climate {s().climate.period}{s().climate.at ? ` at ${s().climate.at}` : ""}: <a href={s().climate.source.url} target="_blank" rel="noopener" class="hover:text-primary">{s().climate.source.text} ↗</a></p>
        </Show>
      </Show>
    </div>
  );
}
