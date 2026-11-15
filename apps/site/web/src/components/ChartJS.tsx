import { onCleanup, onSettled, createEffect } from "solid-js";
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

/** Thin Chart.js wrapper: re-renders when the config accessor changes. */
export function ChartJS(props: { config: () => ChartConfiguration; height?: number; class?: string }) {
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
          Chart.defaults.color = dark() ? "#a3a3a3" : "#737373";
          Chart.defaults.borderColor = dark() ? "rgba(255,255,255,0.06)" : "rgba(20,10,40,0.06)";
          chart?.destroy();
          chart = new Chart(canvas, { ...cfg, options: { responsive: true, maintainAspectRatio: false, ...cfg.options } });
        });
      });
    });
  });
  onCleanup(() => { disposed = true; cancel?.(); chart?.destroy(); });
  return <div class={props.class} style={{ height: `${props.height ?? 220}px`, position: "relative" }}><canvas ref={canvas} /></div>;
}
