import { Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { cn } from "~/lib/utils";
import { useLocation } from "@tanstack/solid-router";
import { SECTION_LABEL, sectionOf } from "~/lib/sections";
export function Stat(props: { label: string; value: JSX.Element; hint?: JSX.Element; big?: boolean; class?: string; icon?: JSX.Element }) {
  return (
    <div class={cn("stat-tile relative overflow-hidden rounded-xl border bg-card p-4 glow", props.class)}>
      <span class="sec-bar absolute inset-x-0 top-0 h-1" aria-hidden="true" />
      <div class="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{props.icon}{props.label}</div>
      <div class={cn("stat-value mt-1.5 font-display font-semibold tabular-nums", props.big ? "text-4xl xl:text-5xl" : "text-3xl")}>{props.value}</div>
      <Show when={props.hint}><div class="mt-1 text-xs text-muted-foreground">{props.hint}</div></Show>
    </div>
  );
}

/** Every page opens with a travel-poster header in its section's colours. */
export function PageHeader(props: { title: JSX.Element; subtitle?: JSX.Element; actions?: JSX.Element; crumbs?: JSX.Element; eyebrow?: string }) {
  const loc = useLocation();
  const sectionName = () => SECTION_LABEL[sectionOf(loc().pathname)];
  return (
    <header class="poster mb-6 rounded-[28px] px-6 py-7 md:px-8 md:py-9">
      <div class="flex flex-wrap items-end justify-between gap-5">
        <div class="min-w-0 flex-[1_1_20rem]">
          <div class="mb-3 flex flex-wrap items-center gap-2 text-white/70 [&_a]:text-white/80">{props.crumbs ?? <span class="stamp">{props.eyebrow ?? sectionName()}</span>}</div>
          <h1 class="font-display text-4xl font-semibold leading-[1.05] md:text-5xl">{props.title}</h1>
          <Show when={props.subtitle}><p class="mt-3 text-[15px] leading-relaxed text-white/75">{props.subtitle}</p></Show>
        </div>
        <Show when={props.actions}><div class="poster-actions flex flex-wrap items-center gap-2">{props.actions}</div></Show>
      </div>
    </header>
  );
}
