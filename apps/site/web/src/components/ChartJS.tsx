import { onCleanup, onSettled, createEffect, createMemo, For, Show } from "solid-js";
import { whenConnected } from "~/lib/dom";
import type { Chart as ChartT, ChartConfiguration } from "chart.js";

// Chart.js loads on first chart, with only the pieces we draw (bar, line, doughnut) instead of all registerables.
let loading: Promise<typeof ChartT> | undefined;
const loadChart = () => (loading ??= import("chart.js").then((c) => {
  c.Chart.register(c.BarController, c.LineController, c.DoughnutController, c.BarElement, c.LineElement, c.PointElement,
    c.ArcElement, c.CategoryScale, c.LinearScale, c.Tooltip, c.Legend, c.Filler);
  const d = c.Chart.defaults;
  d.font.family = "Inter, ui-sans-serif, system-ui, sans-serif";
  d.font.size = 11;
  d.plugins.legend.labels.usePointStyle = true;
  d.plugins.legend.labels.boxWidth = 8;
  return c.Chart;
}));

export function gradient(ctx: CanvasRenderingContext2D, area: { top: number; bottom: number; left: number; right: number } | undefined,
  stops = ["#0A5CFF", "#7CC4FF", "#06AED4"], vertical = false) {
  if (!area) return stops[0];
  const g = vertical ? ctx.createLinearGradient(0, area.bottom, 0, area.top) : ctx.createLinearGradient(area.left, 0, area.right, 0);
  stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
  return g;
}

const css = (name: string, fallback: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
const cell = (v: unknown) => (v == null ? "" : typeof v === "number" ? v.toLocaleString() : typeof v === "object" && "y" in (v as any) ? String((v as any).y) : String(v));

/** Thin Chart.js wrapper: re-renders when the config accessor changes. A canvas says nothing to a screen reader, so every
 * chart also carries its numbers as a table only assistive technology sees (WCAG 1.1.1); `label` names it. */
export function ChartJS(props: { config: () => ChartConfiguration; height?: number; class?: string; label?: string }) {
  const table = createMemo(() => {
    const d: any = props.config().data ?? {};
    const labels: unknown[] = d.labels ?? [], sets: any[] = (d.datasets ?? []).slice(0, 8);
    return { labels: labels.slice(0, 200), sets: sets.map((s, i) => ({ name: String(s.label ?? (sets.length > 1 ? `Series ${i + 1}` : "Value")), data: (s.data ?? []) as unknown[] })) };
  });
  let canvas!: HTMLCanvasElement;
  let chart: ChartT | undefined;
  let disposed = false;
  const dark = () => document.documentElement.classList.contains("dark");
  let cancel: (() => void) | undefined;
  // Solid 2: effects split into a tracked compute phase and an untracked apply phase
  onSettled(() => {
    createEffect(() => props.config(), (cfg) => {
      cancel?.();
      cancel = whenConnected(canvas, () => {
        loadChart().then((Chart) => {
          if (disposed) return;
          Chart.defaults.color = css("--muted-foreground", dark() ? "#A3A3BA" : "#5A5B70");
          Chart.defaults.borderColor = dark() ? "rgba(255,255,255,0.06)" : "rgba(20,10,40,0.06)";
          chart?.destroy();
          chart = new Chart(canvas, { ...cfg, options: { responsive: true, maintainAspectRatio: false, ...cfg.options } });
        });
      });
    });
  });
  onCleanup(() => { disposed = true; cancel?.(); chart?.destroy(); });
  return (
    <div class={props.class} style={{ height: `${props.height ?? 220}px`, position: "relative" }}>
      <canvas ref={canvas} aria-hidden="true" />
      <Show when={table().labels.length}>
        <table class="sr-only">
          <caption>{props.label ?? "Chart data"}</caption>
          <thead><tr><th scope="col">Label</th><For each={table().sets}>{(s) => <th scope="col">{s.name}</th>}</For></tr></thead>
          <tbody><For each={table().labels}>{(l, i) => (
            <tr><th scope="row">{cell(l)}</th><For each={table().sets}>{(s) => <td>{cell(s.data[i()])}</td>}</For></tr>
          )}</For></tbody>
        </table>
      </Show>
    </div>
  );
}
