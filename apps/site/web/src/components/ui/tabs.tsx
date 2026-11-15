import { createSignal, For, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { cn } from "~/lib/utils";

/** solid-ui style segmented tabs (accessible tablist), native Solid 2 — no Kobalte dependency. */
export function Tabs(props: { items: { value: string; label: JSX.Element; content: () => JSX.Element }[]; value?: string; onChange?: (v: string) => void; class?: string }) {
  const [inner, setInner] = createSignal(props.value ?? props.items[0]?.value);
  const current = () => props.value ?? inner();
  const select = (v: string) => { setInner(v); props.onChange?.(v); };
  const onKey = (e: KeyboardEvent, i: number) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    const next = props.items[(i + d + props.items.length) % props.items.length];
    select(next.value);
    (e.currentTarget as HTMLElement).parentElement?.querySelectorAll<HTMLElement>("[role=tab]")[props.items.indexOf(next)]?.focus();
  };
  return (
    <div class={props.class}>
      <div role="tablist" class="relative mb-3 inline-flex rounded-full bg-muted p-1">
        <For each={props.items}>{(it, i) => (
          <button role="tab" aria-selected={current() === it.value ? "true" : "false"} tabindex={current() === it.value ? 0 : -1}
            class={cn("relative z-10 rounded-full px-3.5 py-1.5 text-xs font-medium text-muted-foreground transition",
              current() === it.value && "bg-card text-foreground shadow-sm")}
            onClick={() => select(it.value)} onKeyDown={(e) => onKey(e, i())}>{it.label}</button>
        )}</For>
      </div>
      <For each={props.items}>{(it) => <Show when={current() === it.value}><div role="tabpanel">{it.content()}</div></Show>}</For>
    </div>
  );
}
