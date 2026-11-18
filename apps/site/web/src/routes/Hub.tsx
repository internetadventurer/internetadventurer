/**
 * A hub page: one shelf of the app (Map & places, Story & stats, Play) as a grid of cards. Pages that need an
 * approved account say so instead of leading to a sign-in wall.
 */
import { For, Show } from "solid-js";
import { Link } from "@tanstack/solid-router";
import { ArrowRight, Lock } from "@lucide/solid";
import { PageHeader } from "~/components/Stat";
import { HUBS, pagesOf, type Hub as H } from "~/lib/hubs";
import { useConfig } from "~/lib/config";
import { approved, useSession } from "~/lib/session";

export function HubPage(props: { id: H["id"] }) {
  const hub = () => HUBS.find((h) => h.id === props.id)!;
  const ses = useSession();
  const cfg = useConfig();
  const open = (p: { public?: boolean }) => p.public || approved(ses.data);
  return (
    <div data-testid={`hub-${props.id}`}>
      <PageHeader title={hub().label} subtitle={hub().blurb} />
      <Show when={!approved(ses.data)}>
        <p class="mb-4 rounded-2xl border bg-card px-4 py-3 text-sm text-muted-foreground">
          These pages are built from your own history. <a href="/authentication/signup" class="font-semibold text-primary underline">Create a free account</a> to fill them in, or <a href="/authentication/login" class="font-semibold text-primary underline">sign in</a>.
        </p>
      </Show>
      <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <For each={pagesOf(hub(), cfg.data?.features)}>{(p) => (
          <Link to={p.to as any} class="group flex min-h-28 gap-4 rounded-2xl border bg-card p-5 transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lg">
            <div class="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><p.icon class="h-5 w-5" /></div>
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-2 font-semibold">{p.label}
                <Show when={!open(p)}><Lock class="h-3.5 w-3.5 text-muted-foreground" aria-label="needs sign-in" /></Show></div>
              <p class="mt-1 text-sm text-muted-foreground">{p.blurb}</p>
            </div>
            <ArrowRight class="h-4 w-4 shrink-0 self-center text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-primary" />
          </Link>)}</For>
      </div>
    </div>
  );
}
export const PlacesHub = () => <HubPage id="places" />;
export const YouHub = () => <HubPage id="you" />;
export const PlayHub = () => <HubPage id="play" />;
