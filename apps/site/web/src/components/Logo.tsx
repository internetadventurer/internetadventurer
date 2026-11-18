import { Show } from "solid-js";
import { logo } from "~/lib/branding";

const BRAND = "Internet Adventurer";
const PRODUCT = "Open atlas";
export const AUTHOR = "Dustin Whittle";

/** IA compass mark: the "A" doubles as a compass needle with a aurora tip; a bearing ring with cardinal ticks sits behind. */
export function Logo(props: { class?: string; title?: string; plain?: boolean }) {
  const id = `ia-sun-${Math.random().toString(36).slice(2, 7)}`;
  return (
    <Show when={!logo()} fallback={<img src={logo()!} class={`object-contain ${props.class ?? ""}`} alt={props.title ?? `${BRAND} · ${PRODUCT}`} data-testid="logo-override" />}>
    <svg viewBox="0 0 40 40" class={props.class} role="img" aria-label={props.title ?? `${BRAND} · ${PRODUCT}`}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ACE1AF" /><stop offset="1" stop-color="#6FBF8A" /></linearGradient>
      </defs>
      <Show when={!props.plain}><rect width="40" height="40" rx="11" fill="#0B1F4D" /></Show>
      <circle cx="20" cy="20" r="13.5" fill="none" stroke="#A9CCFF" stroke-width="1.2" opacity=".6" />
      <path d="M20 4.5V7.5M20 32.5V35.5M4.5 20H7.5M32.5 20H35.5" stroke="#A9CCFF" stroke-width="1.2" stroke-linecap="round" opacity=".6" />
      <path d="M13 29.5V12" stroke="#fff" stroke-width="3.2" stroke-linecap="round" />
      <path d="M17.6 29.5L23.4 11L29.2 29.5" fill="none" stroke="#fff" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round" />
      <path d="M23.4 5.2L25.4 11L23.4 9.6L21.4 11Z" fill={`url(#${id})`} />
      <path d="M19.8 23.6H27" stroke={`url(#${id})`} stroke-width="2.4" stroke-linecap="round" />
    </svg>
    </Show>
  );
}

/** Mark + two-line wordmark. */
export function Wordmark(props: { class?: string; size?: "sm" | "md" }) {
  const sm = () => props.size === "sm";
  return (
    <span class={`flex items-center gap-2.5 ${props.class ?? ""}`}>
      <Logo class={sm() ? "h-8 w-8 shrink-0 rounded-[9px]" : "h-10 w-10 shrink-0 rounded-[11px] ring-1 ring-white/10"} />
      <span class="leading-[1.05]">
        <span class={`font-display block font-semibold tracking-tight ${sm() ? "text-[14px]" : "text-[16px]"}`}>{BRAND}</span>
        <span class="block text-[10px] font-semibold uppercase tracking-[0.2em] text-glow">{PRODUCT}</span>
      </span>
    </span>
  );
}
