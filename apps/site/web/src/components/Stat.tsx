import { Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { cn } from "~/lib/utils";
export function Stat(props: { label: string; value: JSX.Element; hint?: JSX.Element; big?: boolean; class?: string; icon?: JSX.Element }) {
  return (
    <div class={cn("rounded-xl border bg-card p-4 glow", props.class)}>
      <div class="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{props.icon}{props.label}</div>
      <div class={cn("mt-1.5 font-semibold tracking-tight tabular-nums", props.big ? "vibrant-text text-3xl xl:text-4xl" : "text-2xl")}>{props.value}</div>
      <Show when={props.hint}><div class="mt-1 text-xs text-muted-foreground">{props.hint}</div></Show>
    </div>
  );
}
export function PageHeader(props: { title: JSX.Element; subtitle?: JSX.Element; actions?: JSX.Element; crumbs?: JSX.Element }) {
  return (
    <div class="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        {props.crumbs}
        <h1 class="text-3xl font-bold tracking-tight">{props.title}</h1>
        <Show when={props.subtitle}><p class="mt-1 text-sm text-muted-foreground">{props.subtitle}</p></Show>
      </div>
      <div class="flex flex-wrap items-center gap-2">{props.actions}</div>
    </div>
  );
}
