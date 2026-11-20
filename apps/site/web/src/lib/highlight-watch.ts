/**
 * Watches the page for code blocks rendered from Markdown (docs, content pages, journeys) or marked with
 * data-highlight, and highlights each once it scrolls near the screen. Tiny on its own: the highlighter
 * (lib/highlight.ts) loads only when the first block appears. Blocks Solid renders itself use <Code> instead.
 */
const SELECTOR = ".md-content pre:not([data-highlighted]), pre[data-highlight]:not([data-highlighted])";

export function watchCode() {
  if (typeof document === "undefined" || typeof IntersectionObserver === "undefined") return;
  const near = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) { near.unobserve(e.target); void import("./highlight").then((m) => m.decorate(e.target as HTMLPreElement)); }
  }, { rootMargin: "400px" });
  const seen = new WeakSet<Element>();
  const scan = () => document.querySelectorAll(SELECTOR).forEach((pre) => { if (!seen.has(pre)) { seen.add(pre); near.observe(pre); } });
  let queued = false;
  new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; scan(); }); } })
    .observe(document.body, { childList: true, subtree: true });
  scan();
}
