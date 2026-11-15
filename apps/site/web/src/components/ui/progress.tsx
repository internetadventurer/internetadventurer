import { cn } from "~/lib/utils";
export function Progress(props: { value: number; class?: string; tone?: "vibrant" | "ok"; "aria-label"?: string }) {
  return (
    <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(props.value)} aria-label={props["aria-label"]}
      class={cn("h-1.5 w-full overflow-hidden rounded-full bg-muted", props.class)}>
      <div class={cn("h-full rounded-full transition-[width] duration-700", props.tone === "vibrant" ? "vibrant" : "done")}
        style={{ width: `${Math.max(0, Math.min(100, props.value))}%` }} />
    </div>
  );
}
