/**
 * Code in the platform docs: highlighted with Shiki, loaded only when a code block first appears, with just the four
 * grammars the docs use and the JavaScript regex engine (no WebAssembly). HTTP shows as plain text: its grammar pulls in
 * half a megabyte of others. Light and dark come from one render, and every block has a copy button. Until the
 * highlighter arrives the code shows plain, so nothing jumps or waits.
 */
import { createEffect, createSignal, For, Show } from "solid-js";
import { Check, Copy } from "@lucide/solid";
import { cn } from "~/lib/utils";

export type Lang = "bash" | "python" | "typescript" | "json" | "http";

let highlighter: Promise<any> | null = null;
const load = () => (highlighter ??= (async () => {
  const [{ createHighlighterCore }, { createJavaScriptRegexEngine }] = await Promise.all([import("shiki/core"), import("shiki/engine/javascript")]);
  return createHighlighterCore({
    themes: [import("@shikijs/themes/github-light"), import("@shikijs/themes/github-dark")],
    langs: [import("@shikijs/langs/bash"), import("@shikijs/langs/python"), import("@shikijs/langs/typescript"), import("@shikijs/langs/json")],
    engine: createJavaScriptRegexEngine(),
  });
})());

/** Copy text in one click, and say so. */
export function CopyButton(props: { text: string; label?: string; class?: string; testid?: string }) {
  const [done, setDone] = createSignal<"" | "ok" | "no">("");
  const copy = async () => {
    try { await navigator.clipboard.writeText(props.text); setDone("ok"); } catch { setDone("no"); }
    setTimeout(() => setDone(""), 2000);
  };
  return (
    <button type="button" onClick={copy} data-testid={props.testid}
      class={cn("inline-flex items-center gap-1.5 rounded-full border border-muted-foreground/40 bg-card px-3 py-1 text-xs font-semibold hover:bg-muted", props.class)}>
      <Show when={done() === "ok"} fallback={<Copy class="h-3.5 w-3.5" aria-hidden="true" />}><Check class="h-3.5 w-3.5 text-ok" aria-hidden="true" /></Show>
      {done() === "ok" ? "Copied" : done() === "no" ? "Select and copy" : (props.label ?? "Copy")}
      <span class="sr-only" role="status">{done() === "ok" ? "Copied to the clipboard" : ""}</span>
    </button>
  );
}

/** One highlighted block with a copy button and an optional title (a file name, or "Response"). */
export function Code(props: { code: string; lang: Lang; title?: string; class?: string }) {
  // the highlighted HTML for the code it was made from, so a stale render never shows over newer code
  const [out, setOut] = createSignal<{ code: string; lang: string; html: string } | null>(null);
  createEffect(() => [props.code, props.lang] as const, ([code, lang]) => {
    load().then((h) => setOut({ code, lang, html: h.codeToHtml(code, { lang: lang === "http" ? "text" : lang, themes: { light: "github-light", dark: "github-dark" }, defaultColor: false }) })).catch(() => null);
  });
  const html = () => { const o = out(); return o && o.code === props.code && o.lang === props.lang ? o.html : null; };
  return (
    <div class={cn("code-block group relative overflow-hidden rounded-xl border bg-muted/60", props.class)} data-testid="code">
      <div class="flex items-center gap-2 border-b px-3 py-1.5 text-[11px] font-medium text-muted-foreground">
        <span class="font-mono">{props.title ?? props.lang}</span>
        <CopyButton text={props.code} class="ml-auto border-transparent bg-transparent px-2" />
      </div>
      <Show when={html()} fallback={<pre class="overflow-x-auto p-3 text-xs leading-relaxed"><code>{props.code}</code></pre>}>
        <div class="overflow-x-auto p-3 text-xs leading-relaxed" innerHTML={html()!} />
      </Show>
    </div>
  );
}

/** The same example in several languages, one tab each; the choice is shared across the page. */
const [pref, setPref] = createSignal<string>("curl");
export function CodeTabs(props: { tabs: { id: string; label: string; lang: Lang; code: string }[]; title?: string }) {
  const cur = () => props.tabs.find((t) => t.id === pref()) ?? props.tabs[0];
  return (
    <div class="space-y-2">
      <div class="flex flex-wrap gap-1" role="tablist" aria-label={props.title ?? "Language"}>
        <For each={props.tabs}>{(t) => (
          <button type="button" role="tab" aria-selected={cur().id === t.id ? "true" : "false"} onClick={() => setPref(t.id)}
            class={cn("rounded-full px-3 py-1 text-xs ring-1", cur().id === t.id ? "bg-ice font-semibold text-primary ring-primary/40" : "ring-border hover:bg-muted")}>{t.label}</button>)}</For>
      </div>
      <Code code={cur().code} lang={cur().lang} title={props.title} />
    </div>
  );
}
