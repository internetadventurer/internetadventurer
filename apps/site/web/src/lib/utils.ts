import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import tokens from "../tokens.json";
import { isDark } from "./theme";
export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

const nf = new Intl.NumberFormat();
export const n = (x: unknown) => (typeof x === "number" ? nf.format(x) : (x as string) ?? "—");
export const compact = (x: number) => new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(x);
export const date = (t?: number | null, len = 10) => (t ? new Date(t * 1000).toISOString().slice(0, len) : "—");
export const pct = (a: number, b: number) => (b ? Math.round((1000 * a) / b) / 10 : 0);

/** A brand colour as a hex value for the theme showing now (tokens.json), for maps and canvases that can't read CSS
 * variables. Read it when drawing, so a theme switch shows on the next draw. */
type Token = keyof typeof tokens.shared | keyof typeof tokens.local;
export const brand = (name: Token): string => ((tokens.shared as any)[name] ?? (tokens.local as any)[name])[isDark() ? 1 : 0];

/** A brand colour's Night watch value whatever the theme: for the globes, which sit on a navy band in both themes. */
export const night = (name: Token): string => ((tokens.shared as any)[name] ?? (tokens.local as any)[name])[1];

/** Chart series, in fixed order: chart-1 to chart-5 (sky, beacon and lime at two depths, validated for contrast and colour
 * blindness in both themes), then field-border grey for "other". A sixth series and beyond is "other", never a reused hue,
 * and charts name every series, so colour is never the only cue. */
export const SERIES_COUNT = 5;
export const series = (i: number): string => (i < SERIES_COUNT ? brand(`chart-${i + 1}` as Token) : brand("field-border"));

/** Regions always show their name beside the colour. Six regions and five hues: Oceania and Unknown share the "other" grey. */
const REGION_SLOT: Record<string, number> = { USA: 0, Europe: 3, Asia: 2, "Americas (ex-USA)": 1, "Middle East & Africa": 4 };
export const REGIONS = [...Object.keys(REGION_SLOT), "Oceania"];
export const regionColor = (region: string): string => series(REGION_SLOT[region] ?? SERIES_COUNT);

/** Sequential ramps (low → high), one hue each: sky for places, sea for where you've been. Night watch runs from the dark
 * soft tint up to the bright fill, so "more" is always the stronger mark. */
export const ramp = (name: "sky" | "sea"): string[] => [brand(`${name}-soft`), brand(name), brand(`${name}-ink`), isDark() ? brand("ink") : brand("navy")];

/** Map colours, by the brand's map rules: places you've been and the route between them in beacon (the fill with a
 * beacon-ink edge, since the pink alone is under 3:1 on a light map), places still to see in sky-ink, visited areas
 * filled sky with sky-ink edges and labels, and anything private or set aside in the quiet field-border grey. */
export const mapColors = () => ({
  been: brand("beacon"), beenEdge: brand("beacon-ink"),
  route: brand("beacon-ink"),
  todo: brand("sky-ink"), todoEdge: brand("paper"),
  area: brand("sky"), areaEdge: brand("sky-ink"), label: brand("sky-ink"), halo: brand("paper"),
  quiet: brand("field-border"), ink: brand("ink"), paper: brand("paper"), navy: brand("navy"),
});
