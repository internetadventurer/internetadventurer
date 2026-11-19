/**
 * Choose who sees something: just you (the default), any of your circles in your order, and Public only while
 * federation is on. The line under it always says, in words, who that is.
 */
import { For, Show } from "solid-js";
import { describe, shareable, type Audience, type CircleRef } from "./audience";
import { pill } from "./people";

export function AudiencePicker(props: {
  circles: (CircleRef & { people?: number })[]; value: Audience; onChange: (a: Audience) => void; fedOn: boolean;
  legend?: string; remember?: boolean; onRemember?: (on: boolean) => void;
}) {
  const circles = () => shareable(props.circles);
  const has = (id: string) => props.value.circles.includes(id);
  const toggle = (id: string) => props.onChange({ ...props.value, circles: has(id) ? props.value.circles.filter((x) => x !== id) : [...props.value.circles, id] });
  const nobody = () => !props.value.circles.length && !(props.fedOn && props.value.public);
  return (
    <fieldset class="space-y-2">
      <legend class="mb-1 text-sm font-medium">{props.legend ?? "Who sees it"}</legend>
      <div class="flex flex-wrap gap-1.5">
        <button type="button" class={pill(nobody())} aria-pressed={nobody() ? "true" : "false"} onClick={() => props.onChange({ circles: [], public: false })}>Just you</button>
        <For each={circles()}>{(c) => <button type="button" class={pill(has(c.id))} aria-pressed={has(c.id) ? "true" : "false"} onClick={() => toggle(c.id)}>
          {c.name}<Show when={c.people != null}><span class="opacity-70"> · {c.people}</span></Show></button>}</For>
        <Show when={props.fedOn}>
          <button type="button" class={pill(props.value.public)} aria-pressed={props.value.public ? "true" : "false"}
            onClick={() => props.onChange({ ...props.value, public: !props.value.public })}>Public</button>
        </Show>
      </div>
      <p class="text-xs text-muted-foreground" data-testid="audience-summary">{describe(props.value, circles(), props.fedOn)}</p>
      <Show when={props.onRemember}>
        <label class="flex items-center gap-2 text-xs"><input type="checkbox" checked={props.remember} onChange={(e) => props.onRemember!(e.currentTarget.checked)} />
          Use this for my next check-ins too</label>
      </Show>
    </fieldset>
  );
}
