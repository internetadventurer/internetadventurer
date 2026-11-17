/**
 * The "lost explorer" error scene, shared by the in-app 404 and error views (router.tsx) and the static 404.html and
 * 500.html (errorpage.tsx), so every error looks the same. Words come from lib/lost.ts. Motion is a few seconds long,
 * then rests (no pause control needed), and only runs for visitors who haven't asked for reduced motion (index.css).
 */
import type { JSX } from "@solidjs/web";
import { createSignal, For, Show } from "solid-js";
import { DESTINATIONS, type ErrorKind, SCENES, pickFact, usableRef } from "~/lib/lost";

/** True while the 404 scene is on screen, so the page head says so and asks search engines not to index it (Layout.tsx). */
export const [offMap, setOffMap] = createSignal(false);

type LinkFn = (p: { href: string; class: string; children: JSX.Element }) => JSX.Element;
const plainLink: LinkFn = (p) => <a href={p.href} class={p.class}>{p.children}</a>;

export function ErrorScene(props: {
  kind: ErrorKind;
  /** a technical one-liner under the story (HTTP status, code), for the curious */
  detail?: string;
  /** request reference to copy for support */
  reference?: string | null;
  /** a likely page for a mistyped address */
  suggestion?: string | null;
  /** the primary button; defaults to "Take me home" for a 404 and "Try again" (reload) otherwise */
  onRetry?: () => void;
  /** renders internal links: the router's Link in the app, a plain <a> in the static pages */
  link?: LinkFn;
}) {
  const scene = () => SCENES[props.kind];
  const L = (p: Parameters<LinkFn>[0]) => (props.link ?? plainLink)(p);
  const ref = () => usableRef(props.reference);
  const fact = pickFact();
  const lost = () => props.kind === "not-found";
  const btn = "inline-flex min-h-11 items-center justify-center rounded-full px-5 py-2 text-sm font-semibold transition-colors";
  return (
    <section class="lost topo mx-3 my-6 max-w-2xl sm:mx-auto sm:my-16 sm:w-full overflow-hidden rounded-[28px] border bg-card p-6 text-center glow sm:p-10"
      data-kind={props.kind} aria-labelledby="lost-title">
      <Illustration kind={props.kind} />
      <p class="mt-4 text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">{scene().eyebrow}</p>
      <h1 id="lost-title" class="mt-2 text-balance text-3xl font-bold tracking-tight sm:text-4xl">
        <span class="vibrant-text">{scene().title}</span>
      </h1>
      <p class="mx-auto mt-3 max-w-md text-pretty text-muted-foreground">{scene().body}</p>
      <Show when={props.suggestion}>
        {(s) => <p class="mt-4 text-sm" data-testid="did-you-mean">Did you mean <L href={s()} class="font-semibold text-primary underline underline-offset-4">{s()}</L>?</p>}
      </Show>
      <Show when={props.detail}>
        <p class="mx-auto mt-3 max-w-md break-words font-mono text-xs text-muted-foreground" data-testid="route-error">{props.detail}</p>
      </Show>

      <div class="mt-6 flex flex-wrap items-center justify-center gap-3">
        <Show when={lost()} fallback={
          <button type="button" class={`${btn} vibrant text-white dark:text-[var(--night)]`} onClick={() => (props.onRetry ? props.onRetry() : location.reload())}>
            {props.kind === "update" ? "Reload" : "Try again"}
          </button>}>
          <L href="/" class={`${btn} vibrant text-white dark:text-[var(--night)]`}>Take me home</L>
        </Show>
        <Show when={!lost()}>
          <L href="/" class={`${btn} border bg-card hover:bg-muted`}>Back to home base</L>
        </Show>
      </div>

      <Show when={lost()}>
        <nav aria-label="Places to go instead" class="mt-8 text-left">
          <h2 class="text-center text-sm font-semibold text-muted-foreground">Or set off somewhere new</h2>
          <ul class="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <For each={DESTINATIONS}>{(d) => (
              <li><L href={d.to} class="lost-dest block h-full rounded-xl border bg-card p-3 hover:border-primary hover:bg-muted">
                <span class="block text-sm font-semibold">{d.label}</span>
                <span class="mt-0.5 block text-xs text-muted-foreground">{d.hint}</span>
              </L></li>
            )}</For>
          </ul>
        </nav>
      </Show>

      {/* not an <aside>: every aside carries the sidebar's view-transition name (index.css), and two would abort transitions */}
      <p class="mx-auto mt-8 max-w-md rounded-xl bg-muted px-4 py-3 text-left text-sm">
        <span class="font-semibold">Field note:</span> <span data-testid="fact">{fact}</span>
      </p>

      <Show when={ref()}>{(r) => <Reference value={r()} />}</Show>
    </section>
  );
}

