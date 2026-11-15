import { Errored } from "solid-js";
import type { JSX } from "@solidjs/web";

/** One part of a page that can fail on its own: an error shows a small note with Retry, and the rest of the page stays up. */
export function Safe(props: { children: JSX.Element; label?: string }) {
  return (
    <Errored fallback={(err, reset) => (
      <div role="alert" class="my-4 rounded-2xl border border-dashed p-4 text-sm text-muted-foreground" data-testid="safe-fallback">
        {props.label ?? "This part"} couldn't load right now{String((err() as any)?.message ?? "").startsWith("5") ? " (the server is busy)" : ""}.
        <button class="ml-2 underline" onClick={reset}>Try again</button>
      </div>)}>
      {props.children}
    </Errored>
  );
}
