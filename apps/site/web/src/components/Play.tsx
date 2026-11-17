/** Pieces of Play that appear around the app: Spin the globe and today's mystery place. */
import { Link } from "@tanstack/solid-router";
import { useQuery } from "@tanstack/solid-query";
import { createSignal, For, Show } from "solid-js";
import { Dices, Earth, Flame, Globe2, MapPin, Play } from "@lucide/solid";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Flag } from "~/components/Flag";
import { GameGlobe, type GlobeApi } from "~/components/GameGlobe";
import { errText, get } from "~/lib/api";
import { approved, guest, useSession } from "~/lib/session";
import { n } from "~/lib/utils";

const G = "/api/v1/public/games";
export const earth = (p: { name?: string; lat: number; lng: number }) =>
  `https://earth.google.com/web/search/${encodeURIComponent(p.name ?? "")}/@${p.lat},${p.lng},0a,2500d,35y,0h,45t,0r`;
export const maps = (p: { name?: string; lat: number; lng: number }) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.name ?? ""} ${p.lat.toFixed(5)},${p.lng.toFixed(5)}`.trim())}`;
export const store = { get: (k: string) => { try { return JSON.parse(localStorage.getItem(k) ?? "null"); } catch { return null; } },
  set: (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } } };

/** Spin the globe: a random place from the chosen pool, landed on with a flourish. */
export function SpinTheGlobe(props: { compact?: boolean }) {
  const s = useSession();
  const [pool, setPool] = createSignal("wonders");
  const [res, setRes] = createSignal<any>(null);
  const [busy, setBusy] = createSignal(false);
  const [err, setErr] = createSignal("");
  let api: GlobeApi | undefined;
  const pools = () => [["wonders", "A wonder"], ["tastes", "A taste"], ["world", "Anywhere"],
    ...(approved(s.data) ? [["unseen", "Wonder I haven't seen"], ["saved", "One I saved"], ["loved", "An old favourite"]] : [])] as [string, string][];
  const spin = async () => {
    setBusy(true); setErr(""); setRes(null);
    try {
      const r = await get(`${G}/spin`, { pool: pool() });
      if (!r.place) { setErr(pool() === "saved" ? "Every place you saved is already visited. Nice." : pool() === "loved" ? "You've been back to all your favourites lately." : r.why || "Nothing to spin yet."); return; }
      await api?.spinTo(r.place);
      setRes(r);
    } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  };
  return (
    <Card class="overflow-hidden" data-testid="spin">
      <CardHeader title={<span class="flex items-center gap-2"><Dices class="h-4 w-4 text-primary" />Spin the globe</span>}
        subtitle="Can't decide where next? Let the planet choose." />
      <CardContent class="space-y-3">
        <div class="flex flex-wrap gap-1.5" role="radiogroup" aria-label="What to spin for">
          <For each={pools()}>{([k, l]) => (
            <button role="radio" aria-checked={pool() === k ? "true" : "false"} onClick={() => setPool(k)}
              class={`rounded-full px-3 py-1.5 text-xs font-medium ${pool() === k ? "aurora" : "ring-1 ring-border text-muted-foreground hover:bg-muted"}`}>{l}</button>)}</For>
        </div>
        <div class="relative">
          <GameGlobe height={props.compact ? 260 : 360} answer={res()?.place ?? null} onApi={(a) => (api = a)} testid="spin-globe" />
          <button onClick={spin} disabled={busy()} class="vibrant absolute bottom-4 left-1/2 -translate-x-1/2 inline-flex items-center gap-2 rounded-full px-6 py-3 text-base font-bold text-primary-foreground shadow-xl disabled:opacity-60">
            <Globe2 class={`h-5 w-5 ${busy() ? "animate-spin" : ""}`} />{busy() ? "Spinning…" : res() ? "Spin again" : "Spin!"}</button>
        </div>
        <Show when={err()}><p role="status" class="text-sm text-muted-foreground">{err()}</p></Show>
        <Show when={res()?.place}>{(p) => (
          <div class="flex gap-3 rounded-2xl border p-3" data-testid="spin-result" role="status">
            <Show when={p().image}><img src={p().image} alt="" loading="lazy" class="h-20 w-28 shrink-0 rounded-xl object-cover" onError={(e) => (e.currentTarget.style.display = "none")} /></Show>
            <div class="min-w-0 flex-1">
              <div class="text-[11px] uppercase tracking-wide text-muted-foreground">{res()!.why}</div>
              <div class="font-display text-xl font-semibold leading-tight">{p().name}</div>
              <div class="text-xs text-muted-foreground"><Flag country={p().cc} class="mr-1" />{[p().city, p().country].filter(Boolean).join(", ")}{p().title ? ` · ${p().title}` : ""}</div>
              <div class="mt-2 flex flex-wrap gap-1.5 text-xs">
                <a href={earth(p())} target="_blank" rel="noopener" class="inline-flex items-center gap-1 rounded-full px-2.5 py-1 ring-1 ring-border hover:bg-muted"><Earth class="h-3.5 w-3.5" />Fly there</a>
                <a href={maps(p())} target="_blank" rel="noopener" class="inline-flex items-center gap-1 rounded-full px-2.5 py-1 ring-1 ring-border hover:bg-muted"><MapPin class="h-3.5 w-3.5" />Google Maps</a>
                <Show when={approved(s.data)}><Link to="/journeys" class="inline-flex items-center gap-1 rounded-full px-2.5 py-1 ring-1 ring-border hover:bg-muted">Plan a trip</Link></Show>
              </div>
            </div>
          </div>)}</Show>
      </CardContent>
    </Card>
  );
}

