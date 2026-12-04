import { cn } from "~/lib/utils";
export const Skeleton = (p: { class?: string }) => <div class={cn("animate-pulse rounded-xl bg-surface", p.class)} />;
