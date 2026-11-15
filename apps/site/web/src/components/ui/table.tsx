import { omit } from "solid-js";
import type { JSX } from "@solidjs/web";
import { cn } from "~/lib/utils";
export const Table = (p: JSX.HTMLAttributes<HTMLTableElement>) => { const l = p; const r = omit(p, "class"); return <table class={cn("w-full caption-bottom text-sm", l.class)} {...r} />; };
export const THead = (p: JSX.HTMLAttributes<HTMLTableSectionElement>) => <thead class="sticky top-0 z-10 bg-card/95 backdrop-blur" {...p} />;
export const TBody = (p: JSX.HTMLAttributes<HTMLTableSectionElement>) => <tbody {...p} />;
export const TR = (p: JSX.HTMLAttributes<HTMLTableRowElement>) => { const l = p; const r = omit(p, "class"); return <tr class={cn("border-b border-border/60 transition-colors hover:bg-muted/60", l.class)} {...r} />; };
export const TH = (p: JSX.ThHTMLAttributes<HTMLTableCellElement>) => { const l = p; const r = omit(p, "class"); return <th class={cn("h-9 px-3 text-left align-middle text-[11px] font-semibold uppercase tracking-wide text-muted-foreground", l.class)} {...r} />; };
export const TD = (p: JSX.TdHTMLAttributes<HTMLTableCellElement>) => { const l = p; const r = omit(p, "class"); return <td class={cn("px-3 py-2 align-middle", l.class)} {...r} />; };
