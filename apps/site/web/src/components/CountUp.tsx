import { createSignal, onCleanup, onSettled } from "solid-js";

const full = new Intl.NumberFormat();
const short = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });

/** A number that counts up from 0 when it scrolls into view (instantly when the user prefers reduced motion). */
export function CountUp(props: { value: number; compact?: boolean; decimals?: number; duration?: number; suffix?: string }) {
  let el!: HTMLSpanElement;
  const [v, setV] = createSignal(0);
  let raf = 0;
  let io: IntersectionObserver | undefined;
  const format = (x: number) =>
    props.decimals ? x.toFixed(props.decimals) : props.compact && props.value >= 10_000 ? short.format(Math.round(x)) : full.format(Math.round(x));
  onSettled(() => {
    const target = props.value ?? 0;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) { setV(target); return; }
    io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io?.disconnect();
      const t0 = performance.now(), d = props.duration ?? 1400;
      const tick = (t: number) => {
        const k = Math.min(1, (t - t0) / d);
        setV(target * (1 - Math.pow(1 - k, 3)));
        if (k < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });
    io.observe(el);
  });
  onCleanup(() => { cancelAnimationFrame(raf); io?.disconnect(); });
  return <span ref={el} class="tabular-nums">{format(v())}{props.suffix ?? ""}</span>;
}
