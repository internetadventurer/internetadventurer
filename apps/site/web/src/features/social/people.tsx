/** The small pieces every social page shares: a person's avatar and name, a toggle pill, and a button that asks twice. */
import { createSignal, Show } from "solid-js";
import { Button } from "~/components/ui/button";

export const pill = (on: boolean) =>
  `rounded-full px-2.5 py-1 text-xs ring-1 transition ${on ? "bg-primary text-primary-foreground ring-primary" : "ring-border hover:bg-muted"}`;

export function Avatar(p: { who: { name?: string | null; photo?: string | null } | null | undefined }) {
  return <span class="inline-flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-xs font-semibold">
    <Show when={p.who?.photo} fallback={(p.who?.name ?? "?").slice(0, 1)}><img src={p.who!.photo!} alt="" class="h-full w-full object-cover" /></Show></span>;
}

/** A member (@name) or someone on another server (@name@server, shown in full so it's clear where they are). */
export function PersonName(p: { who: { name?: string | null; handle?: string | null } | null | undefined; remote?: boolean }) {
  return <span class="font-medium">{p.who?.name}<Show when={p.who?.handle}>
    <span class="ml-1 text-xs text-muted-foreground">{p.remote ? p.who!.handle : `@${p.who!.handle}`}</span></Show></span>;
}

/** A button that asks once more inline before doing something you can't take back (no browser dialogs). */
export function Sure(p: { label: string; sure: string; onDo: () => void; class?: string; aria?: string; children?: any }) {
  const [armed, setArmed] = createSignal(false);
  let t: ReturnType<typeof setTimeout> | undefined;
  return <Button type="button" size="sm" variant={armed() ? "destructive" : "ghost"} class={p.class} aria-label={armed() ? p.sure : p.aria ?? p.label}
    onClick={() => { clearTimeout(t); if (armed()) { setArmed(false); p.onDo(); } else { setArmed(true); t = setTimeout(() => setArmed(false), 5000); } }}
    onBlur={() => setArmed(false)}>{armed() ? p.sure : p.children ?? p.label}</Button>;
}

/** The page's outcome line: a polite status for what happened, an alert for what didn't. */
export function Outcome(p: { note: string; err: string }) {
  return <>
    <Show when={p.note}><p role="status" class="rounded-xl bg-muted px-3 py-2 text-sm">{p.note}</p></Show>
    <Show when={p.err}><p role="alert" class="rounded-xl bg-bad/10 px-3 py-2 text-sm text-bad">{p.err}</p></Show>
  </>;
}
