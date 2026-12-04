import { createMemo, createSignal, For } from "solid-js";
import { n } from "~/lib/utils";

// one hue, quiet to strong in both themes: surface, then the sky tint, fill and ink, then ink itself
const COLORS = ["var(--surface)", "var(--sky-soft)", "var(--sky)", "var(--sky-ink)", "var(--navy-ink)", "var(--ink)"];
/** GitHub-style daily heatmap for one year, with a year switcher. */
export function CalendarHeatmap(props: { data: Record<string, number>; onDay?: (d: string) => void }) {
  const years = createMemo(() => [...new Set(Object.keys(props.data).map((d) => d.slice(0, 4)))].sort());
  const [year, setYear] = createSignal<string>("");
  const y = () => year() || years()[years().length - 1] || String(new Date().getFullYear());
  const cells = createMemo(() => {
    const start = new Date(`${y()}-01-01T00:00:00Z`);
    const offset = start.getUTCDay();
    const out: { d: string; v: number; x: number; yy: number }[] = [];
    for (let i = 0; i < 366; i++) {
      const dt = new Date(start.getTime() + i * 86400000);
      if (dt.getUTCFullYear() !== +y()) break;
      const d = dt.toISOString().slice(0, 10);
      const idx = i + offset;
      out.push({ d, v: props.data[d] ?? 0, x: Math.floor(idx / 7), yy: idx % 7 });
    }
    return out;
  });
  const max = createMemo(() => Math.max(1, ...cells().map((c) => c.v)));
  const level = (v: number) => (v === 0 ? 0 : Math.min(5, 1 + Math.floor((Math.log(v) / Math.log(max() + 1)) * 5)));
  const total = createMemo(() => cells().reduce((s, c) => s + c.v, 0));
  const active = createMemo(() => cells().filter((c) => c.v).length);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const [hover, setHover] = createSignal<{ d: string; v: number } | null>(null);
  return (
    <div>
      <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div class="text-sm"><span class="font-semibold tabular-nums">{n(total())}</span> <span class="text-muted">checkins on</span> <span class="font-semibold tabular-nums">{active()}</span> <span class="text-muted">days in {y()}</span>
          <span class="ml-3 text-xs text-muted">{hover() ? `${hover()!.d}: ${hover()!.v} checkins` : ""}</span></div>
        <div class="flex flex-wrap gap-1">
          <For each={years()}>{(yy) => (
            <button class={`rounded-full px-2 py-0.5 text-[11px] tabular-nums transition ${yy === y() ? "bg-action text-on-action" : "text-muted hover:bg-surface"}`}
              onClick={() => setYear(yy)}>{yy}</button>
          )}</For>
        </div>
      </div>
      <svg viewBox="0 0 742 112" class="w-full" style={{ "max-height": "190px" }}>
        <For each={months}>{(m, i) => <text x={24 + i() * 59.5} y="9" class="fill-current text-muted" style={{ "font-size": "8px" }}>{m}</text>}</For>
        <For each={["Mon", "Wed", "Fri"]}>{(d, i) => <text x="0" y={33 + i() * 26} class="fill-current text-[8px] text-muted">{d}</text>}</For>
        <For each={cells()}>{(c) => (
          <rect x={24 + c.x * 13.6} y={14 + c.yy * 13.6} width="11.5" height="11.5" rx="3" fill={COLORS[level(c.v)]}
            class="cursor-pointer transition-opacity hover:opacity-70" onMouseEnter={() => setHover(c)} onMouseLeave={() => setHover(null)}
            onClick={() => props.onDay?.(c.d)}><title>{`${c.d}: ${c.v}`}</title></rect>
        )}</For>
      </svg>
      <div class="mt-1 flex items-center justify-end gap-1 text-[10px] text-muted">less <For each={COLORS}>{(c) => <span class="h-2.5 w-2.5 rounded-[3px]" style={{ background: c }} />}</For> more</div>
    </div>
  );
}
