/**
 * @purpose The shared brand's tokens (web/src/tokens.json) and the stylesheet (web/src/index.css) say the same thing.
 * @why The brand is shared with other sites: drift is easy and silent. This checks that the CSS defines every token with
 *   the same value in both themes, that the dark values written twice (pinned and "follow the device") match, that every
 *   text and control pair passes WCAG 2.2 AA, and that no accent is yellow or orange.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const tokens = JSON.parse(readFileSync("web/src/tokens.json", "utf8"));
const css = readFileSync("web/src/index.css", "utf8");
const all: Record<string, [string, string]> = { ...tokens.shared, ...tokens.local };

/** The custom properties declared in the first block whose selector matches exactly. */
function block(selector: string): Record<string, string> {
  const at = css.indexOf(`${selector} {`);
  if (at < 0) throw new Error(`no block for ${selector}`);
  const body = css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at));
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim().toLowerCase()]));
}

const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const hsl = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d) h = max === r ? 60 * (((g - b) / d) % 6) : max === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
  return { h: (h + 360) % 360, s };
};

describe("brand tokens", () => {
  const light = block(":root"), pinned = block(':root[data-theme="dark"]'), device = block(':root:not([data-theme="light"])');

  it("the stylesheet defines every token with the value in tokens.json, in both themes", () => {
    const wrong: string[] = [];
    for (const [name, [day, night]] of Object.entries(all)) {
      if (light[name] !== day) wrong.push(`light --${name}: ${light[name]} (want ${day})`);
      if (pinned[name] !== night) wrong.push(`dark --${name}: ${pinned[name]} (want ${night})`);
    }
    expect(wrong).toEqual([]);
  });

  it("the dark values for a pinned Night watch and for following the device are the same", () => {
    expect(device).toEqual(pinned);
  });

  it("every text pair passes 4.5:1 and every control pair 3:1, in both themes", () => {
    const fails: string[] = [];
    for (const [kind, min] of [["text", 4.5], ["ui", 3]] as const)
      for (const [fg, bg] of tokens.pairs[kind])
        for (const t of [0, 1]) {
          const r = ratio(all[fg][t], all[bg][t]);
          if (r < min) fails.push(`${fg} on ${bg} (${t ? "dark" : "light"}): ${r.toFixed(2)}`);
        }
    expect(fails).toEqual([]);
  });

  it("no accent is yellow or orange (status colours are the exception)", () => {
    const warm: string[] = [];
    for (const [name, values] of Object.entries(all)) {
      if (tokens.status.includes(name)) continue;
      for (const v of values) { const { h, s } = hsl(v); if (s > 0.25 && h >= 20 && h < 70) warm.push(`${name} ${v}`); }
    }
    expect(warm).toEqual([]);
  });

  it("no component sets its own hex colour: they read tokens (classes, var(--…) or brand() in lib/utils.ts)", () => {
    const ALLOWED = new Set(["web/src/components/Legal.tsx"]);   // Foursquare's own logo keeps Foursquare's colour
    const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true })
      .flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []));
    const found = walk("web/src").filter((f) => !ALLOWED.has(f))
      .flatMap((f) => [...readFileSync(f, "utf8").matchAll(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b(?![\w-])/gi)].map((m) => `${f}: ${m[0]}`))
      .filter((x) => !/: #\d{3}$/.test(x));   // "#123" counts as a number in copy, not a colour
    expect(found).toEqual([]);
  });

  it("the chart steps pass the same rules as every other token, and there are five", () => {
    expect(Object.keys(tokens.local).filter((k) => k.startsWith("chart-"))).toHaveLength(5);
  });

  it("the phone app's palette is a faithful copy: same version, same values in both themes", () => {
    const app = JSON.parse(readFileSync("../mobile/src/lib/palette.json", "utf8"));
    expect(app.version).toBe(tokens.version);
    for (const [k, v] of Object.entries(app)) if (!k.startsWith("@") && k !== "version") expect([k, v]).toEqual([k, all[k]]);
  });
});
