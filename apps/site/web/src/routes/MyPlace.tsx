/**
 * /my-places/$id: one of your places. Its details (what you changed, beside the original), your visits, where to see
 * it elsewhere, an inline editor, "suggest this fix" on OpenStreetMap or Foursquare (we send nothing), going back to
 * the original, and deleting a place you added and never checked in at.
 */
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { Link, useNavigate, useParams } from "@tanstack/solid-router";
import { createSignal, For, Show } from "solid-js";
import { ExternalLink, Pencil } from "@lucide/solid";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";
import { PageHeader } from "~/components/Stat";
import { date } from "~/lib/utils";
import { act, qk } from "~/features/social/api";
import { Outcome, Sure } from "~/features/social/people";
import { places } from "~/features/places/api";
import { PlaceEditor } from "~/features/places/PlaceEditor";

const FIELD: Record<string, string> = { name: "Name", category: "Category", address: "Address", city: "City", postal_code: "Postcode",
  cc: "Country", url: "Website", lat: "Latitude", lng: "Longitude", category_id: "Category" };
const SOURCE: Record<string, string> = { "foursquare-sync": "From your Foursquare history", fsq_os: "From Foursquare's open places", foursquare: "From Foursquare",
  osm: "From OpenStreetMap", google: "Added with Google's help (only its id is kept)", reference: "A notable place", here: "Added by you" };

export default function MyPlace() {
  const params = useParams({ strict: false }) as () => { id: string };
  const id = () => params().id;
  const qc = useQueryClient(), navigate = useNavigate();
  const q = useQuery(() => ({ queryKey: qk.place(id()), queryFn: () => places.get(id()) }));
  const [editing, setEditing] = createSignal(false);
  const a = act("place");
  const p = () => q.data;
  const shown = (k: string) => (p()?.edited ?? []).includes(k);
  return (
    <Show when={p()} fallback={<Skeleton class="h-96" />}>
      <PageHeader title={p().place.name} subtitle={[p().place.category, p().place.city, p().place.cc].filter(Boolean).join(" · ") || SOURCE[p().source]}
        actions={<Show when={!editing()}><Button onClick={() => setEditing(true)}><Pencil class="h-4 w-4" />Edit</Button></Show>} />
      <div class="mb-4"><Outcome note={a.note()} err={a.err()} /></div>
      <div class="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <Card data-testid="my-place"><CardContent class="pt-5">
          <Show when={editing()} fallback={
            <dl class="grid gap-3 text-sm sm:grid-cols-2">
              <For each={["name", "category", "address", "city", "postal_code", "cc", "url"]}>{(k) => <div>
                <dt class="text-xs text-muted-foreground">{FIELD[k]}{shown(k) ? " · changed by you" : ""}</dt>
                <dd>{(p().place as any)[k] ?? <span class="text-muted-foreground">—</span>}
                  <Show when={shown(k) && p().original[k] != null}><span class="block text-xs text-muted-foreground">was: {String(p().original[k])}</span></Show></dd>
              </div>}</For>
              <div><dt class="text-xs text-muted-foreground">On the map</dt><dd>{p().place.lat?.toFixed(5)}, {p().place.lng?.toFixed(5)}</dd></div>
              <div><dt class="text-xs text-muted-foreground">Source</dt><dd>{SOURCE[p().source] ?? p().source}</dd></div>
            </dl>}>
            <PlaceEditor id={id()} draft={{ source: "here", ref: null, ...p().place }} onCancel={() => setEditing(false)}
              onSaved={() => { setEditing(false); a.clear(); void qc.invalidateQueries({ queryKey: qk.place(id()) }); }} />
          </Show>
        </CardContent></Card>
        <div class="space-y-6">
          <Card><CardHeader title="Your visits" />
            <CardContent class="text-sm"><Show when={p().visits.count} fallback={<p class="text-muted-foreground">You haven't checked in here yet.</p>}>
              <p><b>{p().visits.count}</b> check-in{p().visits.count === 1 ? "" : "s"} · first {date(p().visits.first)} · last {date(p().visits.last)}</p></Show>
              <Link to="/check-in" class="mt-2 inline-block text-xs text-primary hover:underline">Check in somewhere</Link></CardContent></Card>
          <Card><CardHeader title="Elsewhere" subtitle="Your changes stay here: these only open the other site." />
            <CardContent class="space-y-2 text-sm">
              <For each={[["foursquare", "Foursquare"], ["google", "Google Maps"], ["osm", "OpenStreetMap"]] as const}>{([k, label]) =>
                <Show when={p().links[k]}><a href={p().links[k]} target="_blank" rel="noopener" class="flex items-center gap-1.5 text-primary hover:underline">
                  <ExternalLink class="h-3.5 w-3.5" />{label}</a></Show>}</For>
              <Show when={p().suggest}>{(s) => <a href={s().url} target="_blank" rel="noopener" data-testid="suggest-fix"
                class="mt-2 inline-flex h-8 items-center rounded-full px-3 text-xs ring-1 ring-border hover:bg-muted">
                {s().add ? `Add it to ${s().to}` : `Suggest this fix on ${s().to}`}</a>}</Show>
            </CardContent></Card>
          <Show when={p().can_reset || p().can_delete}>
            <Card><CardHeader title="Undo" />
              <CardContent class="flex flex-wrap gap-2">
                <Show when={p().can_reset}><Sure label="Go back to the original" sure="Drop all your changes?"
                  onDo={() => a.run(async () => { await places.reset(id()); await qc.invalidateQueries({ queryKey: qk.place(id()) }); }, "Back to the original.")} /></Show>
                <Show when={p().can_delete}><Sure label="Delete this place" sure="Delete it for good?"
                  onDo={() => a.run(async () => { await places.remove(id()); void navigate({ to: "/check-in" }); }, "Deleted.")} /></Show>
              </CardContent></Card>
          </Show>
        </div>
      </div>
    </Show>
  );
}
