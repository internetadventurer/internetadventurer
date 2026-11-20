/**
 * /timeline: your months at a glance (check-ins and visits per day), and any day's visits: where you stayed, how sure we
 * are and why, fixed or added by hand. "Replay this day" opens the full day view.
 */
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { Link } from "@tanstack/solid-router";
import { createSignal, For, Show } from "solid-js";
import { ChevronLeft, ChevronRight, Search } from "@lucide/solid";
import { errText, get, patch, post } from "~/lib/api";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Skeleton } from "~/components/ui/skeleton";
import { PageHeader } from "~/components/Stat";

const ym = (d: Date) => d.toISOString().slice(0, 7);
const shift = (m: string, by: number) => { const [y, mo] = m.split("-").map(Number); return ym(new Date(Date.UTC(y, mo - 1 + by, 1))); };
const hm = (t: number) => new Date(t * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const dur = (s: number) => (s < 3600 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`);

export default function Timeline() {
  const qc = useQueryClient();
  const [month, setMonth] = createSignal(ym(new Date())), [day, setDay] = createSignal<string | null>(null), [msg, setMsg] = createSignal("");
  const m = useQuery(() => ({ queryKey: ["timeline", month()], queryFn: () => get("/api/v1/timeline", { month: month() }) }));
  const [visits, setVisits] = createSignal<any[] | null>(null), [pics, setPics] = createSignal<any[]>([]);
  const bounds = (d: string) => { const lo = Date.parse(`${d}T00:00:00Z`) / 1000; return { from: lo - 14 * 3600, to: lo + 38 * 3600 }; };   // any time zone's version of that day
  const open = async (d: string) => {
    setDay(d); setVisits(null);
    const b = bounds(d);
    const r = await get("/api/v1/visits", b).catch(() => ({ visits: [] }));
    get("/api/v1/photo-libraries/photos", b).then((p) => setPics(p.photos.filter((x: any) => new Date(x.taken_at * 1000).toISOString().slice(0, 10) === d))).catch(() => setPics([]));
    setVisits(r.visits.filter((v: any) => new Date(v.start_t * 1000).toISOString().slice(0, 10) === d || new Date(v.end_t * 1000).toISOString().slice(0, 10) === d));
  };
  const find = async () => {
    setMsg("Looking through your points…");
    const lo = Date.parse(`${month()}-01T00:00:00Z`) / 1000, hi = Date.parse(`${shift(month(), 1)}-01T00:00:00Z`) / 1000;
    try { const r = await post(`/api/v1/points/visits?from=${lo}&to=${hi}`); setMsg(`Found ${r.stays} ${r.stays === 1 ? "visit" : "visits"} this month${r.kept ? `, keeping ${r.kept} you fixed` : ""}.`); }
    catch (e) { setMsg(errText(e)); }
    qc.invalidateQueries({ queryKey: ["timeline", month()] });
    if (day()) open(day()!);
  };
  const first = () => new Date(`${month()}-01T00:00:00Z`).getUTCDay();
  const length = () => new Date(Date.UTC(Number(month().slice(0, 4)), Number(month().slice(5)), 0)).getUTCDate();
  const byDate = () => new Map((m.data?.days ?? []).map((d: any) => [d.date, d]));

  return (
    <>
      <PageHeader title={<>Your <span class="vibrant-text">timeline</span></>} subtitle="Every day you've been somewhere: check-ins and the visits found in your location history. Fix any visit and your answer wins." />
      <AskBox />
      <PhotoMemories />
      <div class="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
        <Card data-testid="timeline-month"><CardHeader title={new Date(`${month()}-01T00:00:00Z`).toLocaleDateString([], { month: "long", year: "numeric", timeZone: "UTC" })}
          action={<div class="flex gap-1">
            <Button size="icon" variant="ghost" aria-label="Previous month" onClick={() => { setMonth(shift(month(), -1)); setDay(null); }}><ChevronLeft class="h-4 w-4" /></Button>
            <Button size="icon" variant="ghost" aria-label="Next month" onClick={() => { setMonth(shift(month(), 1)); setDay(null); }}><ChevronRight class="h-4 w-4" /></Button></div>} />
          <CardContent>
            <Show when={m.data} fallback={<Skeleton class="h-64" />}>
              <div class="grid grid-cols-7 gap-1 text-center text-xs">
                <For each={["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]}>{(d) => <div class="py-1 text-muted-foreground">{d}</div>}</For>
                <For each={Array.from({ length: first() })}>{() => <div />}</For>
                <For each={Array.from({ length: length() }, (_, i) => `${month()}-${String(i + 1).padStart(2, "0")}`)}>{(d) => {
                  const info = () => byDate().get(d) as any;
                  return <button type="button" aria-label={`${d}${info() ? `: ${info().checkins} check-ins, ${info().visits} visits` : ""}`}
                    class={`aspect-square rounded-lg p-1 text-left ring-1 transition ${day() === d ? "ring-primary" : "ring-transparent hover:ring-border"} ${info() ? "bg-primary/10" : ""}`}
                    onClick={() => open(d)}>
                    <div class="font-medium">{Number(d.slice(8))}</div>
                    <Show when={info()}><div class="truncate text-[10px] text-muted-foreground">{info().cities?.[0] ?? `${info().visits} visits`}</div></Show>
                  </button>; }}</For>
              </div>
            </Show>
            <div class="mt-3 flex items-center gap-2"><Button size="sm" variant="outline" onClick={find}><Search class="h-3.5 w-3.5" />Find visits this month</Button>
              <Show when={msg()}><span role="status" class="text-xs">{msg()}</span></Show></div>
          </CardContent></Card>

        <Card data-testid="timeline-day"><CardHeader title={day() ?? "Pick a day"} subtitle={day() ? <Link to="/day" search={{ date: day()! } as any} class="text-primary hover:underline">Replay this day →</Link> : "Days with something on them are tinted."} />
          <CardContent class="text-sm">
            <Show when={day()}>
              <Show when={visits()} fallback={<Skeleton class="h-32" />}>
                <ul class="divide-y"><For each={visits()} fallback={<li class="py-2 text-muted-foreground">No visits found this day. Use "Find visits this month", or add one.</li>}>{(v: any) => <VisitRow v={v} onSaved={() => open(day()!)} />}</For></ul>
              </Show>
              <Show when={pics().length}>
                <div class="mt-3" data-testid="timeline-photos"><p class="mb-1 text-xs text-muted-foreground">Photos from your library</p>
                  <div class="grid grid-cols-4 gap-1"><For each={pics()}>{(p: any) => <a href={p.open_url} target="_blank" rel="noopener" title={p.city ?? ""}
                    class="block aspect-square overflow-hidden rounded-lg bg-muted">{p.thumb ? <img src={p.thumb} alt={p.city ? `Photo in ${p.city}` : "Photo"} loading="lazy" class="h-full w-full object-cover" />
                      : <span class="flex h-full items-center justify-center text-[10px] text-muted-foreground">{hm(p.taken_at)}</span>}</a>}</For></div></div>
              </Show>
              <AddVisit day={day()!} onSaved={() => { open(day()!); qc.invalidateQueries({ queryKey: ["timeline", month()] }); }} />
            </Show>
          </CardContent></Card>
      </div>
    </>
  );
}

function VisitRow(p: { v: any; onSaved: () => void }) {
  const [editing, setEditing] = createSignal(false), [name, setName] = createSignal(p.v.name ?? ""), [err, setErr] = createSignal("");
  const save = async () => { try { await patch(`/api/v1/visits/${p.v.id}`, { name: name() }); setEditing(false); p.onSaved(); } catch (e) { setErr(errText(e)); } };
  return (
    <li class="py-2" data-testid="visit">
      <div class="flex flex-wrap items-center gap-2">
        <span class="tabular-nums text-muted-foreground">{hm(p.v.start_t)}–{hm(p.v.end_t)}</span>
        <b>{p.v.name ?? "Somewhere"}</b>{p.v.city ? <span class="text-muted-foreground">{p.v.city}</span> : null}
        <span class="text-xs text-muted-foreground">{dur(p.v.end_t - p.v.start_t)}</span>
        <span class={`rounded-full px-2 py-0.5 text-[10px] ${p.v.confidence >= 0.9 ? "bg-primary/15" : p.v.confidence >= 0.5 ? "bg-muted" : "bg-warn/15"}`}>{Math.round(p.v.confidence * 100)}% sure</span>
        <button type="button" class="ml-auto text-xs text-primary hover:underline" onClick={() => setEditing(!editing())}>Fix</button>
      </div>
      <p class="text-xs text-muted-foreground">{p.v.reason}</p>
      <Show when={editing()}>
        <form class="mt-1 flex gap-2" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <Input aria-label="Where you were" value={name()} onInput={(e) => setName(e.currentTarget.value)} maxlength={120} />
          <Button size="sm" type="submit" disabled={!name().trim()}>Save</Button></form>
        <Show when={err()}><p class="text-xs text-bad">{err()}</p></Show>
      </Show>
    </li>
  );
}

function AddVisit(p: { day: string; onSaved: () => void }) {
  const [open, setOpen] = createSignal(false), [name, setName] = createSignal(""), [from, setFrom] = createSignal("12:00"), [to, setTo] = createSignal("13:00");
  const [err, setErr] = createSignal("");
  const save = () => {
    if (!navigator.geolocation) return setErr("Location isn't available here.");
    // a visit added by hand needs where it was: use where you are now, or fix the place after
    navigator.geolocation.getCurrentPosition(async (pos) => {
      const t = (hhmm: string) => Math.floor(new Date(`${p.day}T${hhmm}:00`).getTime() / 1000);
      try { await post("/api/v1/visits", { name: name(), start_t: t(from()), end_t: t(to()), lat: pos.coords.latitude, lng: pos.coords.longitude }); setOpen(false); setName(""); p.onSaved(); }
      catch (e) { setErr(errText(e)); }
    }, () => setErr("Share your location to place it, then rename it if needed."));
  };
  return (
    <div class="mt-3">
      <Show when={open()} fallback={<button type="button" class="text-xs text-primary hover:underline" onClick={() => setOpen(true)}>Add a visit by hand</button>}>
        <div class="flex flex-wrap items-center gap-2">
          <Input aria-label="Place name" placeholder="Where were you?" value={name()} onInput={(e) => setName(e.currentTarget.value)} class="max-w-56" />
          <input type="time" aria-label="From" class="rounded-full border bg-card px-2 py-1 text-xs" value={from()} onInput={(e) => setFrom(e.currentTarget.value)} />
          <input type="time" aria-label="To" class="rounded-full border bg-card px-2 py-1 text-xs" value={to()} onInput={(e) => setTo(e.currentTarget.value)} />
          <Button size="sm" disabled={!name().trim()} onClick={save}>Add</Button>
        </div>
        <Show when={err()}><p class="text-xs text-bad">{err()}</p></Show>
      </Show>
    </div>
  );
}

/** Ask your history: exact answers from your own check-ins and visits, with the records behind them. */
function AskBox() {
  const [q, setQ] = createSignal(""), [a, setA] = createSignal<any>(null), [busy, setBusy] = createSignal(false);
  const run = async (e: Event) => {
    e.preventDefault(); if (!q().trim()) return;
    setBusy(true);
    try { setA(await get("/api/v1/ask", { q: q() })); } catch (x) { setA({ text: errText(x), items: [] }); } finally { setBusy(false); }
  };
  return (
    <Card class="mb-6" data-testid="ask"><CardContent class="space-y-3 pt-5 text-sm">
      <form class="flex gap-2" onSubmit={run}>
        <Input aria-label="Ask your history" placeholder="When was I last in Kyoto? · Every park in Madrid · Where was I on 2019-07-14?" value={q()} onInput={(e) => setQ(e.currentTarget.value)} maxlength={200} />
        <Button type="submit" disabled={busy() || !q().trim()}>Ask</Button>
      </form>
      <Show when={a()}>{(r) => <div>
        <p role="status" class="font-medium">{r().text}</p>
        <Show when={r().items.length}><ul class="mt-2 max-h-64 space-y-1 overflow-auto text-xs"><For each={r().items}>{(i: any) =>
          <li>{i.label}{i.detail ? <span class="text-muted-foreground"> · {i.detail}</span> : null}{i.when ? <span class="text-muted-foreground"> · {new Date(i.when * 1000).toISOString().slice(0, 10)}</span> : null}</li>}</For></ul></Show>
      </div>}</Show>
    </CardContent></Card>
  );
}

/** Memories (on this day, and earlier visits near where you are) and search by what's in a photo. */
function PhotoMemories() {
  const m = useQuery(() => ({ queryKey: ["photo-memories"], queryFn: () => get("/api/v1/photo-libraries/memories") }));
  const [q, setQ] = createSignal(""), [found, setFound] = createSignal<any>(null);
  const tile = (p: any) => <a href={p.open_url ?? undefined} target="_blank" rel="noopener" class="block aspect-square overflow-hidden rounded-lg bg-muted">
    {p.thumb ? <img src={p.thumb} alt={p.city ? `Photo in ${p.city}` : "Photo"} loading="lazy" class="h-full w-full object-cover" />
      : <span class="flex h-full items-center justify-center text-[10px] text-muted-foreground">{new Date(p.taken_at * 1000).toISOString().slice(0, 10)}</span>}</a>;
  const has = () => (m.data?.on_this_day?.length ?? 0) + (m.data?.here_before?.length ?? 0) > 0;
  return (
    <Show when={m.data}>
      <Card class="mb-6" data-testid="memories"><CardContent class="space-y-3 pt-5 text-sm">
        <Show when={has()}>
          <For each={m.data.on_this_day}>{(g: any) => <div><p class="mb-1 font-medium">{g.years_ago === 1 ? "A year ago today" : `${g.years_ago} years ago today`}</p>
            <div class="grid grid-cols-6 gap-1 md:grid-cols-12"><For each={g.items}>{tile}</For></div></div>}</For>
          <Show when={m.data.here_before.length}><div><p class="mb-1 font-medium">You've been here before</p>
            <div class="grid grid-cols-6 gap-1 md:grid-cols-12"><For each={m.data.here_before}>{tile}</For></div></div></Show>
        </Show>
        <form class="flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (q().trim().length < 2) return;
          try { setFound(await get("/api/v1/photo-libraries/search", { q: q() })); } catch (x) { setFound({ results: [], note: errText(x) }); } }}>
          <Input aria-label="Search your photos" placeholder="Search your photos: beach, cathedral, snow…" value={q()} onInput={(e) => setQ(e.currentTarget.value)} maxlength={100} />
          <Button type="submit" variant="outline" disabled={q().trim().length < 2}>Search</Button>
        </form>
        <Show when={found()}>{(f) => <div>
          <Show when={f().note}><p role="status" class="text-xs text-muted-foreground">{f().note}</p></Show>
          <div class="grid grid-cols-6 gap-1 md:grid-cols-12"><For each={f().results}>{tile}</For></div></div>}</Show>
      </CardContent></Card>
    </Show>
  );
}
