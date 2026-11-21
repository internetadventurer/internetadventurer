/** Play: Spin the globe, Place of the day, Guess where, Higher or lower, live races with friends, challenges and boards. */
import { Link, useNavigate, useParams, useSearch } from "@tanstack/solid-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/solid-query";
import { createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import { ArrowUp, Check, Copy, Earth, MapPin, Play, Radio, RotateCcw, Swords, Timer, Trophy, Users } from "@lucide/solid";
import { PageHeader } from "~/components/Stat";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Flag } from "~/components/Flag";
import { GameGlobe, type GlobeApi, type Pt } from "~/components/GameGlobe";
import { loadShapes } from "~/components/Globe";
import { errText, get, post } from "~/lib/api";
import { approved, guest, LOGIN, useSession } from "~/lib/session";
import { earth, maps, PlaceOfTheDay, SpinTheGlobe, store } from "~/components/Play";
import { n } from "~/lib/utils";
import { useConfig } from "~/lib/config";
import { Safe } from "~/components/Safe";

const G = "/api/v1/public/games";
const tile = (score: number) => (score >= 4500 ? "🟩" : score >= 2500 ? "🟨" : score >= 800 ? "🟧" : "🟥");
const ARROW: Record<string, string> = { N: "↑", NE: "↗", E: "→", SE: "↘", S: "↓", SW: "↙", W: "←", NW: "↖" };

/** Rough centre of each country (from the globe's own shapes), so you can also guess with the keyboard. */
let centers: Promise<{ name: string; lat: number; lng: number }[]> | undefined;
const countryCenters = () => (centers ??= loadShapes().then((fc: any) => fc.features.map((f: any) => {
  const polys = f.geometry?.type === "MultiPolygon" ? f.geometry.coordinates : f.geometry ? [f.geometry.coordinates] : [];
  const ring = polys.map((p: any) => p[0]).sort((a: any, b: any) => b.length - a.length)[0] ?? [[0, 0]];
  const xs = ring.map((c: any) => c[0]), ys = ring.map((c: any) => c[1]);
  return { name: String(f.properties?.name ?? ""), lng: (Math.min(...xs) + Math.max(...xs)) / 2, lat: (Math.min(...ys) + Math.max(...ys)) / 2 };
}).filter((c: any) => c.name).sort((a: any, b: any) => a.name.localeCompare(b.name))));

function CountryPicker(props: { onPick: (p: Pt) => void }) {
  const q = useQuery(() => ({ queryKey: ["country-centers"], queryFn: countryCenters, staleTime: Infinity }));
  return (
    <label class="flex items-center gap-2 text-xs text-muted-foreground">Or pick a country
      <select aria-label="Guess a country" class="rounded-full border bg-card px-3 py-1.5 text-xs text-foreground"
        onChange={(e) => { const c = q.data?.find((x: any) => x.name === e.currentTarget.value); if (c) props.onPick({ lat: c.lat, lng: c.lng }); }}>
        <option value="">Choose…</option>
        <For each={q.data ?? []}>{(c) => <option value={c.name}>{c.name}</option>}</For>
      </select>
    </label>
  );
}

