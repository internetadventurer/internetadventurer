import { omit, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { cn } from "~/lib/utils";

export function Card(props: JSX.HTMLAttributes<HTMLDivElement>) {
  const l = props; const rest = omit(props, "class");
  return <div class={cn("rounded-3xl border bg-card glow", l.class)} {...rest} />;
}
export function CardHeader(props: { title: JSX.Element; subtitle?: JSX.Element; action?: JSX.Element; class?: string }) {
  return (
    <div class={cn("flex items-start justify-between gap-3 px-5 pt-5", props.class)}>
      <div>
        <h3 class="text-[15px] font-semibold tracking-tight">{props.title}</h3>
        <Show when={props.subtitle}><p class="mt-0.5 text-xs text-muted-foreground">{props.subtitle}</p></Show>
      </div>
      {props.action}
    </div>
  );
}
export function CardContent(props: JSX.HTMLAttributes<HTMLDivElement>) {
  const l = props; const rest = omit(props, "class");
  return <div class={cn("p-5", l.class)} {...rest} />;
}
