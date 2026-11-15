import { omit } from "solid-js";
import type { JSX } from "@solidjs/web";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "~/lib/utils";

const badge = cva("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium", {
  variants: {
    variant: {
      default: "bg-primary/10 text-primary",
      accent: "bg-accent/10 text-accent",
      ok: "bg-ok-soft text-ok-fg",
      blue: "bg-ice text-primary",
      warn: "bg-warn/15 text-warn",
      bad: "bg-bad/12 text-bad",
      outline: "border text-muted-foreground",
    },
  },
  defaultVariants: { variant: "default" },
});
export function Badge(props: JSX.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badge>) {
  const l = props; const rest = omit(props, "variant", "class");
  return <span class={cn(badge({ variant: l.variant }), l.class)} {...rest} />;
}
