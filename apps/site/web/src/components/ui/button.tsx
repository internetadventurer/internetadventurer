import { omit } from "solid-js";
import type { JSX } from "@solidjs/web";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "~/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-[0.9375rem] font-bold transition-all disabled:pointer-events-none disabled:opacity-50 active:scale-[0.98]",
  {
    variants: {
      variant: {
        default: "bg-action text-on-action",
        secondary: "bg-surface text-ink hover:bg-line",
        outline: "border border-field-border bg-paper hover:bg-surface",
        ghost: "hover:bg-surface",
        destructive: "bg-danger text-on-action",
      },
      size: { default: "h-9 px-4", sm: "h-8 px-3 text-xs", lg: "h-11 px-6 text-base", icon: "h-9 w-9" },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

type Props = JSX.ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants>;
export function Button(props: Props) {
  const l = props; const rest = omit(props, "variant", "size", "class");
  return <button class={cn(buttonVariants({ variant: l.variant, size: l.size }), l.class)} {...rest} />;
}
type AProps = JSX.AnchorHTMLAttributes<HTMLAnchorElement> & VariantProps<typeof buttonVariants>;
export function ButtonLink(props: AProps) {
  const l = props; const rest = omit(props, "variant", "size", "class");
  return <a class={cn(buttonVariants({ variant: l.variant, size: l.size }), l.class)} {...rest} />;
}
