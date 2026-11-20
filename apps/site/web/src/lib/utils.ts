import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

const nf = new Intl.NumberFormat();
export const n = (x: unknown) => (typeof x === "number" ? nf.format(x) : (x as string) ?? "—");
export const compact = (x: number) => new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(x);
export const date = (t?: number | null, len = 10) => (t ? new Date(t * 1000).toISOString().slice(0, len) : "—");
export const pct = (a: number, b: number) => (b ? Math.round((1000 * a) / b) / 10 : 0);

/** The vivid explorer palette for charts and maps: indigo, violet, coral, sky and teal, with teal for visited / done.
 * Readable in light and dark. (Key names kept from the earlier palette, so callers don't change.) */
export const C = { glow: "#6FF2CF", emerald: "#14C79A", night: "#0E0B24", navy: "#1A1446", deep: "#3A2FB8", blue: "#5B4BFF", azure: "#7B6BFF", sky: "#C9C2FF", ice: "#EEEDFF",
  cyan: "#00A3FF", peri: "#C04BFF", green: "#14C79A", mint: "#6FF2CF", forest: "#057A5F" };
export const PALETTE = [C.blue, C.green, C.sky, C.navy, C.cyan, C.peri, C.mint, C.deep, C.azure, "#A3A3A3"];
export const REGION_COLORS: Record<string, string> = {
  USA: C.blue, Europe: C.cyan, Asia: C.green, "Americas (ex-USA)": C.peri,
  "Middle East & Africa": C.sky, Oceania: "#2B4BB8", Unknown: "#A3A3A3",
};
/** heatmap / choropleth ramps (low → high) */
export const RAMPS = {
  togo: [C.ice, C.sky, C.blue, C.navy],
  best: ["#CFF4FC", C.cyan, C.blue, C.navy],
  been: ["#D1FADF", "#6CE9A6", C.green, "#05603A"],
};
