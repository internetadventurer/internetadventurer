import { createMemo, For } from "solid-js";
import { n } from "~/lib/utils";
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** Weekday × hour bubble grid (local time). */
export function Punchcard(props: { data: number[][] }) {
  const max = createMemo(() => Math.max(1, ...props.data.flat()));
  const order = [1, 2, 3, 4, 5, 6, 0];
  return (
    <svg viewBox="0 0 640 210" class="w-full">
      <For each={order}>{(d, row) => (
        <>
          <text x="0" y={22 + row() * 26} class="fill-current text-muted-foreground" style={{ "font-size": "11px" }}>{DOW[d]}</text>
          <For each={props.data[d] ?? []}>{(v, h) => {
            const r = Math.sqrt(v / max()) * 11;
            return <circle cx={44 + h() * 24.5} cy={18 + row() * 26} r={Math.max(v ? 1.5 : 0, r)} fill={`url(#pc)`} opacity={0.25 + 0.75 * (v / max())}>
              <title>{`${DOW[d]} ${String(h()).padStart(2, "0")}:00 — ${n(v)} checkins`}</title></circle>;
          }}</For>
        </>
      )}</For>
      <For each={[0, 3, 6, 9, 12, 15, 18, 21]}>{(h) => <text x={38 + h * 24.5} y="204" class="fill-current text-muted-foreground" style={{ "font-size": "10px" }}>{String(h).padStart(2, "0")}h</text>}</For>
      <defs><linearGradient id="pc" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#06AED4" /><stop offset="1" stop-color="#0A5CFF" /></linearGradient></defs>
    </svg>
  );
}
