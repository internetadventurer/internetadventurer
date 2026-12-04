import { omit } from "solid-js";
import type { JSX } from "@solidjs/web";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "~/lib/utils";

const badge = cva("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium", {
  variants: {
    variant: {
      default: "bg-action/10 text-sky-ink",
      accent: "bg-ink/10 text-ink",
      ok: "bg-sea-soft text-sea-ink",
      blue: "bg-sky-soft text-sky-ink",
      warn: "bg-warning/15 text-warning",
      bad: "bg-danger/12 text-danger",
      outline: "border text-muted",
    },
  },
  defaultVariants: { variant: "default" },
});
export function Badge(props: JSX.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badge>) {
  const l = props; const rest = omit(props, "variant", "class");
  return <span class={cn(badge({ variant: l.variant }), l.class)} {...rest} />;
}
