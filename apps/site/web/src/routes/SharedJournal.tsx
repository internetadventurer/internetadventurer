import { useQuery } from "@tanstack/solid-query";
import { Link, useParams } from "@tanstack/solid-router";
import { Show } from "solid-js";
import { get } from "~/lib/api";
import { Skeleton } from "~/components/ui/skeleton";
import { Journal } from "~/components/Journal";

/** /j/<token>: one trip journal a member chose to share by link (first names only, no home). */
export default function SharedJournal() {
  const params = useParams({ from: "/j/$token" }) as () => { token: string };
  const q = useQuery(() => ({ queryKey: ["journal", params().token], retry: false,
    queryFn: () => get(`/api/v1/public/journals/${encodeURIComponent(params().token)}`) }));
  const photoUrl = (id: string, thumb?: boolean) =>
    `/api/v1/public/journals/${encodeURIComponent(params().token)}/photos/${encodeURIComponent(id)}${thumb ? "?thumb=1" : ""}`;
  return (
    <div>
    <Show when={!q.isError} fallback={
      <div class="mx-auto mt-16 max-w-md text-center"><h1 class="font-display text-3xl font-semibold">Journal not found</h1>
        <p class="mt-2 text-muted-foreground">This journal isn't shared any more.</p>
        <Link to="/" class="mt-4 inline-block text-primary">Internet Adventurer →</Link></div>}>
    <Show when={q.data} fallback={<Skeleton class="h-96" />}>
      {(d) => (
        <div class="mx-auto max-w-3xl">
          <div class="night topo mb-6 rounded-[24px] p-8 text-white ring-1 ring-white/10">
            <p class="text-sm text-white/70">A travel journal by {d().author.name}</p>
            <h1 class="font-display mt-1 text-4xl font-semibold">{d().journal.trip.name}</h1>
            <p class="mt-2 text-white/80">{d().journal.trip.start} → {d().journal.trip.end} · {d().journal.trip.days} days · {d().journal.trip.countries.join(", ")}</p>
            <Show when={d().author.handle}><Link to="/u/$handle" params={{ handle: d().author.handle }} class="mt-4 inline-block text-sm text-mint hover:underline">See {d().author.name}'s explorer profile →</Link></Show>
          </div>
          <Journal journal={d().journal} photoUrl={photoUrl} />
        </div>
      )}
    </Show>
    </Show>
    </div>
  );
}
