import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

const nf = new Intl.NumberFormat();
export const n = (x: unknown) => (typeof x === "number" ? nf.format(x) : (x as string) ?? "—");
export const compact = (x: number) => new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(x);
export const date = (t?: number | null, len = 10) => (t ? new Date(t * 1000).toISOString().slice(0, len) : "—");
export const pct = (a: number, b: number) => (b ? Math.round((1000 * a) / b) / 10 : 0);

/** Multi-blue + green: electric, sky, navy, cyan, periwinkle… and green for visited / done. Readable in light and dark. */
export const C = { glow: "#ACE1AF", emerald: "#6FBF8A", night: "#0A1A45", navy: "#0B1F4D", deep: "#123272", blue: "#1748B5", azure: "#3D7BE0", sky: "#A9CCFF", ice: "#E6F0FF",
  cyan: "#5FB3E8", peri: "#7B95E8", green: "#6FBF8A", mint: "#ACE1AF", forest: "#2F8A5C" };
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
