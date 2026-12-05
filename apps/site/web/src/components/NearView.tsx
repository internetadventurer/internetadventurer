/**
 * @purpose Render a section only when it comes near the screen.
 * @why Below-the-fold sections (games, journeys, maps, big charts) then fetch their data and code only for people who
 *   scroll to them, so the first screen is quick. The placeholder keeps the page from jumping: give it the section's
 *   rough height. Uses lib/dom.ts whenNearView.
 */
import { createSignal, onCleanup, onSettled, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { whenNearView } from "~/lib/dom";

export function NearView(props: { children: JSX.Element; minHeight?: number; margin?: string; testid?: string }) {
  let el!: HTMLDivElement;
  const [near, setNear] = createSignal(false);
  onSettled(() => { const stop = whenNearView(el, () => setNear(true), props.margin ?? "600px 0px"); onCleanup(stop); });
  return (
    <div ref={el} data-testid={props.testid} style={near() ? undefined : { "min-height": `${props.minHeight ?? 240}px` }}>
      <Show when={near()}>{props.children}</Show>
    </div>
  );
}
