import { omit, For } from "solid-js";
import type { JSX } from "@solidjs/web";
import { cn } from "~/lib/utils";

/** One look for every form field (design system: 12px corners, a 3:1 edge, the atlas focus ring from index.css). */
const field = "h-10 w-full rounded-xl border border-muted-foreground/40 bg-card px-3.5 text-sm transition focus:border-primary";
export function Input(props: JSX.InputHTMLAttributes<HTMLInputElement>) {
  const l = props; const rest = omit(props, "class");
  return <input class={cn(field, l.class)} {...rest} />;
}
type Option = { value: string; label: string };
export function Select(props: { label?: string; value: string; options: Option[]; placeholder?: string; onChange: (v: string) => void; class?: string }) {
  return (
    <label class={cn("flex min-w-0 flex-col gap-1", props.class)}>
      {props.label && <span class="px-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{props.label}</span>}
      <select class={cn(field, "appearance-none bg-[length:12px] bg-[right_12px_center] bg-no-repeat pr-8",
        props.value && "border-primary/40 text-primary")}
        style={{ "background-image": "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12'%3E%3Cpath d='M3 4.5 6 7.5 9 4.5' fill='none' stroke='%23999' stroke-width='1.5'/%3E%3C/svg%3E\")" }}
        value={props.value} onChange={(e) => props.onChange(e.currentTarget.value)}>
        <option value="">{props.placeholder ?? "All"}</option>
        <For each={props.options}>{(o) => <option value={o.value}>{o.label}</option>}</For>
      </select>
    </label>
  );
}

export function Textarea(props: JSX.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const l = props; const rest = omit(props, "class");
  return <textarea class={cn(field, "h-auto py-2.5 leading-relaxed", l.class)} {...rest} />;
}
/** A labelled field with optional help and an error, the same in every form. */
export function Field(props: { id: string; label: string; help?: JSX.Element; error?: string; required?: boolean; children: JSX.Element; class?: string }) {
  return (
    <div class={cn("space-y-1.5", props.class)}>
      <label for={props.id} class="block text-sm font-medium">{props.label}{props.required ? <span class="text-bad" aria-hidden="true"> *</span> : null}</label>
      {props.children}
      {props.help ? <p id={`${props.id}-help`} class="text-xs text-muted-foreground">{props.help}</p> : null}
      {props.error ? <p class="text-xs text-bad" role="alert">{props.error}</p> : null}
    </div>
  );
}
