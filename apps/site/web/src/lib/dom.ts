/**
 * Run fn once `el` is attached to the live document. Solid can run onSettled while nodes cloned from a
 * <template> are still detached (ownerDocument without a window) — Chart.js / MapLibre crash on those.
 */
export function whenConnected(el: Element, fn: () => void, maxFrames = 600) {
  let frames = 0;
  let cancelled = false;
  const tick = () => {
    if (cancelled) return;
    if (el.isConnected && el.ownerDocument?.defaultView) fn();
    else if (frames++ < maxFrames) requestAnimationFrame(tick);
  };
  tick();
  return () => { cancelled = true; };
}

/**
 * Run `fn` once `el` is attached and within `margin` of the viewport, like an image's loading="lazy": a map below the
 * fold doesn't download its ~1.5 MB library until the visitor scrolls toward it. Returns a cancel function.
 */
export function whenNearView(el: Element, fn: () => void, margin = "300px 0px") {
  let io: IntersectionObserver | undefined;
  const stopAttach = whenConnected(el, () => {
    if (typeof IntersectionObserver === "undefined") return fn();
    io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { io!.disconnect(); fn(); }
    }, { rootMargin: margin });
    io.observe(el);
  });
  return () => { stopAttach(); io?.disconnect(); };
}