/** The request reference with a copy button; the bubble beside it is both the visible feedback and the live region. */
let lastMessage = "";
function Reference(props: { value: string }) {
  let tip!: HTMLSpanElement, button!: HTMLButtonElement, timer: ReturnType<typeof setTimeout> | undefined;
  const report = (ok: boolean) => {
    clearTimeout(timer);
    button.removeAttribute("data-copied"); button.removeAttribute("data-failed");
    let message = ok ? "Copied" : "Copy failed";
    if (message === lastMessage) message += " ";   // VoiceOver skips a repeat of the same text
    lastMessage = message;
    tip.textContent = "";
    void button.offsetWidth;                             // restart the CSS animation
    button.setAttribute(ok ? "data-copied" : "data-failed", "");
    requestAnimationFrame(() => (tip.textContent = message));
    timer = setTimeout(() => { button.removeAttribute("data-copied"); button.removeAttribute("data-failed"); tip.textContent = ""; }, 2000);
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(props.value); report(true); } catch { report(false); }
  };
  return (
    <div class="mt-5 flex items-center justify-center gap-2 text-xs text-muted-foreground">
      <span>Reference</span>
      <code class="rounded bg-muted px-2 py-1 font-mono text-foreground" data-testid="error-ref">{props.value}</code>
      <span class="lost-copy relative inline-flex">
        <button ref={button} type="button" aria-label="Copy error reference" onClick={copy}
          class="lost-copy-button inline-flex min-h-6 min-w-6 items-center justify-center rounded-md border bg-card p-1 hover:bg-muted">
          <svg class="i-copy" aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" />
          </svg>
          <svg class="i-check" aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M5 12l5 5L20 7" />
          </svg>
        </button>
        <span ref={tip} class="lost-tip" role="status" />
      </span>
    </div>
  );
}

/** A folded map with a dashed trail: a compass that spins and settles (404), or a storm cloud over the trail (errors). */
function Illustration(props: { kind: ErrorKind }) {
  const stormy = () => props.kind !== "not-found";
  return (
    <svg class="lost-art mx-auto h-36 w-auto sm:h-44" viewBox="0 0 240 160" role="img"
      aria-label={stormy() ? "A storm cloud over a folded map" : "A compass spinning over a folded map"}>
      {/* the map: three folded panels */}
      <g class="lost-map">
        <path d="M30 40 L90 28 L90 132 L30 144 Z" fill="var(--ice)" stroke="var(--sky)" stroke-width="2" />
        <path d="M90 28 L150 40 L150 144 L90 132 Z" fill="var(--muted)" stroke="var(--sky)" stroke-width="2" />
        <path d="M150 40 L210 28 L210 132 L150 144 Z" fill="var(--ice)" stroke="var(--sky)" stroke-width="2" />
        <path class="lost-trail" d="M48 120 C70 100 80 112 100 92 S130 70 150 84 S182 96 188 64" fill="none" stroke="var(--primary)"
          stroke-width="3" stroke-linecap="round" stroke-dasharray="2 8" />
        <circle cx="48" cy="120" r="5" fill="var(--glow)" />
      </g>
      <Show when={!stormy()} fallback={
        <g class="lost-storm">
          <g class="lost-cloud">
            <path d="M150 58 a18 18 0 0 1 4-35 a24 24 0 0 1 44 6 a15 15 0 0 1 2 29 Z" fill="var(--muted-foreground)" opacity=".9" />
            <path class="lost-bolt" d="M178 58 L170 76 L178 76 L172 94" fill="none" stroke="var(--warn)" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" />
          </g>
          <g class="lost-rain" stroke="var(--cyan)" stroke-width="2" stroke-linecap="round">
            <path d="M156 66 l-3 8" /><path d="M196 66 l-3 8" /><path d="M186 74 l-3 8" /><path d="M162 80 l-3 8" />
          </g>
        </g>}>
        <g class="lost-compass" transform="translate(188 58)">
          <circle r="24" fill="var(--card)" stroke="var(--primary)" stroke-width="3" />
          <circle r="18" fill="none" stroke="var(--border)" stroke-width="1.5" />
          <text y="-10" text-anchor="middle" font-size="8" font-weight="700" fill="var(--primary)">N</text>
          <g class="lost-needle">
            <path d="M0 -15 L5 0 L0 3 L-5 0 Z" fill="var(--bad)" />
            <path d="M0 15 L5 0 L0 -3 L-5 0 Z" fill="var(--muted-foreground)" />
            <circle r="2.5" fill="var(--foreground)" />
          </g>
          <text class="lost-q" x="22" y="-18" font-size="16" font-weight="800" fill="var(--glow)">?</text>
        </g>
      </Show>
    </svg>
  );
}