// ------------------------------------------------------------------------------------------- the hub ---
export default function Games() {
  const s = useSession();
  return (
    <>
      <PageHeader title={<>Play the <span class="vibrant-text">world</span></>}
        subtitle="Spin the globe for your next adventure, pin today's mystery place, guess where wonders are, and race friends live. Anyone can play; sign in to keep scores, streaks and challenges."
        actions={<Link to="/games/guess" search={{ ctx: "guess" }} class="vibrant inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold text-primary-foreground"><Play class="h-4 w-4" />Today's Guess where</Link>} />
      <div class="mb-6 grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Safe label="Spin the globe"><SpinTheGlobe /></Safe>
        <div class="space-y-6"><Safe label="Place of the day"><PlaceOfTheDay /></Safe><HigherLowerTeaser /></div>
      </div>
      <Safe label="Races"><Race signedIn={approved(s.data)} /></Safe>
      <Safe label="Boards"><Boards /></Safe>
    </>
  );
}

function HigherLowerTeaser() {
  return (
    <Card>
      <CardHeader title={<span class="flex items-center gap-2"><ArrowUp class="h-4 w-4 text-primary" />Higher or lower</span>}
        subtitle="Taller? Older? Farther north? How long can your streak run?" />
      <CardContent class="flex flex-wrap items-center gap-2">
        <Link to="/games/higher-lower" class="vibrant inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-semibold text-primary-foreground"><Play class="h-4 w-4" />Play</Link>
        <Link to="/games/guess" search={{ ctx: "practice" }} class="inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm ring-1 ring-border hover:bg-muted"><RotateCcw class="h-4 w-4" />Practice Guess where</Link>
      </CardContent>
    </Card>
  );
}

// -------------------------------------------------------------------------------------- Guess where ---
/** Play a set of rounds (today's, a practice game or a challenge): pin each place, see how far off you were. */
function GuessGame(props: { ctx: string; rounds: any[]; guesses: any[]; day?: string; title: string; signedIn: boolean; onFinished?: () => void }) {
  const qc = useQueryClient();
  const localKey = () => (props.day && !props.signedIn ? `ia-${props.ctx}-${props.day}` : "");
  const [results, setResults] = createSignal<any[]>(props.guesses.length ? props.guesses : (localKey() ? store.get(localKey()) ?? [] : []));
  const firstOpen = () => props.rounds.findIndex((r) => !results().some((g) => g.i === r.i));
  const [i, setI] = createSignal(Math.max(0, firstOpen()));
  const [pin, setPin] = createSignal<Pt | null>(null);
  const [err, setErr] = createSignal("");
  const [challenge, setChallenge] = createSignal("");
  const cur = () => props.rounds[i()];
  const res = () => results().find((g) => g.i === i());
  const finished = () => results().length >= props.rounds.length;
  const total = () => results().reduce((a, g) => a + g.score, 0);
  let api: GlobeApi | undefined;
  const submit = useMutation(() => ({
    mutationFn: () => post(`${G}/guess`, { ctx: props.ctx, i: i(), ...pin()! }),
    onSuccess: (r: any) => {
      const next = [...results().filter((g) => g.i !== i()), { ...r, i: i() }];
      setResults(next); setErr("");
      if (localKey()) store.set(localKey(), next);
      if (props.ctx === "potd" && !props.signedIn && props.day) store.set(`ia-potd-${props.day}`, { ...r, i: 0 });
      api?.fly(r.answer, 3);
      if (r.done) { qc.invalidateQueries({ queryKey: ["games-today"] }); qc.invalidateQueries({ queryKey: ["games-board"] }); props.onFinished?.(); }
    },
    onError: (e) => setErr(errText(e)),
  }));
  const next = () => { setPin(null); const o = firstOpen(); setI(o >= 0 ? o : i()); api?.reset(); };
  const share = () => `Internet Adventurer · ${props.title}\n${props.rounds.map((r) => tile(results().find((g) => g.i === r.i)?.score ?? 0)).join("")} ${n(total())}/${n(props.rounds.length * 5000)}\n${location.origin}/games`;
  const makeChallenge = async () => { try { const { id } = await post(`${G}/challenges`, { ctx: props.ctx }); setChallenge(`${location.origin}/games/challenge/${id}`); } catch (e) { setErr(errText(e)); } };
  return (
    <div class="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]" data-testid="guess-game">
      <div class="space-y-3">
        <GameGlobe height={480} pick={!res() && !finished()} guess={res() ? { lat: res().lat ?? pin()?.lat, lng: res().lng ?? pin()?.lng } : pin()}
          answer={res()?.answer ?? null} onPick={setPin} onApi={(a) => (api = a)} />
        <Show when={!res() && !finished()}>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <CountryPicker onPick={(p) => { setPin(p); api?.fly(p, 2.2); }} />
            <Button onClick={() => submit.mutate()} disabled={!pin() || submit.isPending} data-testid="guess-submit"><Check class="h-4 w-4" />{pin() ? "Lock in my guess" : "Click the globe to drop your pin"}</Button>
          </div>
        </Show>
        <Show when={err()}><p role="alert" class="text-sm text-bad">{err()}</p></Show>
      </div>
      <div class="space-y-4">
        <div class="flex gap-1.5" aria-label="Rounds">
          <For each={props.rounds}>{(r) => { const g = () => results().find((x) => x.i === r.i);
            return <button onClick={() => { setI(r.i); setPin(null); }} aria-label={`Round ${r.i + 1}`} aria-current={i() === r.i ? "step" : undefined}
              class={`h-8 flex-1 rounded-lg text-xs font-semibold ${i() === r.i ? "ring-2 ring-primary" : "ring-1 ring-border"} ${g() ? "bg-ok-soft text-ok-fg" : ""}`}>{g() ? n(g()!.score) : r.i + 1}</button>; }}</For>
        </div>
        <Show when={cur()}>{(r) => (
          <Card class="overflow-hidden">
            <Show when={r().image}><img src={r().image} alt="Where is this?" class="h-64 w-full object-cover" onError={(e) => (e.currentTarget.style.display = "none")} /></Show>
            <CardContent>
              <div class="text-xs uppercase tracking-wide text-muted-foreground">Round {r().i + 1} of {props.rounds.length} · {r().title}</div>
              <Show when={res()} fallback={<div class="font-display mt-1 text-2xl font-semibold">{r().name ? <>Where is <span class="vibrant-text">{r().name}</span>?</> : "Where was this photo taken?"}</div>}>
                <div class="font-display mt-1 text-2xl font-semibold" data-testid="guess-answer">{res().answer.name}</div>
                <div class="text-sm text-muted-foreground"><Flag country={res().answer.cc} class="mr-1" />{res().answer.country}</div>
                <div class="mt-3 flex items-baseline gap-3">
                  <span class="font-display text-4xl font-bold" data-testid="guess-score">{n(res().score)}</span>
                  <span class="text-sm text-muted-foreground">points · {n(res().km)} km off {res().km > 0 ? `· it was ${ARROW[res().dir] ?? ""} ${res().dir} of your pin` : "· bullseye!"}</span>
                </div>
                <div class="mt-3 flex flex-wrap gap-1.5 text-xs">
                  <a href={earth(res().answer)} target="_blank" rel="noopener" class="inline-flex items-center gap-1 rounded-full px-2.5 py-1 ring-1 ring-border hover:bg-muted"><Earth class="h-3.5 w-3.5" />Fly there</a>
                  <a href={maps(res().answer)} target="_blank" rel="noopener" class="inline-flex items-center gap-1 rounded-full px-2.5 py-1 ring-1 ring-border hover:bg-muted"><MapPin class="h-3.5 w-3.5" />Google Maps</a>
                </div>
                <Show when={!finished()}><Button class="mt-4" onClick={next}>Next place</Button></Show>
              </Show>
              <Show when={!res() && r().continent}><p class="mt-2 text-xs text-muted-foreground">Hint: it's in {r().continent}.</p></Show>
            </CardContent>
          </Card>)}</Show>
        <Show when={finished()}>
          <Card data-testid="guess-summary"><CardContent>
            <div class="text-xs uppercase tracking-wide text-muted-foreground">Final score</div>
            <div class="font-display text-5xl font-bold">{n(total())}<span class="text-lg text-muted-foreground"> / {n(props.rounds.length * 5000)}</span></div>
            <div class="mt-2 text-2xl tracking-widest">{props.rounds.map((r) => tile(results().find((g) => g.i === r.i)?.score ?? 0)).join("")}</div>
            <div class="mt-4 flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => navigator.clipboard?.writeText(share())}><Copy class="h-4 w-4" />Copy result</Button>
              <Show when={props.signedIn && !props.ctx.startsWith("challenge")}><Button size="sm" onClick={makeChallenge}><Swords class="h-4 w-4" />Challenge a friend</Button></Show>
              <Link to="/games/guess" search={{ ctx: "practice" }} reloadDocument class="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs ring-1 ring-border hover:bg-muted"><RotateCcw class="h-4 w-4" />Practice game</Link>
            </div>
            <Show when={challenge()}><div class="mt-3 rounded-xl bg-muted p-3 text-xs" role="status">Send this link: <a href={challenge()} class="break-all font-semibold text-primary underline" data-testid="challenge-link">{challenge()}</a>
              <button class="ml-2 underline" onClick={() => navigator.clipboard?.writeText(challenge())}>copy</button></div></Show>
            <Show when={!props.signedIn}><p class="mt-3 text-xs text-muted-foreground"><Link to={LOGIN} class="text-primary underline">Sign in</Link> to keep your score on the boards, build a streak and challenge friends.</p></Show>
          </CardContent></Card>
        </Show>
      </div>
    </div>
  );
}

/** /games/guess?ctx=guess|potd|practice */
/** @public loaded by name from the router */
export function GuessPage() {
  const search = useSearch({ strict: false }) as () => { ctx?: string };
  const s = useSession();
  const ctx = () => (["guess", "potd", "practice"].includes(search().ctx ?? "") ? search().ctx! : "guess");
  const today = useQuery(() => ({ queryKey: ["games-today", Boolean(s.data?.user)], queryFn: () => get(`${G}/today`, guest(s.data)), staleTime: 60_000, enabled: ctx() !== "practice" && !s.isLoading }));
  const practice = useQuery(() => ({ queryKey: ["games-practice"], queryFn: () => post(`${G}/practice`), staleTime: Infinity, gcTime: 0, enabled: ctx() === "practice" }));
  const data = () => ctx() === "practice" ? practice.data && { ctx: practice.data.ctx, rounds: practice.data.rounds, guesses: [] }
    : today.data && { ctx: ctx(), rounds: today.data[ctx()].rounds, guesses: today.data[ctx()].guesses, day: today.data.day };
  const title = () => ctx() === "potd" ? "Place of the day" : ctx() === "practice" ? "Guess where (practice)" : "Guess where · today";
  return (
    <>
      <PageHeader title={<>{title()}</>} crumbs={<Link to="/games" class="stamp">Play</Link>}
        subtitle={ctx() === "practice" ? "Five random places. Nothing counts; play as often as you like." : "Everyone gets the same places today. Pin each one; the closer, the more points (5,000 for a bullseye)."} />
      <Show when={data()} fallback={<p class="text-sm text-muted-foreground">Setting out the places…</p>}>{(d) =>
        <Show when={d().rounds.length} fallback={<p class="text-sm text-muted-foreground">The places are still loading. Try again in a minute.</p>}>
          <GuessGame ctx={d().ctx} rounds={d().rounds} guesses={d().guesses} day={d().day} title={title()} signedIn={approved(s.data)} /></Show>}</Show>
    </>
  );
}

/** /games/challenge/$id: play the exact rounds a friend played and see who's ahead. */
/** @public loaded by name from the router */
export function ChallengePage() {
  const params = useParams({ strict: false }) as () => { id: string };
  const s = useSession();
  const q = useQuery(() => ({ queryKey: ["challenge", params().id], queryFn: () => get(`${G}/challenges/${params().id}`) }));
  return (
    <>
      <PageHeader crumbs={<Link to="/games" class="stamp">Play</Link>}
        title={<>{q.data ? <>{q.data.from.name} challenges you</> : "A challenge"}</>}
        subtitle={q.data ? <>Their score to beat: <b>{n(q.data.score)}</b>. Same five places, your turn.</> : undefined} />
      <Show when={q.isError}><p class="text-sm text-muted-foreground">This challenge doesn't exist (or was removed).</p></Show>
      <Show when={q.data}>{(d) => <>
        <GuessGame ctx={d().ctx} rounds={d().rounds} guesses={d().guesses} title={`a challenge from ${d().from.name}`} signedIn={approved(s.data)} onFinished={() => q.refetch()} />
        <Show when={d().plays.length}><Card class="mt-6"><CardHeader title="Who took it on" /><CardContent>
          <ol class="space-y-1 text-sm"><For each={d().plays}>{(p: any, i) => <li class="flex justify-between"><span>{i() + 1}. {p.name}</span><b>{n(p.score)}</b></li>}</For></ol>
        </CardContent></Card></Show>
      </>}</Show>
    </>
  );
}

// ---------------------------------------------------------------------------------- Higher or lower ---
/** @public loaded by name from the router */
export function HigherLowerPage() {
  const s = useSession();
  const [run, setRun] = createSignal<any>(null);
  const [last, setLast] = createSignal<any>(null);
  const [err, setErr] = createSignal("");
  const [best, setBest] = createSignal<number>(store.get("ia-hl-best") ?? 0);
  const start = async () => { setErr(""); setLast(null); try { setRun(await post(`${G}/hl/start`)); } catch (e) { setErr(errText(e)); } };
  const answer = async (pick: "more" | "less") => {
    try {
      const r = await post(`${G}/hl/answer`, { id: run().id, pick });
      setLast(r);
      if (r.streak > best()) { setBest(r.streak); store.set("ia-hl-best", r.streak); }
      if (!r.over) setRun({ ...r.next, id: run().id });
      else setRun({ ...run(), over: true });
    } catch (e) { setErr(errText(e)); }
  };
  const Card2 = (p: { c: any; side: "a" | "b" }) => (
    <div class="relative overflow-hidden rounded-3xl border bg-card" data-testid={`hl-${p.side}`}>
      <Show when={p.c.image} fallback={<div class="h-48 w-full bg-gradient-to-br from-[var(--sec-a)] to-[var(--sec-b)]" />}>
        <img src={p.c.image} alt="" class="h-48 w-full object-cover" onError={(e) => (e.currentTarget.style.display = "none")} /></Show>
      <div class="p-4">
        <div class="text-xs text-muted-foreground"><Flag country={p.c.cc} class="mr-1" />{p.c.country} · {p.c.title}</div>
        <div class="font-display text-2xl font-semibold leading-tight">{p.c.name}</div>
        <div class="mt-2 text-lg font-bold">{p.c.value ?? "?"}</div>
      </div>
    </div>
  );
  return (
    <>
      <PageHeader crumbs={<Link to="/games" class="stamp">Play</Link>} title={<>Higher or <span class="vibrant-text">lower</span></>}
        subtitle="You see the first place's number. Is the second one more or less? One wrong answer ends the run."
        actions={<span class="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1.5 text-sm"><Trophy class="h-4 w-4" />Best {best()}</span>} />
      <Show when={run()} fallback={<Button size="lg" onClick={start} data-testid="hl-start"><Play class="h-5 w-5" />Start a run</Button>}>{(r) => <>
        <div class="mb-3 text-center text-sm text-muted-foreground"><span class="font-display text-3xl font-bold text-foreground" data-testid="hl-streak">{last()?.streak ?? r().streak}</span> in a row</div>
        <div class="grid gap-4 md:grid-cols-[1fr_auto_1fr] md:items-center">
          <Card2 c={r().a} side="a" />
          <div class="text-center font-display text-xl font-semibold">{r().ask}</div>
          <Card2 c={r().b} side="b" />
        </div>
        <Show when={last()}>{(l) => <p role="status" class={`mt-3 text-center text-sm font-semibold ${l().right ? "text-ok-fg" : "text-bad"}`}>{l().right ? "Right!" : "Not quite."} {l().revealed.name}: {l().revealed.value}</p>}</Show>
        <div class="mt-4 flex justify-center gap-3">
          <Show when={!r().over} fallback={<Button size="lg" onClick={start}><RotateCcw class="h-5 w-5" />Play again</Button>}>
            <Button size="lg" onClick={() => answer("more")}>{r().more}</Button>
            <Button size="lg" variant="outline" onClick={() => answer("less")}>{r().less}</Button>
          </Show>
        </div>
        <Show when={r().over && !approved(s.data)}><p class="mt-3 text-center text-xs text-muted-foreground"><Link to={LOGIN} class="text-primary underline">Sign in</Link> to put your best run on the daily board.</p></Show>
      </>}</Show>
      <Show when={err()}><p role="alert" class="mt-3 text-sm text-bad">{err()}</p></Show>
    </>
  );
}

// --------------------------------------------------------------------------------------------- races ---
function Race(props: { signedIn: boolean }) {
  const nav = useNavigate();
  const [code, setCode] = createSignal("");
  const [rounds, setRounds] = createSignal(5);
  const [secs, setSecs] = createSignal(30);
  const [err, setErr] = createSignal("");
  const cfg = useConfig();
  const lobby = useQuery(() => ({ queryKey: ["games-lobby"], queryFn: () => get(`${G}/lobby`), enabled: props.signedIn, refetchInterval: cfg.data?.play?.lobby_poll_ms ?? 5000 }));
  const create = async (invite?: string) => {
    try {
      const r = await post(`${G}/rooms`, { rounds: rounds(), seconds: secs() });
      if (invite) await post(`${G}/rooms/${r.code}/invite`, { to: invite }).catch(() => {});
      nav({ to: "/games/room/$code", params: { code: r.code } });
    } catch (e) { setErr(errText(e)); }
  };
  return (
    <Card class="mb-6" data-testid="race">
      <CardHeader title={<span class="flex items-center gap-2"><Swords class="h-4 w-4 text-primary" />Race friends live</span>}
        subtitle="Same places, same clock. Start a room, share the code, and the fastest, closest pins win." />
      <CardContent>
        <Show when={props.signedIn} fallback={<p class="text-sm text-muted-foreground"><Link to={LOGIN} class="text-primary underline">Sign in</Link> to race other explorers live, see who's playing now and send challenges.</p>}>
          <div class="grid gap-4 md:grid-cols-3">
            <div class="space-y-2">
              <div class="text-sm font-semibold">Start a room</div>
              <div class="flex gap-2 text-xs">
                <label class="flex items-center gap-1">Places <select aria-label="Rounds" class="rounded-full border bg-card px-2 py-1" value={rounds()} onChange={(e) => setRounds(Number(e.currentTarget.value))}>
                  <For each={[3, 5, 7, 10]}>{(x) => <option value={x}>{x}</option>}</For></select></label>
                <label class="flex items-center gap-1">Seconds <select aria-label="Seconds per place" class="rounded-full border bg-card px-2 py-1" value={secs()} onChange={(e) => setSecs(Number(e.currentTarget.value))}>
                  <For each={[20, 30, 45, 60]}>{(x) => <option value={x}>{x}</option>}</For></select></label>
              </div>
              <Button onClick={() => create()} disabled={cfg.data?.play?.rooms === false} data-testid="room-create"><Radio class="h-4 w-4" />New race room</Button>
              <Show when={cfg.data?.play?.rooms === false}><p class="text-xs text-muted-foreground">Live races are paused for now to keep costs down. Daily games and challenges still work.</p></Show>
            </div>
            <form class="space-y-2" onSubmit={(e) => { e.preventDefault(); const c = code().trim().toUpperCase(); if (c) nav({ to: "/games/room/$code", params: { code: c } }); }}>
              <div class="text-sm font-semibold">Join with a code</div>
              <input aria-label="Room code" maxlength={5} value={code()} onInput={(e) => setCode(e.currentTarget.value)} placeholder="ABCDE"
                class="w-32 rounded-full border bg-card px-3 py-1.5 font-mono uppercase tracking-widest" />
              <Button type="submit" variant="outline" size="sm">Join</Button>
            </form>
            <div class="space-y-2" data-testid="lobby">
              <div class="flex items-center gap-1.5 text-sm font-semibold"><Users class="h-4 w-4" />Live now</div>
              <For each={lobby.data?.invites ?? []}>{(i: any) => (
                <Link to="/games/room/$code" params={{ code: i.code }} class="flex items-center justify-between rounded-xl bg-ok-soft px-3 py-2 text-xs font-semibold text-ok-fg">{i.from} invited you to race<span>Join →</span></Link>)}</For>
              <For each={lobby.data?.rooms ?? []}>{(r: any) => (
                <Link to="/games/room/$code" params={{ code: r.code }} class="flex items-center justify-between rounded-xl px-3 py-2 text-xs ring-1 ring-border">Your room {r.code} · {r.players} in<span>{r.state === "lobby" ? "waiting" : `place ${r.round + 1}/${r.n}`}</span></Link>)}</For>
              <For each={lobby.data?.live ?? []} fallback={<p class="text-xs text-muted-foreground">Nobody else is playing right now. Start a room and share the code.</p>}>{(l: any) => (
                <div class="flex items-center justify-between gap-2 text-xs">
                  <span class="flex items-center gap-2"><span class="h-2 w-2 rounded-full bg-[#5FAF7E]" />{l.name}{l.playing ? " · in a race" : ""}</span>
                  <button class="rounded-full px-2.5 py-1 ring-1 ring-border hover:bg-muted" onClick={() => create(l.id)}>Race them</button>
                </div>)}</For>
            </div>
          </div>
          <Show when={err()}><p role="alert" class="mt-2 text-sm text-bad">{err()}</p></Show>
        </Show>
      </CardContent>
    </Card>
  );
}

/** /games/room/$code: the live race. Polls every 2 s (every second near a deadline). */
/** @public loaded by name from the router */
export function RoomPage() {
  const params = useParams({ strict: false }) as () => { code: string };
  const s = useSession();
  const [pin, setPin] = createSignal<Pt | null>(null);
  const [err, setErr] = createSignal("");
  const [now, setNow] = createSignal(Date.now());
  const tick = setInterval(() => setNow(Date.now()), 250);
  onCleanup(() => clearInterval(tick));
  const code = () => params().code.toUpperCase();
  const cfg = useConfig();
  const q = useQuery(() => ({ queryKey: ["room", code()], queryFn: () => get(`${G}/rooms/${code()}`), enabled: approved(s.data), refetchInterval: cfg.data?.play?.room_poll_ms ?? 1500, retry: false }));
  const v = () => q.data;
  const skew = createMemo(() => (v()?.now ? v()!.now - Date.now() : 0));
  const left = () => (v()?.deadline ? Math.max(0, Math.ceil((v()!.deadline - (now() + skew())) / 1000)) : null);
  const me = () => v()?.players?.find((p: any) => p.you);
  let lastRound = -1;
  const roundKey = () => { const r = v()?.round ?? -1; if (r !== lastRound) { lastRound = r; setPin(null); } return r; };
  const act = async (path: string, body?: any) => { setErr(""); try { await post(`${G}/rooms/${code()}/${path}`, body); await q.refetch(); } catch (e) { setErr(errText(e)); } };
  const others = () => (v()?.players ?? []).filter((p: any) => !p.you && p.guess).map((p: any) => ({ lat: p.guess.lat, lng: p.guess.lng, label: p.name }));
  const invite = () => `${location.origin}/games/room/${code()}`;
  return (
    <>
      <PageHeader crumbs={<Link to="/games" class="stamp">Play</Link>} title={<>Race <span class="font-mono tracking-widest">{code()}</span></>}
        subtitle="Share the code or the link. Points for distance, a bonus for speed."
        actions={<Button variant="outline" onClick={() => navigator.clipboard?.writeText(invite())}><Copy class="h-4 w-4" />Copy invite link</Button>} />
      <Show when={approved(s.data)} fallback={<p class="text-sm"><Link to={LOGIN} class="text-primary underline">Sign in</Link> to join this race.</p>}>
        <Show when={!q.isError} fallback={<p class="text-sm text-muted-foreground">There's no race with that code. Check it, or start a new one from <Link to="/games" class="text-primary underline">Play</Link>.</p>}>
          <Show when={v()}>{(d) => (
            <Show when={d().joined} fallback={
              <Card><CardContent class="space-y-3"><p>{d().players} explorer{d().players === 1 ? "" : "s"} in this room · {d().rounds} places · {d().state === "lobby" ? "not started yet" : d().state === "done" ? "finished" : "in progress"}</p>
                <Show when={d().state !== "done"}><Button onClick={() => act("join")} data-testid="room-join"><Users class="h-4 w-4" />Join the race</Button></Show></CardContent></Card>}>
              <div class="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]" data-testid="room" data-state={d().state} data-round={roundKey()}>
                <div class="space-y-3">
                  <Show when={d().state !== "lobby"}>
                    <GameGlobe height={460} pick={d().state === "question" && !me()?.answered} guess={me()?.guess ?? pin()} answer={d().answer} others={others()} onPick={setPin} />
                  </Show>
                  <Show when={d().state === "lobby"}>
                    <Card><CardContent class="space-y-3">
                      <div class="font-display text-2xl font-semibold">Waiting for players…</div>
                      <p class="text-sm text-muted-foreground">Code <b class="font-mono tracking-widest">{d().code}</b> · {d().rounds} places · {d().seconds} seconds each.</p>
                      <Show when={d().host} fallback={<p class="text-sm">The host starts the race when everyone's in.</p>}>
                        <Button size="lg" onClick={() => act("start")} data-testid="room-start"><Play class="h-5 w-5" />Start the race</Button></Show>
                    </CardContent></Card>
                  </Show>
                  <Show when={d().state === "question" && !me()?.answered}>
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <CountryPicker onPick={setPin} />
                      <Button onClick={() => act("answer", pin())} disabled={!pin()} data-testid="room-answer"><Check class="h-4 w-4" />Lock in</Button>
                    </div>
                  </Show>
                  <Show when={d().state === "question" && me()?.answered}><p class="text-sm text-muted-foreground" role="status">Locked in. Waiting for the others…</p></Show>
                  <Show when={err()}><p role="alert" class="text-sm text-bad">{err()}</p></Show>
                </div>
                <div class="space-y-4">
                  <Show when={d().question}>{(r) => (
                    <Card class="overflow-hidden">
                      <Show when={r().image}><img src={r().image} alt="Where is this?" class="h-56 w-full object-cover" onError={(e) => (e.currentTarget.style.display = "none")} /></Show>
                      <CardContent>
                        <div class="flex items-center justify-between text-xs uppercase tracking-wide text-muted-foreground">
                          <span>Place {d().round + 1} of {d().rounds} · {r().title}</span>
                          <Show when={left() != null}><span class="inline-flex items-center gap-1 font-bold text-foreground"><Timer class="h-3.5 w-3.5" />{left()}s</span></Show>
                        </div>
                        <Show when={d().answer} fallback={<div class="font-display mt-1 text-2xl font-semibold">{r().name ? <>Where is {r().name}?</> : "Where was this photo taken?"}</div>}>
                          <div class="font-display mt-1 text-2xl font-semibold">{d().answer.name}</div>
                          <div class="text-sm text-muted-foreground"><Flag country={d().answer.cc} class="mr-1" />{d().answer.country} · next place in {left()}s</div>
                        </Show>
                      </CardContent>
                    </Card>)}</Show>
                  <Show when={d().state === "done"}>
                    <Card><CardContent><div class="font-display text-3xl font-semibold" data-testid="room-winner">🏆 {d().players[0]?.name} wins</div>
                      <ol class="mt-2 space-y-1 text-sm"><For each={d().results ?? []}>{(a: any, i) => <li>{i() + 1}. {a.name}, {a.country}</li>}</For></ol>
                      <Link to="/games" class="mt-3 inline-block text-sm text-primary underline">Back to Play</Link></CardContent></Card>
                  </Show>
                  <Card><CardHeader title="Scoreboard" /><CardContent>
                    <ol class="space-y-1.5" data-testid="room-players">
                      <For each={d().players}>{(p: any) => (
                        <li class={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm ${p.you ? "bg-muted" : ""}`}>
                          <span class="flex min-w-0 items-center gap-2"><b>{p.rank}</b>
                            <span class={`h-2 w-2 shrink-0 rounded-full ${p.online ? "bg-[#5FAF7E]" : "bg-border"}`} title={p.online ? "online" : "away"} />
                            <span class="truncate">{p.name}{p.you ? " (you)" : ""}</span>
                            <Show when={d().state === "question" && p.answered}><Check class="h-3.5 w-3.5 text-ok-fg" /></Show></span>
                          <span class="tabular-nums">{n(p.score)}<Show when={p.guess}> <span class="text-xs text-muted-foreground">+{n(p.guess.score)}</span></Show></span>
                        </li>)}</For>
                    </ol>
                  </CardContent></Card>
                </div>
              </div>
            </Show>)}</Show>
        </Show>
      </Show>
    </>
  );
}

// -------------------------------------------------------------------------------------------- boards ---
function Boards() {
  const [game, setGame] = createSignal<"guess" | "potd" | "hl">("guess");
  const [span, setSpan] = createSignal<"day" | "week" | "all">("day");
  const s = useSession();
  const q = useQuery(() => ({ queryKey: ["games-board", game(), span(), Boolean(s.data?.user)], queryFn: () => get(`${G}/boards`, { game: game(), span: span(), ...guest(s.data) }), staleTime: 30_000, enabled: !s.isLoading }));
  const chip = (on: boolean) => `rounded-full px-3 py-1.5 text-xs font-medium ${on ? "aurora" : "ring-1 ring-border text-muted-foreground hover:bg-muted"}`;
  return (
    <Card data-testid="boards">
      <CardHeader title={<span class="flex items-center gap-2"><Trophy class="h-4 w-4 text-primary" />Boards</span>}
        subtitle={game() === "hl" ? "Longest higher-or-lower run." : "Daily games: your first finished play counts. Private explorers show as “An explorer”."} />
      <CardContent>
        <div class="mb-3 flex flex-wrap gap-1.5">
          <For each={[["guess", "Guess where"], ["potd", "Place of the day"], ["hl", "Higher or lower"]] as const}>{([k, l]) => <button class={chip(game() === k)} onClick={() => setGame(k)}>{l}</button>}</For>
          <span class="mx-1 w-px bg-border" />
          <For each={[["day", "Today"], ["week", "This week"], ["all", "All time"]] as const}>{([k, l]) => <button class={chip(span() === k)} onClick={() => setSpan(k)}>{l}</button>}</For>
        </div>
        <ol class="divide-y">
          <For each={q.data?.rows ?? []} fallback={<p class="py-3 text-sm text-muted-foreground">No scores yet{span() === "day" ? " today" : ""}. Be the first.</p>}>{(r: any) => (
            <li class={`flex items-center justify-between gap-2 py-2 text-sm ${r.you ? "font-semibold" : ""}`}>
              <span class="flex min-w-0 items-center gap-2"><span class="w-6 text-right tabular-nums text-muted-foreground">{r.rank}</span>
                <Show when={r.photo}><img src={r.photo} alt="" class="h-6 w-6 rounded-full" /></Show>
                <Show when={r.handle} fallback={<span>{r.name}</span>}><Link to="/users/$handle" params={{ handle: r.handle }} class="truncate hover:underline">{r.name}</Link></Show>
                <Show when={r.you}><span class="text-xs text-muted-foreground">(you)</span></Show></span>
              <span class="tabular-nums">{n(r.score)}</span>
            </li>)}</For>
        </ol>
        <Show when={q.data?.you && q.data.you.rank > 30}><p class="mt-2 text-xs text-muted-foreground">You're #{q.data.you.rank} of {q.data.players} with {n(q.data.you.score)}.</p></Show>
      </CardContent>
    </Card>
  );
}
