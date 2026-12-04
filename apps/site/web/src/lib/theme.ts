/**
 * @purpose The theme: follow the device by default, or pin Daylight or Night watch.
 * @why The brand rule. A pinned choice is `data-theme` on <html> (set before first paint by the hashed script in
 *   index.html, from localStorage "ia-theme"); with no pin, CSS follows `prefers-color-scheme` on its own, live.
 */
import { createSignal } from "solid-js";

export type ThemeChoice = "device" | "light" | "dark";
export const THEME_LABEL: Record<ThemeChoice, string> = { device: "Match my device", light: "Daylight", dark: "Night watch" };

const KEY = "ia-theme";
const media = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : null;

function stored(): ThemeChoice {
  try { const v = localStorage.getItem(KEY); return v === "light" || v === "dark" ? v : "device"; } catch { return "device"; }
}

const [choice, setChoiceSignal] = createSignal<ThemeChoice>(stored());
const [deviceDark, setDeviceDark] = createSignal(Boolean(media?.matches));
media?.addEventListener("change", (e) => setDeviceDark(e.matches));

/** What the visitor chose: the device, Daylight or Night watch. */
export const themeChoice = choice;

/** True while Night watch is showing, whether pinned or from the device. Charts and maps read colours by it. */
export const isDark = () => (choice() === "device" ? deviceDark() : choice() === "dark");

export function setThemeChoice(next: ThemeChoice) {
  const root = document.documentElement;
  if (next === "device") delete root.dataset.theme;
  else root.dataset.theme = next;
  try { if (next === "device") localStorage.removeItem(KEY); else localStorage.setItem(KEY, next); } catch { /* private mode: this visit only */ }
  setChoiceSignal(next);
}

/** A token's current value, e.g. token("beacon"), for canvas and map styles that can't read CSS variables themselves. */
export function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
}
