/**
 * @purpose The design system's Audience mark: a dot for "only me", then one ring per wider audience (circles, members, public).
 * @why Who sees something should read the same everywhere it's shown (profile parts, check-ins, the consent screen): the rings plus a word, never the rings alone.
 */
import { For, Show } from "solid-js";
import { cn } from "~/lib/utils";

const RINGS: Record<string, number> = { me: 0, circles: 1, members: 2, public: 3 };

export function AudienceRings(props: { audience: string; class?: string }) {
  const n = () => RINGS[props.audience] ?? 0;
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" class={cn("h-4 w-4 shrink-0", props.class)}>
      <circle cx="10" cy="10" r="2.2" fill="currentColor" />
      <For each={[4.6, 7, 9.2].slice(0, n())}>{(r) => <circle cx="10" cy="10" r={r} fill="none" stroke="currentColor" stroke-width="1.4" />}</For>
    </svg>
  );
}

/** The badge: rings, the audience's name and an optional muted note ("cities only"). */
export function Audience(props: { audience: string; label: string; note?: string; class?: string }) {
  return (
    <span class={cn("inline-flex h-7 items-center gap-1.5 rounded-full bg-ice pl-1.5 pr-3 text-[13px] font-semibold text-primary", props.class)}>
      <AudienceRings audience={props.audience} class="h-5 w-5" />{props.label}
      <Show when={props.note}><small class="text-[13px] font-normal text-muted-foreground">{props.note}</small></Show>
    </span>
  );
}
