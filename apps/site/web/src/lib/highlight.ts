/**
 * Syntax highlighting for every code block on the site, in the brand's text colours (tokens.json): beacon-ink for
 * keywords, sky-ink for functions and attributes, sea-ink for strings, lime-ink for numbers and constants, navy-ink for
 * types, muted for comments. Every one passes 4.5:1 on paper and surface (tests/brand-tokens.test.ts). Shiki with
 * the JavaScript regex engine (no WebAssembly); each grammar loads the first time a block in that language appears.
 * One render carries both themes (CSS variables), so dark mode switches without re-highlighting.
 * Used by features/platform/code.tsx and, for Markdown and plain <pre> blocks anywhere, by lib/highlight-watch.ts.
 */
import type { HighlighterCore, ThemeRegistrationRaw } from "shiki/core";
import tokens from "../tokens.json";

const theme = (name: string, type: "light" | "dark", c: Record<string, string>): ThemeRegistrationRaw => ({
  name, type,
  colors: { "editor.background": "#00000000", "editor.foreground": c.ink },
  settings: [
    { settings: { foreground: c.ink } },
    { scope: ["comment", "punctuation.definition.comment"], settings: { foreground: c.muted, fontStyle: "italic" } },
    { scope: ["keyword", "storage", "storage.type", "storage.modifier", "keyword.control", "keyword.operator.new", "keyword.operator.expression"], settings: { foreground: c.violet } },
    { scope: ["string", "string.quoted", "string.template", "markup.inline.raw"], settings: { foreground: c.mint } },
    { scope: ["constant.numeric", "constant.language", "constant.character", "support.constant", "variable.other.constant"], settings: { foreground: c.ochre } },
    { scope: ["entity.name.function", "support.function", "meta.function-call", "variable.function"], settings: { foreground: c.atlas } },
    { scope: ["entity.name.type", "entity.name.class", "support.type", "support.class", "entity.other.inherited-class"], settings: { foreground: c.navy } },
    { scope: ["entity.name.tag", "support.type.property-name", "meta.object-literal.key", "support.type.property-name.json"], settings: { foreground: c.atlas } },
    { scope: ["entity.other.attribute-name", "variable.parameter"], settings: { foreground: c.open } },
    { scope: ["keyword.operator", "punctuation"], settings: { foreground: c.muted } },
    { scope: ["markup.heading", "markup.bold"], settings: { foreground: c.ink, fontStyle: "bold" } },
    { scope: ["markup.inserted"], settings: { foreground: c.mint } },
    { scope: ["markup.deleted", "invalid"], settings: { foreground: c.bad } },
  ],
});
// the brand tokens, Daylight then Night watch
const pick = (t: 0 | 1) => {
  const v = (k: keyof typeof tokens.shared) => tokens.shared[k][t];
  return { ink: v("ink"), muted: v("muted"), atlas: v("sky-ink"), violet: v("beacon-ink"), mint: v("sea-ink"), ochre: v("lime-ink"), open: v("sky-ink"), navy: v("navy-ink"), bad: v("danger") };
};
const IA_LIGHT = theme("ia-light", "light", pick(0));
const IA_DARK = theme("ia-dark", "dark", pick(1));

/** The grammars we load, by every name a Markdown fence might use. Anything else shows as plain, styled text. */
/** Ruby, kept small: Shiki's grammar embeds a dozen others (over a megabyte). Enough for the examples we show. */
const RUBY = { name: "ruby", scopeName: "source.ruby", patterns: [
  { match: "#.*$", name: "comment.line.number-sign.ruby" },
  { begin: "\"", end: "\"", name: "string.quoted.double.ruby", patterns: [{ begin: "#\\{", end: "\\}", name: "meta.embedded.line.ruby", patterns: [{ include: "$self" }] }, { match: "\\\\.", name: "constant.character.escape.ruby" }] },
  { begin: "'", end: "'", name: "string.quoted.single.ruby" },
  { match: "\\b(def|end|do|if|elsif|else|unless|while|until|for|in|return|class|module|require|require_relative|begin|rescue|ensure|raise|yield|then|loop|next|break|self|nil|true|false|and|or|not)\\b", name: "keyword.control.ruby" },
  { match: "(?<![:\\w]):[A-Za-z_]\\w*[?!]?|\\b[a-z_]\\w*:(?=\\s)", name: "constant.other.symbol.ruby" },
  { match: "\\b[A-Z]\\w*\\b", name: "entity.name.type.ruby" },
  { match: "\\b\\d[\\d_]*(\\.\\d+)?\\b", name: "constant.numeric.ruby" },
  { match: "@{1,2}\\w+", name: "variable.other.readwrite.instance.ruby" },
  { match: "\\b([a-z_]\\w*[?!]?)(?=\\()", captures: { 1: { name: "entity.name.function.ruby" } } },
] };
const LANGS: Record<string, () => Promise<any>> = {
  bash: () => import("@shikijs/langs/bash"), python: () => import("@shikijs/langs/python"), typescript: () => import("@shikijs/langs/typescript"),
  tsx: () => import("@shikijs/langs/tsx"), javascript: () => import("@shikijs/langs/javascript"), json: () => import("@shikijs/langs/json"),
  sql: () => import("@shikijs/langs/sql"), yaml: () => import("@shikijs/langs/yaml"), toml: () => import("@shikijs/langs/toml"),
  diff: () => import("@shikijs/langs/diff"), css: () => import("@shikijs/langs/css"), html: () => import("@shikijs/langs/html"),
  dockerfile: () => import("@shikijs/langs/dockerfile"), ini: () => import("@shikijs/langs/ini"),
  go: () => import("@shikijs/langs/go"), ruby: async () => RUBY, php: () => import("@shikijs/langs/php"),
};
const ALIAS: Record<string, string> = { sh: "bash", shell: "bash", shellscript: "bash", zsh: "bash", console: "bash", py: "python", ts: "typescript", golang: "go", rb: "ruby", node: "javascript",
  js: "javascript", mjs: "javascript", jsx: "tsx", jsonc: "json", json5: "json", geojson: "json", ndjson: "json", yml: "yaml", docker: "dockerfile", env: "ini" };
