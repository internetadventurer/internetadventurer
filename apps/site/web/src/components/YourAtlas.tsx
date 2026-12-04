/**
 * @purpose The signed-in home's top ("Your atlas"), the brand's reference screen: a hero with the latest place, four
 *   lifetime counts, every source and where it stands, the privacy promise, and where the numbers come from.
 * @why One place a member sees their whole record at a glance. Data: GET /api/v1/atlas/home (features/atlas-home.ts), the
 *   member's own and never cached. The privacy band is a product commitment, enforced in features/profile.ts and
 *   features/federation.ts: public views are cities and up. Real numbers only: a count we don't have shows a dash.
 */
import { useQuery } from "@tanstack/solid-query";
import { Link } from "@tanstack/solid-router";
import { For, Show } from "solid-js";
import { ArrowRight, Camera, FileUp, Lock, MapPin, Radio, RefreshCw } from "@lucide/solid";
import { get } from "~/lib/api";
import { n } from "~/lib/utils";
import { Flag } from "~/components/Flag";

const SOURCES = {
  swarm: { label: "Swarm check-ins", icon: RefreshCw, to: "/account", set: "Connect", done: "Connected" },
  photos: { label: "Photo locations", icon: Camera, to: "/account#photo-libraries", set: "Connect", done: "Connected" },
  file: { label: "Location history file", icon: FileUp, to: "/account#imports", set: "Import a file", done: "Imported" },
  callback: { label: "Live updates to your site", icon: Radio, to: "/account#live-updates", set: "Add a callback", done: "Connected" },
} as const;

const day = (t: number) => new Date(t * 1000).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

export function YourAtlas() {
  const q = useQuery(() => ({ queryKey: ["atlas-home"], queryFn: () => get("/api/v1/atlas/home") }));
  const c = () => q.data?.counts ?? {};
  const stat = (v: number | null | undefined) => (v == null ? "—" : n(v));
  return (
    <section aria-labelledby="atlas-title" class="flex flex-col gap-8" data-testid="your-atlas">
      <h1 id="atlas-title" class="t-hero max-w-[18ch] text-balance">Everywhere you've been, as an atlas.</h1>
      <div class="-mt-2 grid items-end gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div>
          <p class="t-lead max-w-2xl">Check-ins, photos and GPS from every app you've used, replayed, deduplicated and drawn as one
            honest map. Exact places stay yours.</p>
          <Link to="/check-in" class="mt-6 inline-flex h-11 items-center gap-2 rounded-full bg-action px-6 t-label text-on-action shadow-lift-hover">
            <MapPin class="h-4 w-4" />Check in here</Link>
        </div>
        <Show when={q.data?.latest}>{(l) => (
          <div class="contour-bg rounded-[var(--radius-xl)] border p-6" data-testid="latest-place">
            <div class="flex items-center justify-between gap-3">
              <span class="t-label text-muted">Latest place</span>
              <Show when={l().new_country}><span class="pill-beacon">New country</span></Show>
            </div>
            <p class="t-subheading mt-3"><Flag cc={l().cc} class="mr-2" />{[l().city, l().country].filter(Boolean).join(", ")}</p>
            <p class="t-small mt-1">{day(l().at)}</p>
          </div>)}</Show>
      </div>

      <dl class="grid grid-cols-2 gap-4 lg:grid-cols-4" data-testid="atlas-stats">
        <For each={[["Countries", c().countries], ["Cities and towns", c().cities], ["World Heritage Sites", c().unesco], ["Check-ins merged", c().checkins]] as const}>
          {([label, v]) => (
            <div class="stat-tile rounded-[var(--radius-xl)] bg-surface p-5">
              <dt class="t-label text-muted">{label}</dt>
              <dd class="t-figure stat-value mt-2">{stat(v)}</dd>
            </div>)}
        </For>
      </dl>

      <div>
        <h2 class="t-heading">Bring every source</h2>
        <p class="t-lead mt-3 max-w-3xl">Import a history once, then keep it current. Every source can be exported again, whole, whenever you like.</p>
        <ul class="mt-5 divide-y divide-line rounded-[var(--radius-xl)] border" data-testid="atlas-sources">
          <For each={q.data?.sources ?? []}>{(s: { id: keyof typeof SOURCES; state: string }) => {
            const m = SOURCES[s.id];
            const on = s.state !== "not_set";
            return (
              <li class="flex flex-wrap items-center gap-3 px-5 py-4">
                <m.icon class="h-5 w-5 shrink-0 text-sky-ink" aria-hidden="true" />
                <span class="t-label min-w-0 flex-1">{m.label}</span>
                <Show when={on} fallback={<a href={m.to} class="inline-flex items-center gap-1 t-label text-sky-ink underline underline-offset-4">{m.set}<ArrowRight class="h-4 w-4" /></a>}>
                  <a href={m.to} class="rounded-full bg-sea-soft px-3 py-1 t-label text-sea-ink">{m.done}</a>
                </Show>
              </li>);
          }}</For>
        </ul>
      </div>

      <div class="band-navy flex flex-wrap items-start gap-4 rounded-[var(--radius-xl)] p-6 md:p-8" data-testid="privacy-band">
        <Lock class="mt-1 h-6 w-6 shrink-0" aria-hidden="true" />
        <p class="t-body max-w-3xl"><b>Private by default.</b> Homes and privacy zones never leave your account. Public views show cities
          and up, and you choose what's shared, place by place.</p>
      </div>

      <p class="t-small">Where this comes from: your check-ins, photos and files, merged here; country and city names from GeoNames;
        World Heritage Sites from UNESCO via Wikidata. <Link to="/legal" class="text-sky-ink underline">Sources and licences</Link></p>
    </section>
  );
}
