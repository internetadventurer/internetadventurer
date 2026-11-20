/**
 * Code blocks Solid renders (the developer docs, the dashboard, case studies): highlighted by lib/highlight.ts in the
 * site's own colours, with a copy button and, for examples in several languages, tabs. HTTP shows as plain text (its
 * grammar pulls in half a megabyte of others). Until the highlighter arrives the code shows plain, so nothing jumps.
 */
import { createEffect, createSignal, For, Show } from "solid-js";
import { Check, Copy } from "@lucide/solid";
import { cn } from "~/lib/utils";

export type Lang = "bash" | "python" | "typescript" | "javascript" | "php" | "go" | "ruby" | "json" | "http";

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
export function Code(props: { code: string; lang: Lang; title?: string; class?: string; tone?: "dark" }) {
  // the highlighted HTML for the code it was made from, so a stale render never shows over newer code
  const [out, setOut] = createSignal<{ code: string; lang: string; html: string } | null>(null);
  createEffect(() => [props.code, props.lang] as const, ([code, lang]) => {
    import("~/lib/highlight").then((h) => h.highlight(code, lang === "http" ? null : lang)).then((html) => setOut({ code, lang, html })).catch(() => null);
  });
  const html = () => { const o = out(); return o && o.code === props.code && o.lang === props.lang ? o.html : null; };
  return (
    <div class={cn("code-block group relative overflow-hidden rounded-xl border", props.tone === "dark" ? "code-dark border-white/10 bg-night text-white" : "bg-muted/60", props.class)} data-testid="code">
      <div class={cn("flex items-center gap-2 border-b px-3 py-1.5 text-[11px] font-medium", props.tone === "dark" ? "border-white/10 text-white/70" : "text-muted-foreground")}>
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
export function CodeTabs(props: { tabs: { id: string; label: string; lang: Lang; code: string }[]; title?: string; tone?: "dark" }) {
  const cur = () => props.tabs.find((t) => t.id === pref()) ?? props.tabs[0];
  return (
    <div class={props.tone === "dark" ? "space-y-2 rounded-xl bg-night p-2" : "space-y-2"}>
      <div class="flex flex-wrap gap-1" role="tablist" aria-label={props.title ?? "Language"}>
        <For each={props.tabs}>{(t) => (
          <button type="button" role="tab" aria-selected={cur().id === t.id ? "true" : "false"} onClick={() => setPref(t.id)}
            class={cn("rounded-full px-3 py-1 text-xs ring-1", props.tone === "dark"
              ? (cur().id === t.id ? "bg-white font-semibold text-night ring-white" : "text-white/80 ring-white/20 hover:bg-white/10")
              : (cur().id === t.id ? "bg-ice font-semibold text-primary ring-primary/40" : "ring-border hover:bg-muted"))}>{t.label}</button>)}</For>
      </div>
      <Code code={cur().code} lang={cur().lang} title={props.title} tone={props.tone} />
    </div>
  );
}
