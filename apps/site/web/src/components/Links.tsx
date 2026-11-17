/** Consistent links: to third parties (new tab, marked as leaving the site), and from the site to the admin (administrators only). */
import { Link } from "@tanstack/solid-router";
import { ArrowUpRight, Settings2 } from "@lucide/solid";
import type { JSX } from "@solidjs/web";
import { Show } from "solid-js";
import { useSession } from "~/lib/session";
import { cn } from "~/lib/utils";

/** A link that leaves the site: opens in a new tab and says so (icon and screen-reader text). */
export function External(props: { href: string; children: JSX.Element; class?: string; title?: string }) {
  return (
    <a href={props.href} target="_blank" rel="noopener noreferrer" title={props.title} class={cn("inline-flex items-center gap-0.5 text-primary hover:underline", props.class)}>
      {props.children}<ArrowUpRight class="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" /><span class="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

/** For administrators only: a jump from a page of the site to where it is managed in the admin. */
export function AdminLink(props: { to: string; label: string }) {
  const ses = useSession();
  return (
    <Show when={ses.data?.user?.is_owner}>
      <Link to={props.to as any} data-testid="admin-link" class="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground">
        <Settings2 class="h-3.5 w-3.5" />{props.label}</Link>
    </Show>
  );
}
