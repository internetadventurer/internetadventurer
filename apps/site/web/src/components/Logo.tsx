import { Show } from "solid-js";
import { logo } from "~/lib/branding";

const BRAND = "Internet Adventurer";
const PRODUCT = "Open atlas";
export const AUTHOR = "Dustin Whittle";
/** The company that runs and sponsors the site, and holds the copyright until the foundation takes over (docs/governance.md). */
export const OPERATOR = "Whittle Labs, LLC";

/** The mark: a trail of dots leading to a pin, on the horizon gradient (indigo, violet, coral). `plain` drops the tile. */
export function Logo(props: { class?: string; title?: string; plain?: boolean }) {
  const id = `ia-horizon-${Math.random().toString(36).slice(2, 7)}`;
  return (
    <Show when={!logo()} fallback={<img src={logo()!} class={`object-contain ${props.class ?? ""}`} alt={props.title ?? `${BRAND} · ${PRODUCT}`} data-testid="logo-override" />}>
    <svg viewBox="0 0 64 64" class={props.class} role="img" aria-label={props.title ?? `${BRAND} · ${PRODUCT}`}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5B4BFF" /><stop offset=".55" stop-color="#C04BFF" /><stop offset="1" stop-color="#FF6A4D" /></linearGradient>
      </defs>
      <Show when={!props.plain}><rect width="64" height="64" rx="18" fill={`url(#${id})`} /></Show>
      <path d="M14 48c6 0 8-6 13-9s11-1 15-6 2-11 2-11" fill="none" stroke={props.plain ? `url(#${id})` : "#fff"} stroke-opacity=".55" stroke-width="3.2" stroke-linecap="round" stroke-dasharray="0.1 7" />
      <circle cx="14" cy="48" r="3.4" fill={props.plain ? `url(#${id})` : "#fff"} />
      <path d="M44 9.5c-6.1 0-11 4.8-11 10.8 0 7.6 9.4 15.1 10.1 15.7.5.4 1.3.4 1.8 0 .7-.6 10.1-8.1 10.1-15.7 0-6-4.9-10.8-11-10.8Z" fill={props.plain ? `url(#${id})` : "#fff"} />
      <circle cx="44" cy="20.3" r="4.2" fill={props.plain ? "#fff" : `url(#${id})`} />
    </svg>
    </Show>
  );
}

/** Mark + two-line wordmark. */
export function Wordmark(props: { class?: string; size?: "sm" | "md" }) {
  const sm = () => props.size === "sm";
  return (
    <span class={`flex items-center gap-2.5 ${props.class ?? ""}`}>
      <Logo class={sm() ? "h-8 w-8 shrink-0" : "h-10 w-10 shrink-0"} />
      <span class="leading-[1.05]">
        <span class={`font-display block font-semibold tracking-tight ${sm() ? "text-[14px]" : "text-[16px]"}`}>{BRAND}</span>
        <span class="text-horizon block text-[10px] font-bold uppercase tracking-[0.2em]">{PRODUCT}</span>
      </span>
    </span>
  );
}
