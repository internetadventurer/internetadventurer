/**
 * /users/<username> (and its short alias /u/<username>): a member's profile, exactly as much as this viewer may see. Each part has its own audience (public,
 * members, chosen circles or only them), and circles see no more than their own settings allow. The member sees
 * everything, can preview the page as the public, as members or as any circle, and edits it at /profile.
 * Server: features/profile.ts. /people/<handle> redirects here.
 */
import { useQuery } from "@tanstack/solid-query";
import { Audience } from "~/components/ui/audience";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/solid-router";
import { createEffect, For, Show } from "solid-js";
import { ArrowLeft, Eye, MapPin, Pencil } from "@lucide/solid";
import { get } from "~/lib/api";
import { approved, LOGIN, useSession } from "~/lib/session";
import { Globe } from "~/components/Globe";
import { compact, date, n } from "~/lib/utils";
import { Avatar } from "./Community";
import { ProfileProgress } from "~/components/Progress";

const card = "rounded-[24px] border bg-card p-5 md:p-6";

export default function Profile() {
  const params = useParams({ strict: false }) as () => { handle: string };
  const search = useSearch({ strict: false }) as () => { as?: string };
  const nav = useNavigate();
  const ses = useSession();
  const q = useQuery(() => ({ queryKey: ["profile", params().handle, search().as ?? ""], retry: false,
    queryFn: () => get<any>(`/api/v1/public/profiles/${encodeURIComponent(params().handle)}`, search().as ? { as: search().as } : undefined) }));
  // an error reads as "nothing to see", never the error screen: q.data throws once the query has failed
  const data = () => (q.isSuccess ? q.data : undefined);
  // an old username: go to the new one
  createEffect(() => data()?.redirect, (to) => { if (to) nav({ to: "/users/$handle", params: { handle: to }, replace: true } as any); });
  const self = () => Boolean(data()?.viewer?.self);
  const mine = useQuery(() => ({ queryKey: ["profile-settings"], enabled: self(), queryFn: () => get<any>("/api/v1/profile") }));
  const b = () => data()?.blocks ?? {};
  const p = () => data()?.profile ?? {};
  const setAs = (as: string) => nav({ to: "/users/$handle", params: { handle: params().handle }, search: (as === "me" ? {} : { as }) as any, replace: true } as any);
  return (
    <div class="space-y-6" data-testid="profile">
      <Link to="/community" class="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft class="h-4 w-4" />Community</Link>
      <Show when={!q.isError} fallback={
        <div class="rounded-[24px] border bg-card p-10 text-center" data-testid="profile-missing">
          <h1 class="font-display text-3xl font-semibold">Nothing to see here</h1>
          <p class="mt-2 text-sm text-muted-foreground">This profile doesn't exist, or its owner hasn't shared anything with you.</p>
          <Show when={!ses.data?.user}><a href={LOGIN} class="mt-4 inline-block text-sm text-primary hover:underline">Sign in</a></Show>
        </div>}>
        <Show when={data() && !data().redirect} fallback={<div class="h-[300px] animate-pulse rounded-[28px] night opacity-60" />}>
          <Show when={self()}>
            <div class="flex flex-wrap items-center gap-2 rounded-2xl border bg-muted/40 px-4 py-2 text-sm" data-testid="profile-view-as">
              <Eye class="h-4 w-4" aria-hidden="true" />
              <label for="view-as" class="font-medium">View as</label>
              <select id="view-as" class="rounded-lg border bg-background px-2 py-1" value={search().as ?? "me"} onChange={(e) => setAs(e.currentTarget.value)}>
                <option value="me">You (everything)</option><option value="public">The public</option><option value="members">Signed-in members</option>
                <For each={mine.data?.circles ?? []}>{(c: any) => <option value={`circle:${c.id}`}>{c.name}</option>}</For>
              </select>
              <Audience audience={(search().as ?? "me").startsWith("circle:") ? "circles" : (search().as ?? "me")}
                label={{ me: "Only you", public: "Public", members: "Members" }[search().as ?? "me"] ?? "A circle"} />
              <Link to="/profile" class="ml-auto inline-flex items-center gap-1 rounded-full border bg-card px-3 py-1 font-medium"><Pencil class="h-3.5 w-3.5" />Edit profile</Link>
            </div>
          </Show>
          <section class="night topo star-field relative grid overflow-hidden rounded-[28px] text-white ring-1 ring-white/10 lg:grid-cols-[1fr_1.1fr]">
            <div class="relative z-10 flex flex-col justify-center p-8 md:p-12">
              <div class="flex items-center gap-4">
                <Avatar photo={p().photo} name={p().name ?? p().handle} size={72} />
                <div>
                  <div class="eyebrow text-mint">@{p().handle}</div>
                  <h1 class="font-display text-4xl font-semibold md:text-5xl" data-testid="profile-name">{p().name ?? p().handle}</h1>
                  <div class="mt-1 flex items-center gap-1 text-sm text-white/65">
                    <Show when={p().home_city}><MapPin class="h-3.5 w-3.5" />{p().home_city}<span class="text-white/40"> · </span></Show>
                    <span class="text-white/40">joined {date(p().member_since, 7)}</span></div>
                </div>
              </div>
              <Show when={p().bio}><p class="mt-6 text-base text-white/85" data-testid="profile-bio">{p().bio}</p></Show>
              <Show when={p().links?.length}>
                <div class="mt-4 flex flex-wrap gap-2">
                  <For each={p().links}>{(l: any) => <a href={l.url} rel="noopener nofollow ugc" target="_blank" class="rounded-full bg-white/10 px-3 py-1 text-xs ring-1 ring-white/15 hover:bg-white/20">{l.label}</a>}</For>
                </div>
              </Show>
              <Show when={b().stats}>
                <p class="font-display mt-7 text-2xl leading-snug md:text-[28px]">
                  <span class="text-aurora font-semibold">{n(b().stats.countries)}</span> countries, <b>{n(b().stats.cities)}</b> cities and <b>{compact(b().stats.checkins || 0)}</b> check-ins.
                </p>
              </Show>
            </div>
            <Show when={b().countries?.length} fallback={<div class="hidden lg:block" />}>
              <div class="relative h-[320px] lg:h-[420px]"><Globe countries={b().countries} /></div>
            </Show>
          </section>

          <Show when={b().stats}>
            <section class="grid grid-cols-2 gap-3 md:grid-cols-4" data-testid="profile-stats">
              <For each={[["Countries", n(b().stats.countries)], ["Continents", n(b().stats.continents)], ["Cities", n(b().stats.cities)], ["Places", n(b().stats.places)],
                ["Check-ins", n(b().stats.checkins)], ["Trips", n(b().stats.trips)], ["Distance", `${compact(b().stats.km || 0)} km`], ["Years exploring", n(b().stats.years)]] as [string, string][]}>{([label, value]) => (
                <div class="bento rounded-3xl border bg-card p-4"><div class="text-xs text-muted-foreground">{label}</div><div class="font-display mt-1 text-3xl font-semibold">{value}</div></div>)}</For>
            </section>
          </Show>

          <Show when={b().location}>
            <section class={card} data-testid="profile-location"><div class="eyebrow text-glow">Now in</div>
              <p class="font-display mt-2 text-2xl">{b().location.name ? `${b().location.name}, ` : ""}{b().location.city ?? b().location.cc}</p>
              <p class="text-sm text-muted-foreground">Latest check-in {date(b().location.at, 16).replace("T", " ")}</p></section>
          </Show>

          <div class="grid gap-4 lg:grid-cols-2">
            <Show when={b().cities?.length}>
              <section class={card} data-testid="profile-cities"><div class="eyebrow text-glow">Cities</div>
                <div class="mt-3 flex flex-wrap gap-2"><For each={b().cities.slice(0, 40)}>{(c: any) => <span class="rounded-full bg-muted px-3 py-1 text-sm">{c.city}{c.cc ? `, ${c.cc}` : ""}</span>}</For></div></section>
            </Show>
            <Show when={b().places?.length}>
              <section class={card} data-testid="profile-places"><div class="eyebrow text-glow">Places</div>
                <ul class="mt-3 divide-y text-sm"><For each={b().places.slice(0, 20)}>{(pl: any) => <li class="flex justify-between gap-2 py-1.5"><span>{pl.name}</span><span class="text-muted-foreground">{pl.city}</span></li>}</For></ul></section>
            </Show>
            <Show when={b().checkins?.length}>
              <section class={card} data-testid="profile-checkins"><div class="eyebrow text-glow">Recent check-ins</div>
                <ul class="mt-3 divide-y text-sm"><For each={b().checkins}>{(k: any) => (
                  <li class="py-2"><b>{k.name}</b> <span class="text-muted-foreground">{[k.city, k.cc].filter(Boolean).join(", ")} · {date(k.at, 10)}</span>
                    <Show when={k.note}><span class="block">{k.note}</span></Show></li>)}</For></ul></section>
            </Show>
            <Show when={b().trips?.length}>
              <section class={card} data-testid="profile-trips"><div class="eyebrow text-glow">Trips</div>
                <ul class="mt-3 divide-y text-sm"><For each={b().trips.slice(0, 20)}>{(t: any) => (
                  <li class="flex justify-between gap-2 py-1.5"><span>{t.name}</span><span class="text-muted-foreground">{t.start} · {t.days} days</span></li>)}</For></ul></section>
            </Show>
            <Show when={b().lists?.length}>
              <section class={card} data-testid="profile-lists"><div class="eyebrow text-glow">Lists</div>
                <ul class="mt-3 space-y-1 text-sm"><For each={b().lists}>{(l: any) => <li>{l.name} <span class="text-muted-foreground">· {n(l.item_count)} places</span></li>}</For></ul></section>
            </Show>
            <Show when={b().journeys?.length}>
              <section class={card} data-testid="profile-journeys"><div class="eyebrow text-glow">Published journeys</div>
                <ul class="mt-3 space-y-2 text-sm"><For each={b().journeys}>{(j: any) => (
                  <li><Link to="/journey/$slug" params={{ slug: j.slug }} class="font-medium text-primary hover:underline">{j.title}</Link>
                    <Show when={j.summary}><span class="block text-muted-foreground">{j.summary}</span></Show></li>)}</For></ul></section>
            </Show>
          </div>

          <Show when={b().photos?.length}>
            <section class={card} data-testid="profile-photos"><div class="eyebrow text-glow">Photos</div>
              <div class="mt-3 grid grid-cols-3 gap-2 md:grid-cols-6"><For each={b().photos}>{(ph: any) => (
                <Link to="/journey/$slug" params={{ slug: ph.journey }}><img src={ph.src} alt={`From ${ph.title}`} loading="lazy" class="aspect-square w-full rounded-xl object-cover" /></Link>)}</For></div></section>
          </Show>
          <ProfileProgress p={b().badges} />

          <Show when={approved(ses.data) && !self() && b().stats}>
            <Link to="/story/compare/$handle" params={{ handle: p().handle }} class="flex items-center justify-between gap-3 rounded-[24px] border bg-card p-5 transition hover:border-primary/40">
              <div><div class="font-semibold">Compare with {p().name ?? p().handle}</div>
                <div class="text-sm text-muted-foreground">Countries and cities in common, and your stats side by side.</div></div>
              <span class="text-sm font-medium text-primary">Compare →</span>
            </Link>
          </Show>
          <Show when={!ses.data?.user}>
            <div class="flex flex-wrap items-center justify-between gap-3 rounded-[24px] border bg-card p-5">
              <div><div class="font-semibold">Map your own travels</div>
                <div class="text-sm text-muted-foreground">Create a free account, import your history and choose who sees what.</div></div>
              <a href={LOGIN} class="aurora rounded-full px-5 py-2.5 text-sm font-semibold">Join the beta</a>
            </div>
          </Show>
        </Show>
      </Show>
    </div>
  );
}
