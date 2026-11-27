/**
 * /places/move: best places to move to, from where you are. Choose your passport(s) and where you live now; signed in,
 * add the countries you've spent most time in. Each suggestion shows its parts: the fresh-start ranking, getting in with
 * your passport, prices compared with home, a shared language, distance and time difference, and how much it resembles
 * the places you know. The weights are yours; the address keeps them, so a view can be shared.
 */
import { Link, useNavigate, useSearch } from "@tanstack/solid-router";
import { useQuery } from "@tanstack/solid-query";
import { createMemo, For, Show } from "solid-js";
import { Info, MapPin, Plane, Scale } from "@lucide/solid";
import { get } from "~/lib/api";
import { useSession } from "~/lib/session";
import { cn } from "~/lib/utils";
import { Flag } from "~/components/Flag";
import { PageHeader } from "~/components/Stat";
import { Skeleton } from "~/components/ui/skeleton";
import { Bar } from "./BestPlaces";

type S = { passport?: string; home?: string; profile?: string; history?: string; [k: string]: string | undefined };

export default function MovePlaces() {
  const search = useSearch({ strict: false }) as () => S;
  const navigate = useNavigate();
  const ses = useSession();
  const set = (s: Partial<S>) => navigate({ to: "/places/move", search: { ...search(), ...s } as any, replace: true });
  const world = useQuery(() => ({ queryKey: ["world"], queryFn: () => get("/api/v1/public/places/world") }));
  const countries = createMemo(() => (world.data?.countries ?? []).filter((c: any) => c.cc).sort((a: any, b: any) => a.name.localeCompare(b.name)));
  const passports = () => (search().passport ?? "").split(",").filter(Boolean);
  const home = () => search().home ?? passports()[0] ?? "";
  const weights = () => Object.fromEntries(Object.entries(search()).filter(([k, v]) => k.startsWith("w.") && v != null)) as Record<string, string>;
  const ready = () => passports().length > 0 && Boolean(home());
  // never a disabled query (Solid 2): until both are chosen it answers null
  const q = useQuery(() => ({ queryKey: ["moving", search()], placeholderData: (prev: any) => prev,
    queryFn: () => (ready() ? get("/api/v1/public/moving", { passport: passports().join(","), home: home(), profile: search().profile, history: search().history, ...weights() }) : Promise.resolve(null)) }));
  const factorWeight = (f: string) => Number(weights()[`w.${f}`] ?? q.data?.weights?.[f] ?? q.data?.factors?.[f]?.weight ?? 0);
  const addPassport = (cc: string) => { if (cc && !passports().includes(cc)) set({ passport: [...passports(), cc].slice(0, 3).join(","), home: search().home ?? cc }); };

  return (
    <div class="space-y-8" data-testid="move-places">
      <PageHeader eyebrow="Best places" title="Best places to move to, from where you are"
        subtitle="The fresh-start ranking, adjusted for your move: whether your passport gets you in, what prices are like compared with home, the language, the distance and the time difference, and how much it resembles the places you know."
        actions={<Link to="/places/best" class="rounded-full bg-white/15 px-4 py-2 text-sm font-semibold text-white hover:bg-white/25">All the rankings</Link>} />

      <section class="grid gap-4 rounded-3xl border bg-card p-4 md:grid-cols-3" data-testid="move-inputs">
        <div class="space-y-1.5"><label class="text-sm font-medium" for="passport">Your passport(s)</label>
          <select id="passport" class="w-full rounded-xl border bg-background px-3 py-2 text-sm" value="" onChange={(e) => addPassport(e.currentTarget.value)}>
            <option value="">Add a passport…</option><For each={countries()}>{(c: any) => <option value={c.cc}>{c.name}</option>}</For></select>
          <div class="flex flex-wrap gap-1.5"><For each={passports()}>{(p) => (
            <button type="button" class="rounded-full border px-2.5 py-0.5 text-xs hover:border-bad" aria-label={`Remove the ${p} passport`}
              onClick={() => set({ passport: passports().filter((x) => x !== p).join(",") || undefined })}><Flag cc={p} /> {p} ×</button>)}</For></div>
        </div>
        <div class="space-y-1.5"><label class="text-sm font-medium" for="home">Where you live now</label>
          <select id="home" class="w-full rounded-xl border bg-background px-3 py-2 text-sm" value={home()} onChange={(e) => set({ home: e.currentTarget.value })}>
            <option value="">Choose a country…</option><For each={countries()}>{(c: any) => <option value={c.cc}>{c.name}</option>}</For></select></div>
        <div class="space-y-1.5"><span class="text-sm font-medium">The places you know</span>
          <Show when={ses.data?.user} fallback={<p class="text-sm text-muted-foreground"><Link to="/authentication/login" class="text-primary hover:underline">Sign in</Link> to compare with the countries you've checked in most.</p>}>
            <label class="flex items-center gap-2 text-sm"><input type="checkbox" checked={search().history === "1"} onChange={(e) => set({ history: e.currentTarget.checked ? "1" : undefined })} />Use my travels (only you see this)</label></Show></div>
      </section>

      <Show when={ready()} fallback={<p class="text-muted-foreground"><MapPin class="mr-1 inline h-4 w-4" />Add your passport and where you live to see suggestions.</p>}>
        <div class="grid gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
          <aside class="space-y-4">
            <div class="rounded-3xl border bg-card p-4" data-testid="move-weights">
              <h2 class="mb-2 font-semibold"><Scale class="mr-1 inline h-4 w-4 text-primary" />What matters for this move</h2>
              <ul class="space-y-2.5"><For each={Object.entries(q.data?.factors ?? {})}>{([f, def]: [string, any]) => (
                <Show when={f !== "similar" || search().history === "1"}>
                  <li><label class="flex items-center justify-between text-sm"><span>{def.label}</span><span class="tabular-nums text-muted-foreground">{factorWeight(f)}</span></label>
                    <input type="range" min="0" max="5" aria-label={`Weight for ${def.label}`} value={factorWeight(f)} class="w-full accent-[var(--color-primary)]" onChange={(e) => set({ [`w.${f}`]: e.currentTarget.value })} /></li>
                </Show>)}</For></ul>
            </div>
            <div class="rounded-3xl border bg-card p-4 text-sm"><h2 class="mb-1 font-semibold"><Info class="mr-1 inline h-4 w-4 text-primary" />Where this comes from</h2>
              <ul class="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                <li>The fresh-start ranking: <Link to="/places/best" class="text-primary hover:underline">every criterion with data</Link>.</li>
                <li>Getting in: <Show when={q.data?.visa_source} fallback="the Passport Index data">{(v) => <a href={v().url} target="_blank" rel="noopener" class="text-primary hover:underline">{v().publisher}</a>}</Show> ({q.data?.visa_source?.licence ?? "MIT"}, as of {q.data?.visa_source?.as_of ?? "—"}). For visits: living or working there takes a residence permit.</li>
                <li>Prices: the World Bank's price level (CC BY 4.0). Language: the final CIA World Factbook. Distance and time from the countries' centres.</li>
              </ul></div>
          </aside>
          <div class="min-w-0 space-y-3">
            <Show when={q.data} fallback={<Skeleton class="h-96" />}>
              <p class="text-sm text-muted-foreground">From <b>{q.data.home.name}</b> with {q.data.passports.length === 1 ? "a" : ""} {q.data.passports.join(" and ")} passport{q.data.passports.length > 1 ? "s" : ""}, under <b>{q.data.profile.label.toLowerCase()}</b>.</p>
              <ol class="space-y-3" data-testid="move-results">
                <For each={q.data.places.slice(0, 40)}>{(p: any) => (
                  <li class="rounded-3xl border bg-card p-4">
                    <div class="flex flex-wrap items-baseline justify-between gap-2">
                      <Link to="/place/$slug" params={{ slug: p.slug }} class="font-display text-lg font-semibold hover:text-primary"><span class="mr-2 tabular-nums text-muted-foreground">{p.rank}</span><Flag cc={p.cc} /> {p.name}</Link>
                      <span class="text-sm tabular-nums">score <b>{p.score}</b></span></div>
                    <ul class="mt-2 grid gap-x-6 gap-y-1.5 md:grid-cols-2">
                      <For each={Object.entries(p.parts)}>{([f, x]: [string, any]) => (
                        <li class={cn("text-sm", factorWeight(f) === 0 && "opacity-50")}><div class="flex justify-between gap-2"><span>{q.data.factors[f]?.label}</span></div>
                          <Bar value={x.score} tone={x.score == null ? "muted" : "primary"} label={x.detail} />
                          <div class="text-[11px] text-muted-foreground">{x.detail}</div></li>)}</For>
                    </ul>
                  </li>)}</For>
              </ol>
              <Show when={q.data.not_ranked.length}><p class="text-xs text-muted-foreground"><Plane class="mr-1 inline h-3 w-3" />{q.data.not_ranked.length} more not suggested: too little data, or entry isn't open to your passport.</p></Show>
            </Show>
          </div>
        </div>
      </Show>
    </div>
  );
}
