/**
 * A new secret (a key, a client secret, a webhook signing secret), shown once in a modal dialog with a one-click copy and
 * a plain warning. The dialog can't be dismissed by accident: it closes only with "I've saved it", after a copy or a
 * second confirmation, because we keep only a hash of keys and client secrets and can't show them again.
 */
import { createEffect, createSignal, Show } from "solid-js";
import { TriangleAlert } from "@lucide/solid";
import { Button } from "~/components/ui/button";
import { CopyButton } from "./code";

export type Secret = { title: string; value: string; note?: string; again?: boolean };

export function SecretDialog(props: { secret: Secret | null; onClose: () => void }) {
  let ref!: HTMLDialogElement;
  const [copied, setCopied] = createSignal(false), [sure, setSure] = createSignal(false);
  createEffect(() => props.secret, (s) => {
    setCopied(false); setSure(false);
    if (s && !ref.open) ref.showModal(); else if (!s && ref.open) ref.close();
  });
  const close = () => { if (copied() || sure() || props.secret?.again) props.onClose(); else setSure(true); };
  return (
    <dialog ref={ref} class="secret-dialog w-[min(36rem,calc(100vw-2rem))] rounded-3xl border bg-paper p-0 text-ink shadow-(--shadow-lift) backdrop:bg-navy/60 backdrop:backdrop-blur-sm"
      aria-labelledby="secret-title" data-testid="secret-made" onCancel={(e) => { e.preventDefault(); close(); }}>
      <Show when={props.secret}>{(s) => (
        <div class="space-y-4 p-6">
          <h2 id="secret-title" class="font-display text-xl font-semibold">{s().title}</h2>
          <Show when={!s().again}>
            <p class="flex gap-2 rounded-xl bg-warning/10 p-3 text-sm text-warning" role="alert">
              <TriangleAlert class="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span><b>This is the only time you'll see it.</b> We keep a one-way hash, not the secret itself. Copy it into your password
                manager or your server's environment now; if you lose it, make a new one.</span></p>
          </Show>
          <div class="flex items-center gap-2 rounded-xl border bg-surface/60 p-3">
            <code class="min-w-0 flex-1 select-all break-all font-mono text-sm" data-testid="secret-value">{s().value}</code>
          </div>
          <Show when={s().note}><p class="text-sm text-muted">{s().note}</p></Show>
          <div class="flex flex-wrap items-center gap-2" onClick={(e) => { if ((e.target as HTMLElement).closest("[data-testid=secret-copy]")) setCopied(true); }}>
            <CopyButton text={s().value} label="Copy to clipboard" testid="secret-copy" class="h-10 px-5 text-sm" />
            <Button class="ml-auto h-10 px-5" variant={copied() || sure() || s().again ? "default" : "outline"} onClick={close} data-testid="secret-done">
              {copied() || s().again ? "I've saved it" : sure() ? "Close without copying" : "Done"}</Button>
          </div>
          <Show when={sure() && !copied()}><p class="text-xs text-danger" role="status">You haven't copied it. Close anyway? It can't be shown again.</p></Show>
        </div>)}</Show>
    </dialog>
  );
}
