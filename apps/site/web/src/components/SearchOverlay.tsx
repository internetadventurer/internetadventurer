/**
 * Mission-control search: a search icon (or ⌘K / Ctrl+K / "/") lifts a blurred overlay over the app, and the
 * results spread out as columns of cards: pages, explorers, your places, your lists, landmarks. A native modal
 * <dialog> handles focus trapping, Esc, the back gesture and light dismiss; CSS (@starting-style) animates it in,
 * and closeTopLayer() lets the exit animate too in browsers that can't transition `display` out of the top layer.
 */
import { createEffect, createMemo, createSignal, For, onCleanup, onSettled, Show } from "solid-js";
import { useNavigate } from "@tanstack/solid-router";
import { Search, X } from "@lucide/solid";
import { get } from "~/lib/api";

type Hit = { kind: string; id: string; title: string; subtitle?: string | null; href: string };
const PAGES: Hit[] = [
  ["/", "Home", "Your atlas at a glance"], ["/explore", "Explore", "Every place on one map, visited and still to go"],
  ["/checkins", "Checkins", "Your whole checkin history, searchable"], ["/atlas", "Atlas", "Countries, states and cities you've been to"],
  ["/best", "Best of", "Your top-rated places by country and region"], ["/lists", "Lists", "Your saved and created lists"],
  ["/trips", "Trips", "Trips found in your history, with journals"], ["/story", "Your story", "Personality, stickers and milestones"],
  ["/year", "Year in review", "Wrapped for any year"], ["/passport", "Passport", "Stamps for every country"],
  ["/time-machine", "Time machine", "This day in your travels"], ["/wonders", "Wonders", "Landmark collections to tick off"],
  ["/journeys", "Journeys", "Your longest routes"], ["/habits", "Habits", "Favourite times, places and streaks"],
  ["/tastes", "Tastes", "What you love to eat and drink"], ["/friends", "Friends", "Who you travel with"],
  ["/bingo", "Bingo", "Travel bingo cards"], ["/games", "Games", "Daily guess, higher or lower, live races"],
  ["/community", "Community", "Leaderboards and the explorers' globe"], ["/labs", "Labs", "Ideas we're trying"],
  ["/features", "Features", "Everything the app does"], ["/use-cases", "Use cases", "What people use it for"],
  ["/built-with", "Built with", "How it's made and what it costs"], ["/open", "Open", "Philosophy, community, data, platform, source, federation"],
  ["/legal", "Legal & data flows", "Every API and dataset, and the terms behind each"], ["/data", "Data reference", "Sources, public API and data model"], ["/account", "Account", "Exports, offline copy, privacy"],
  ["/privacy-policy", "Privacy policy", ""], ["/terms-of-use", "Terms of use", ""],
].map(([href, title, subtitle]) => ({ kind: "page", id: href, title, subtitle, href }));
const GROUPS = [["page", "Pages"], ["place", "Your places"], ["explorer", "Explorers"], ["list", "Your lists"], ["landmark", "Landmarks"], ["world", "Anywhere in the world"]] as const;

/** Firefox can't transition `display` out of the top layer; detect it (see the modern-web-guidance probe). */
let canExit: boolean | undefined;
function supportsTopLayerExit() {
  if (canExit !== undefined) return canExit;
  if (!CSS.supports?.("overlay", "auto") || !CSS.supports?.("transition-behavior", "allow-discrete")) return (canExit = false);
  const p = document.createElement("div");
  p.style.cssText = "transition: display 1s allow-discrete !important; display: block;";
  document.body.appendChild(p); getComputedStyle(p).display; p.style.display = "none";
  canExit = getComputedStyle(p).display === "block"; p.remove();
  return canExit;
}
async function closeTopLayer(el: HTMLDialogElement) {
  if (!supportsTopLayerExit()) {
    el.setAttribute("data-closing", "");
    const a = el.getAnimations({ subtree: true });
    if (a.length) await Promise.race([Promise.allSettled(a.map((x) => x.finished)), new Promise((r) => setTimeout(r, 400))]);
    if (!el.hasAttribute("data-closing")) return;
    el.removeAttribute("data-closing");
  }
  el.close();
}

let opener: (() => void) | undefined;
const openSearch = () => opener?.();

/** The search icon; any number of them can open the one overlay. */
export function SearchButton(props: { class?: string; label?: boolean }) {
  return (
    <button type="button" onClick={openSearch} aria-label={props.label ? undefined : "Search"} aria-keyshortcuts="Meta+K Control+K" title="Search (⌘K)" data-testid="search-open"
      class={`inline-flex items-center gap-2 rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground ${props.label ? "w-full border bg-card px-3 py-2 text-sm" : "h-9 w-9 justify-center"} ${props.class ?? ""}`}>
      <Search class="h-[18px] w-[18px]" />
      <Show when={props.label}><span class="flex-1 text-left">Search</span><kbd class="rounded border px-1.5 text-[10px]">⌘K</kbd></Show>
    </button>);
}

