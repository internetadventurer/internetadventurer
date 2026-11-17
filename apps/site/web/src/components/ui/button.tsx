import { omit } from "solid-js";
import type { JSX } from "@solidjs/web";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "~/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 active:scale-[0.98]",
  {
    variants: {
      variant: {
        default: "vibrant text-primary-foreground shadow-md shadow-primary/25 hover:shadow-lg hover:shadow-primary/35 hover:brightness-105",
        secondary: "bg-muted text-foreground hover:bg-border",
        outline: "border bg-card hover:bg-muted",
        ghost: "hover:bg-muted",
        destructive: "bg-bad text-white hover:brightness-110",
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