/** Today's mystery place: one photo, one pin, same for everyone. Shows your streak. */
export function PlaceOfTheDay() {
  const s = useSession();
  const t = useQuery(() => ({ queryKey: ["games-today", Boolean(s.data?.user)], queryFn: () => get(`${G}/today`, guest(s.data)), staleTime: 60_000, enabled: !s.isLoading }));
  const done = () => (t.data?.potd.guesses.length ?? 0) > 0 || Boolean(store.get(`ia-potd-${t.data?.day}`));
  const result = () => t.data?.potd.guesses[0] ?? store.get(`ia-potd-${t.data?.day}`);
  return (
    <Card data-testid="potd">
      <CardHeader title={<span class="flex items-center gap-2"><MapPin class="h-4 w-4 text-primary" />Place of the day</span>}
        subtitle="One mystery place a day. Where in the world is it?"
        action={<Show when={t.data?.streak}><span class="inline-flex items-center gap-1 rounded-full bg-ok-soft px-2.5 py-1 text-xs font-semibold text-ok-fg"><Flame class="h-3.5 w-3.5" />{t.data!.streak}-day streak</span></Show>} />
      <CardContent>
        <Show when={t.data?.potd.rounds[0]} fallback={<p class="text-sm text-muted-foreground">Today's place is on its way.</p>}>{(r) => (
          <div class="flex gap-3">
            <Show when={r().image} fallback={<div class="grid h-24 w-32 shrink-0 place-items-center rounded-xl bg-muted text-center text-xs font-semibold">{r().name}</div>}>
              <img src={r().image} alt="Today's mystery place" class="h-24 w-32 shrink-0 rounded-xl object-cover" onError={(e) => (e.currentTarget.style.display = "none")} /></Show>
            <div class="min-w-0 flex-1">
              <div class="text-xs text-muted-foreground">{r().title}{r().continent ? ` · somewhere in ${r().continent}` : ""}</div>
              <Show when={done()} fallback={<Link to="/games/guess" search={{ ctx: "potd" }} class="vibrant mt-2 inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-semibold text-primary-foreground"><Play class="h-4 w-4" />Pin it</Link>}>
                <div class="mt-1 font-semibold">{result()?.answer?.name}</div>
                <div class="text-sm">{n(result()?.score)} points · {n(result()?.km)} km off</div>
                <Link to="/games/guess" search={{ ctx: "potd" }} class="text-xs text-primary underline">See it again</Link>
              </Show>
            </div>
          </div>)}</Show>
      </CardContent>
    </Card>
  );
}

