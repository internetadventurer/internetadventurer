/**
 * A page whose text the administrator can replace in Admin › Content: shows the Markdown override when there is one
 * (rendered and sanitised by lib/markdown, loaded only then), else the built-in content. It waits briefly for the
 * answer (cached at the CDN) rather than flash the built-in text first, and shows the built-in page if it can't tell.
 */
import type { JSX } from "@solidjs/web";
import { createContext, createSignal, Match, onSettled, Switch, useContext } from "solid-js";

/** True where only the built-in content should show (Admin › Content reads it to start an override from). */
export const BuiltinOnly = createContext(false);

export function Overridable(props: { page: string; children: JSX.Element; class?: string }) {
  const builtin = useContext(BuiltinOnly);
  const [html, setHtml] = createSignal<string | null | undefined>(builtin ? null : undefined);   // undefined: still asking; null: built-in
  onSettled(() => {
    if (builtin) return;
    let done = false;
    const timer = setTimeout(() => { if (!done) setHtml(null); }, 1500);
    fetch(`/api/v1/public/content/page/${encodeURIComponent(props.page)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then(async (d) => {
        if (!d?.markdown) { done = true; setHtml(null); return; }
        const { render } = await import("~/lib/markdown");
        done = true; setHtml(render(d.markdown));
      })
      .catch(() => { done = true; setHtml(null); });
    return () => clearTimeout(timer);
  });
  return (
    <Switch>
      <Match when={html() === undefined}><div class="min-h-[60vh]" aria-busy="true" /></Match>
      <Match when={html()}>{(h) => <div class={`md-content ${props.class ?? ""}`} data-content-override={props.page} innerHTML={h()} />}</Match>
      <Match when={html() === null}><div class={props.class} data-content-body={props.page}>{props.children}</div></Match>
    </Switch>
  );
}
