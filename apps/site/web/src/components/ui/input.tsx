import { children as resolve, createEffect, omit, For } from "solid-js";
import type { JSX } from "@solidjs/web";
import { cn } from "~/lib/utils";

/** One look for every form field (design system: 12px corners, a 3:1 edge, the atlas focus ring from index.css). */
const field = "field w-full";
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
  return <textarea class={cn(field, l.class)} {...rest} />;
}
/** A labelled field with optional help and an error, the same in every form. */
/** A labelled control. The help and the error are tied to the control (aria-describedby, aria-invalid), so a screen
 * reader hears them with it, and the error starts with "Error:" for people who can't see its colour. */
export function Field(props: { id: string; label: string; help?: JSX.Element; error?: string; required?: boolean; children: JSX.Element; class?: string }) {
  const child = resolve(() => props.children);
  createEffect(() => [child(), props.help, props.error] as const, ([c, help, error]) => {
    const el = (Array.isArray(c) ? c : [c]).find((n): n is HTMLElement => n instanceof HTMLElement);
    if (!el) return;
    const target = el.matches("input, select, textarea") ? el : el.querySelector<HTMLElement>("input, select, textarea") ?? el;
    const ids = [help ? `${props.id}-help` : "", error ? `${props.id}-error` : ""].filter(Boolean).join(" ");
    if (ids) target.setAttribute("aria-describedby", ids); else target.removeAttribute("aria-describedby");
    if (error) target.setAttribute("aria-invalid", "true"); else target.removeAttribute("aria-invalid");
  });
  return (
    <div class={cn("space-y-1.5", props.class)}>
      <label for={props.id} class="block text-sm font-medium">{props.label}{props.required ? <span class="text-bad" aria-hidden="true"> *</span> : null}</label>
      {child()}
      {props.help ? <p id={`${props.id}-help`} class="text-xs text-muted-foreground">{props.help}</p> : null}
      {props.error ? <p id={`${props.id}-error`} class="text-xs text-bad" role="alert"><span class="sr-only">Error: </span>{props.error}</p> : null}
    </div>
  );
}
