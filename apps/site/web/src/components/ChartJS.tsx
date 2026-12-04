import { onCleanup, onSettled, createEffect, createMemo, For, Show } from "solid-js";
import { isDark, token } from "../lib/theme";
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
  let cancel: (() => void) | undefined;
  // Solid 2: effects split into a tracked compute phase and an untracked apply phase
  onSettled(() => {
    createEffect(() => ({ cfg: props.config(), dark: isDark() }), ({ cfg }) => {
      cancel?.();
      cancel = whenConnected(canvas, () => {
        loadChart().then((Chart) => {
          if (disposed) return;
          Chart.defaults.color = token("muted");      // axis labels: muted text, from the brand tokens
          Chart.defaults.borderColor = token("line");  // grid lines: the decorative hairline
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
