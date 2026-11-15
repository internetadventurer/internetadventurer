/**
 * "Take me to what changed": wrap the part of a page that a click updates (a detail table, a drill-down, a leaderboard).
 * When `on` changes (never on first render), the area scrolls into view if it isn't already mostly visible, and
 * flashes a soft highlight so the eye lands on it. Respects reduced motion (no smooth scroll, a static outline).
 */
import { createEffect } from "solid-js";
import type { JSX } from "@solidjs/web";

function reveal(el: HTMLElement | undefined, opts: { scroll?: boolean } = {}) {
  if (!el) return;
  const r = el.getBoundingClientRect(), vh = window.innerHeight || 800;
  const seen = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0)) / Math.max(1, Math.min(r.height, vh));
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (opts.scroll !== false && (seen < 0.6 || r.top < 0 || r.top > vh * 0.7))
    el.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
  el.classList.remove("revealed"); void el.offsetWidth; el.classList.add("revealed");   // restart the flash
  setTimeout(() => el.classList.remove("revealed"), 1600);
}

export function Reveal(props: { on: unknown; class?: string; children: JSX.Element; testid?: string }) {
  let el!: HTMLDivElement;
  let first = true;
  createEffect(() => JSON.stringify(props.on ?? null), () => {
    if (first) { first = false; return; }
    requestAnimationFrame(() => requestAnimationFrame(() => reveal(el)));   // after the new rows have rendered
  });
  return <div ref={el} class={`reveal-target scroll-mt-20 ${props.class ?? ""}`} data-testid={props.testid}>{props.children}</div>;
}

/** After a navigation: wait for `selector` to exist (the route update and its view transition), then reveal it. */
export function revealSoon(selector: string, delay = 120) {
  let tries = 0;
  const go = () => { const el = document.querySelector<HTMLElement>(selector); if (el) reveal(el); else if (++tries < 40) setTimeout(go, 50); };
  setTimeout(go, delay);
}
