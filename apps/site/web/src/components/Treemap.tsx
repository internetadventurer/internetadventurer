import { createMemo, For, Show } from "solid-js";
import { hierarchy, treemap, treemapSquarify } from "d3-hierarchy";
import { REGION_COLORS, n } from "~/lib/utils";

type Item = { cc: string; name: string; region: string; n: number; venues: number };
/** Countries sized by checkins, grouped & colored by region. Click → drill into the country. */
export function Treemap(props: { items: Item[]; onPick?: (cc: string) => void; height?: number }) {
  const W = 1000, H = () => props.height ?? 420;
  const leaves = createMemo(() => {
    const byRegion: Record<string, Item[]> = {};
    for (const it of props.items) (byRegion[it.region] ??= []).push(it);
    const root = hierarchy<any>({ children: Object.entries(byRegion).map(([region, children]) => ({ region, children })) })
      .sum((d: any) => d.n ?? 0).sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
    treemap<any>().tile(treemapSquarify.ratio(1.3)).size([W, H()]).paddingInner(2).paddingOuter(0).round(true)(root);
    return root.leaves() as any[];
  });
  return (
    <svg viewBox={`0 0 ${W} ${H()}`} class="w-full overflow-hidden rounded-xl">
      <For each={leaves()}>{(l) => {
        const w = l.x1 - l.x0, h = l.y1 - l.y0;
        return (
          <g class="cursor-pointer transition-opacity hover:opacity-85" onClick={() => props.onPick?.(l.data.cc)}>
            <rect x={l.x0} y={l.y0} width={w} height={h} rx="6" fill={REGION_COLORS[l.data.region] ?? "#999"}
              opacity={0.55 + 0.45 * Math.min(1, l.value / (leaves()[0]?.value || 1))} />
            <Show when={w > 52 && h > 30}>
              <text x={l.x0 + 10} y={l.y0 + 26} class="fill-white font-semibold" style={{ "font-size": `${Math.min(26, Math.max(14, Math.sqrt(w * h) / 9))}px` }}>{w > 130 ? l.data.name : l.data.cc}</text>
              <Show when={h > 58}><text x={l.x0 + 10} y={l.y0 + 48} class="fill-white/85 tabular-nums" style={{ "font-size": "14px" }}>{n(l.value)}</text></Show>
            </Show>
            <title>{`${l.data.name} — ${n(l.value)} checkins, ${n(l.data.venues)} places`}</title>
          </g>
        );
      }}</For>
    </svg>
  );
}
export function RegionLegend() {
  return <div class="flex flex-wrap gap-3 text-xs text-muted-foreground">
    <For each={Object.entries(REGION_COLORS).filter(([k]) => k !== "Unknown")}>{([k, c]) => <span class="flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-full" style={{ background: c }} />{k}</span>}</For>
  </div>;
}