const langOf = (name: string | null | undefined) => { const n = (name ?? "").toLowerCase(); const l = ALIAS[n] ?? n; return l in LANGS ? l : null; };

let core: Promise<HighlighterCore> | null = null;
const loaded = new Map<string, Promise<void>>();
const highlighter = () => (core ??= (async () => {
  const [{ createHighlighterCore }, { createJavaScriptRegexEngine }] = await Promise.all([import("shiki/core"), import("shiki/engine/javascript")]);
  return createHighlighterCore({ themes: [IA_LIGHT, IA_DARK], langs: [], engine: createJavaScriptRegexEngine() });
})());

/** Highlighted, sanitised HTML for code in a language (or plain text when we don't have its grammar). */
export async function highlight(code: string, lang: string | null): Promise<string> {
  const h = await highlighter();
  const l = langOf(lang);
  if (l && !loaded.has(l)) loaded.set(l, LANGS[l]().then((m) => h.loadLanguage(m.default ?? m)));
  if (l) await loaded.get(l);
  const html = h.codeToHtml(code, { lang: l ?? "text", themes: { light: "ia-light", dark: "ia-dark" }, defaultColor: false });
  const { sanitize } = await import("./markdown");
  return sanitize(html);
}

/** Give a plain <pre><code> block the site's code-block frame: a header with its language and a copy button, then
 * the highlighted code. Idempotent: a block is done once. */
export async function decorate(pre: HTMLPreElement) {
  if (pre.dataset.highlighted) return;
  pre.dataset.highlighted = "1";
  const code = pre.querySelector("code") ?? pre;
  const text = code.textContent ?? "";
  const named = [...code.classList, ...pre.classList].find((c) => c.startsWith("language-"))?.slice(9) ?? pre.dataset.lang ?? null;
  const lang = named ?? (/^\s*[[{]/.test(text) && (() => { try { JSON.parse(text); return true; } catch { return false; } })() ? "json" : null);
  if (named === "mermaid") { await import("./diagram").then((d) => d.drawDiagram(pre, text)); return; }   // drawn, source kept beneath
  const html = await highlight(text.replace(/\n$/, ""), lang);
  const frame = document.createElement("div");
  frame.className = "code-block not-prose my-4 overflow-hidden rounded-xl border bg-surface/60";
  const head = document.createElement("div");
  head.className = "flex items-center gap-2 border-b px-3 py-1.5 text-[11px] font-medium text-muted";
  const name = document.createElement("span"); name.className = "font-mono"; name.textContent = named ?? (lang ?? "text");
  const copy = document.createElement("button");
  copy.type = "button"; copy.className = "ml-auto rounded-full px-2 py-0.5 font-semibold hover:bg-surface"; copy.textContent = "Copy";
  copy.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(text); copy.textContent = "Copied"; } catch { copy.textContent = "Select and copy"; }
    setTimeout(() => (copy.textContent = "Copy"), 2000);
  });
  head.append(name, copy);
  const body = document.createElement("div");
  body.className = "overflow-x-auto p-3 text-xs leading-relaxed";
  body.innerHTML = html;
  (body.firstElementChild as HTMLElement | null)?.setAttribute("data-highlighted", "1");
  frame.append(head, body);
  pre.replaceWith(frame);
}
