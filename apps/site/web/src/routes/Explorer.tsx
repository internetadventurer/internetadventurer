import { useQuery } from "@tanstack/solid-query";
import { Link, useParams } from "@tanstack/solid-router";
import { For, Show } from "solid-js";
import { ArrowLeft, Award, MapPin } from "@lucide/solid";
import { get } from "~/lib/api";
import { approved, LOGIN, useSession } from "~/lib/session";
import { Globe } from "~/components/Globe";
import { compact, date, n } from "~/lib/utils";
import { Avatar } from "./Community";
import { ProfileProgress } from "~/components/Progress";

const CONT_ORDER = ["NA", "SA", "EU", "AF", "AS", "OC", "AN"];   // the Americas side by side
const rank = (c: string) => { const i = CONT_ORDER.indexOf(c); return i >= 0 ? i : CONT_ORDER.findIndex((k) => CONTINENT_NAMES[k] === c); };
const CONTINENT_NAMES: Record<string, string> = { AF: "Africa", AN: "Antarctica", AS: "Asia", EU: "Europe", NA: "North America", OC: "Oceania", SA: "South America" };

/** A public explorer profile: summary stats, ranks and their globe of countries (aggregates only). */
export default function Explorer() {
  const params = useParams({ from: "/u/$handle" }) as () => { handle: string };
  const ses = useSession();
  const q = useQuery(() => ({ queryKey: ["explorer", params().handle], queryFn: () => get(`/api/v1/community/explorers/${params().handle}`),
    staleTime: 300_000, retry: false }));
  return (
    <div class="space-y-6">
      <Link to="/community" class="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft class="h-4 w-4" />Community</Link>
      <Show when={!q.isError} fallback={
        <div class="rounded-[24px] border bg-card p-10 text-center">
          <h1 class="font-display text-3xl font-semibold">Explorer not found</h1>
          <p class="mt-2 text-sm text-muted-foreground">This profile doesn't exist or is private.</p>
        </div>}>
        <Show when={q.data} fallback={<div class="h-[460px] animate-pulse rounded-[28px] night opacity-60" />}>
          {(d) => {
            const e = () => d().explorer;
            const reach = () => d().headline?.reach ?? {};
            const continents = () => [...((reach().continents ?? []) as string[])].sort((a, b) => rank(a) - rank(b));
            return (
              <>
                <section class="night topo star-field relative grid overflow-hidden rounded-[28px] text-white ring-1 ring-white/10 lg:grid-cols-[1fr_1.1fr]">
                  <div class="relative z-10 flex flex-col justify-center p-8 md:p-12">
                    <div class="flex items-center gap-4">
                      <Avatar photo={e().photo} name={e().name} size={72} />
                      <div>
                        <div class="eyebrow text-mint">Explorer</div>
                        <h1 class="font-display text-4xl font-semibold md:text-5xl">{e().name}</h1>
                        <div class="mt-1 flex items-center gap-1 text-sm text-white/65"><MapPin class="h-3.5 w-3.5" />{e().home_city || "Somewhere on Earth"}
                          <span class="text-white/40"> · joined {date(e().created_at, 7)}</span></div>
                      </div>
                    </div>
                    <p class="font-display mt-7 text-2xl leading-snug md:text-[28px]">
                      <span class="text-aurora font-semibold">{n(e().countries)}</span> countries across <b>{n(e().continents)}</b> continents,{" "}
                      <b>{n(e().cities)}</b> cities and <b>{compact(e().checkins || 0)}</b> checkins.
                    </p>
                    <div class="mt-6 flex flex-wrap gap-2">
                      <For each={[["countries", "Countries"], ["cities", "Cities"], ["checkins", "Checkins"]] as [string, string][]}>{([k, label]) => (
                        <span class="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs ring-1 ring-white/15">
                          <Award class="h-3.5 w-3.5 text-mint" />#{d().ranks[k]} in {label}</span>
                      )}</For>
                    </div>
                  </div>
                  <div class="relative h-[340px] lg:h-[460px]"><Globe countries={d().globe} /></div>
                </section>

                <section class="grid grid-cols-2 gap-3 md:grid-cols-4">
                  <For each={[["Countries", n(e().countries)], ["Continents", n(e().continents)], ["States & regions", n(e().regions)], ["Cities", n(e().cities)],
                    ["Checkins", n(e().checkins)], ["Places", n(e().places)], ["Distance", `${compact(e().km || 0)} km`], ["Years exploring", n(e().years)]] as [string, string][]}>{([label, value]) => (
                    <div class="bento rounded-2xl border bg-card p-4">
                      <div class="text-xs text-muted-foreground">{label}</div>
                      <div class="font-display mt-1 text-3xl font-semibold">{value}</div>
                    </div>
                  )}</For>
                </section>

                <ProfileProgress p={d().progress} />
                <Show when={d().trips?.total}>
                  <section class="rounded-[24px] border bg-card p-5 md:p-6" data-testid="explorer-trips">
                    <div class="eyebrow text-glow">Trips</div>
                    <p class="font-display mt-2 text-2xl"><b>{n(d().trips.total)}</b> trips · <b>{n(d().trips.days)}</b> days away from home</p>
                    <div class="mt-4 flex flex-wrap gap-2">
                      <For each={d().trips.years}>{(y: any) => (
                        <span class="rounded-xl bg-muted/60 px-3 py-2 text-sm"><b>{y.year}</b> · {y.trips} trip{y.trips === 1 ? "" : "s"} · {y.days} days</span>
                      )}</For>
                    </div>
                  </section>
                </Show>

                <Show when={continents().length}>
                  <section class="rounded-[24px] border bg-card p-5 md:p-6">
                    <div class="eyebrow text-glow">Continents</div>
                    <div class="mt-3 flex flex-wrap gap-2">
                      <For each={continents()}>{(c) => <span class="rounded-full bg-ok-soft px-3 py-1 text-sm font-medium text-ok-fg">{CONTINENT_NAMES[c] ?? c}</span>}</For>
                    </div>
                  </section>
                </Show>

                <Show when={approved(ses.data) && ses.data?.user?.handle !== e().handle}>
                  <Link to="/story/compare/$handle" params={{ handle: e().handle }} class="flex items-center justify-between gap-3 rounded-[24px] border bg-card p-5 transition hover:border-primary/40">
                    <div><div class="font-semibold">Compare with {e().name ?? e().handle}</div>
                      <div class="text-sm text-muted-foreground">Countries and cities in common, favourites you share, and your stats side by side.</div></div>
                    <span class="text-sm font-medium text-primary">Compare →</span>
                  </Link>
                </Show>
                <Show when={!ses.data?.user}>
                  <div class="flex flex-wrap items-center justify-between gap-3 rounded-[24px] border bg-card p-5">
                    <div><div class="font-semibold">Map your own travels</div>
                      <div class="text-sm text-muted-foreground">Create a free account, import your history and join the boards when you choose.</div></div>
                    <a href={LOGIN} class="aurora rounded-full px-5 py-2.5 text-sm font-semibold">Join the beta</a>
                  </div>
                </Show>
              </>
            );
          }}
        </Show>
      </Show>
    </div>
  );
}