export function SearchOverlay() {
  let dlg!: HTMLDialogElement, input!: HTMLInputElement;
  const nav = useNavigate();
  const [q, setQ] = createSignal(""), [dq, setDq] = createSignal(""), [sel, setSel] = createSignal(0);
  let t: ReturnType<typeof setTimeout> | undefined;
  const type = (v: string) => { setQ(v); setSel(0); clearTimeout(t); t = setTimeout(() => setDq(v.trim()), 160); };
  // a plain fetch, not a query: a disabled query would suspend the whole layout until the first search
  const [hits, setHits] = createSignal<Record<string, Hit[]>>({});
  const [busy, setBusy] = createSignal(false), [done, setDone] = createSignal(false);
  const cache = new Map<string, Record<string, Hit[]>>();   // this session only; Mapbox results are never kept (see below)
  let seq = 0;
  const run = async (term: string) => {
    if (term.length < 2) { setHits({}); setDone(false); return; }
    const mine = ++seq;
    if (cache.has(term)) { setHits(cache.get(term)!); setDone(true); return; }
    setBusy(true);
    try {
      const r = await get<{ hits: Record<string, Hit[]> }>("/api/v1/search", { q: term });
      if (!r.hits.world?.length) cache.set(term, r.hits);   // Mapbox's temporary results may not be cached
      if (mine === seq) { setHits(r.hits); setDone(true); }
    } catch { if (mine === seq) { setHits({}); setDone(true); } }
    finally { if (mine === seq) setBusy(false); }
  };
  createEffect(dq, (term) => { void run(term); });
  const pages = createMemo(() => {
    const s = q().trim().toLowerCase();
    return s ? PAGES.filter((p) => `${p.title} ${p.subtitle}`.toLowerCase().includes(s)).slice(0, 6) : PAGES.slice(0, 6);
  });
  const groups = createMemo(() => GROUPS.map(([k, label]) => ({ k, label, hits: k === "page" ? pages() : (dq().length >= 2 ? hits()[k] ?? [] : []) }))
    .filter((g) => g.hits.length));
  const flat = createMemo(() => groups().flatMap((g) => g.hits));
  const open = () => { if (dlg.open) return; dlg.showModal(); queueMicrotask(() => input.select()); };
  const close = () => closeTopLayer(dlg);
  const go = (h?: Hit) => {
    if (!h) return;
    close();
    if (/^https?:/.test(h.href)) window.open(h.href, "_blank", "noopener"); else nav({ to: h.href as any });
  };
  onSettled(() => {
    opener = open;
    const key = (e: KeyboardEvent) => {
      const typing = /input|textarea|select/i.test((e.target as HTMLElement)?.tagName ?? "") || (e.target as HTMLElement)?.isContentEditable;
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) { e.preventDefault(); open(); }
    };
    addEventListener("keydown", key);
    onCleanup(() => removeEventListener("keydown", key));
  });
  const onKey = (e: KeyboardEvent) => {
    const n = flat().length;
    if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => (s + 1) % Math.max(1, n)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => (s - 1 + Math.max(1, n)) % Math.max(1, n)); }
    else if (e.key === "Enter") { e.preventDefault(); go(flat()[sel()]); }
  };
  return (
    <>
      <dialog ref={dlg} class="mc-search" closedby="any" aria-label="Search" data-testid="search"
        onCancel={(e) => { e.preventDefault(); close(); }}
        onClick={(e) => { if (e.target === dlg) close(); }}>
        <div class="mc-panel">
          <div class="flex items-center gap-3 border-b px-5 py-4">
            <Search class="h-5 w-5 shrink-0 text-muted-foreground" />
            <input ref={input} value={q()} onInput={(e) => type(e.currentTarget.value)} onKeyDown={onKey} role="combobox" aria-expanded="true"
              aria-controls="mc-results" aria-activedescendant={flat()[sel()] ? `mc-${sel()}` : undefined} aria-label="Search places, explorers, lists and pages"
              placeholder="Search places, neighborhoods, explorers, lists…" class="min-w-0 flex-1 bg-transparent font-display text-xl outline-none placeholder:text-muted-foreground/60" />
            <Show when={busy()}><span class="mc-spin" aria-hidden="true" /></Show>
            <button type="button" class="rounded-full p-1.5 text-muted-foreground hover:bg-muted" aria-label="Close search" onClick={close}><X class="h-4 w-4" /></button>
          </div>
          <div id="mc-results" role="listbox" class="mc-grid">
            <For each={groups()}>{(g, gi) => (
              <section class="mc-col" style={{ "--g": gi() }} aria-label={g.label}>
                <h3 class="mb-2 px-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{g.label}</h3>
                <For each={g.hits}>{(h) => {
                  const idx = flat().indexOf(h);
                  return (
                    <a id={`mc-${idx}`} role="option" aria-selected={sel() === idx ? "true" : "false"} href={h.href} class="mc-card" style={{ "--i": idx }}
                      onMouseEnter={() => setSel(idx)} onClick={(e) => { e.preventDefault(); go(h); }}
                      {...(/^https?:/.test(h.href) ? { target: "_blank", rel: "noopener" } : {})}>
                      <div class="truncate text-sm font-medium">{h.title}</div>
                      <Show when={h.subtitle}><div class="truncate text-xs text-muted-foreground">{h.subtitle}</div></Show>
                    </a>);
                }}</For>
              </section>)}</For>
            <Show when={dq().length >= 2 && done() && !busy() && groups().length === 0}>
              <p class="col-span-full py-10 text-center text-sm text-muted-foreground">Nothing matches “{dq()}”. Try a neighborhood, a city or part of a name.</p>
            </Show>
          </div>
          <div class="flex items-center justify-between border-t px-5 py-2.5 text-[11px] text-muted-foreground">
            <span><kbd>↑</kbd> <kbd>↓</kbd> to move · <kbd>↵</kbd> to open · <kbd>esc</kbd> to close</span>
            <span>Neighborhoods and landmarks from OpenStreetMap, Overture and Foursquare Open Places · world search by Mapbox</span>
          </div>
        </div>
      </dialog>
    </>
  );
}
