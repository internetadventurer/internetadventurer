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
