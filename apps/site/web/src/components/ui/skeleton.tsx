import { cn } from "~/lib/utils";
export const Skeleton = (p: { class?: string }) => <div class={cn("animate-pulse rounded-xl bg-muted", p.class)} />;
