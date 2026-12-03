/**
 * Translations: one dictionary per language in web/src/locales/, English the source. Every language must have every
 * key (the type checker enforces it); a key we haven't written yet is a type error, not a silent English fallback.
 * The choice is remembered in this browser and sets <html lang>. Numbers use the browser's Intl for that language.
 * Pages adopt t() one by one; docs/localization.md lists which are done and how to add a language.
 */
import { createSignal } from "solid-js";
import { en, type Dict, type Key } from "~/locales/en";
import { es } from "~/locales/es";
import { ca } from "~/locales/ca";
import { fr } from "~/locales/fr";
import { de } from "~/locales/de";

export const LOCALES = [
  { id: "en", name: "English" }, { id: "es", name: "Español" }, { id: "ca", name: "Català" }, { id: "fr", name: "Français" }, { id: "de", name: "Deutsch" },
] as const;
export type Locale = (typeof LOCALES)[number]["id"];
const DICTS: Record<Locale, Dict> = { en, es, ca, fr, de };
const STORE = "ia-locale";
const isLocale = (v: unknown): v is Locale => LOCALES.some((l) => l.id === v);

/** The saved choice, else the browser's first language we have, else English. */
function initial(): Locale {
  try { const saved = localStorage.getItem(STORE); if (isLocale(saved)) return saved; } catch { /* storage blocked */ }
  const langs = typeof navigator === "undefined" ? [] : navigator.languages ?? [navigator.language];
  for (const l of langs) { const base = String(l).toLowerCase().split("-")[0]; if (isLocale(base)) return base; }
  return "en";
}

const [current, setCurrent] = createSignal<Locale>(initial());
if (typeof document !== "undefined") document.documentElement.lang = current();
export const locale = current;

export function setLocale(l: Locale) {
  setCurrent(l);
  if (typeof document !== "undefined") document.documentElement.lang = l;
  try { localStorage.setItem(STORE, l); } catch { /* storage blocked: the choice lasts this visit */ }
}

/** The text for a key in the current language, with {name} placeholders filled in. */
export function t(key: Key, vars?: Record<string, string | number>): string {
  const s = DICTS[current()][key];
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(typeof vars[k] === "number" ? num(vars[k] as number) : vars[k]) : m)) : s;
}

/** A key built at run time (a section or role id from the server): the translation if we have one, else the server's English. */
export function tOr(key: string, fallback: string): string {
  return (DICTS[current()] as Record<string, string>)[key] ?? fallback;
}

/** A number in the current language's format. */
export const num = (n: number) => new Intl.NumberFormat(current()).format(n);
