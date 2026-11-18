/**
 * /plans and /plans/$id: the planner. A trip is a destination and dates, an agenda of days (stops, notes and travel,
 * plus ideas not yet on a day) and a checklist (packing, bookings, anything else). Start from scratch, from a saved route
 * plan (/journeys) or from a tour; share it with people from your circles, who edit the agenda and checklist with you.
 *
 * Offline-friendly: the trip is kept on this device (the service worker serves the last copy with no connection), and
 * changes made offline wait on this device and are sent when the connection is back. Print it for a paper copy.
 */
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { Link, useNavigate, useParams } from "@tanstack/solid-router";
import { createEffect, createMemo, createSignal, For, onCleanup, onSettled, Show } from "solid-js";
import { ArrowDown, ArrowUp, CalendarDays, Check, Map as MapIcon, Plane, Printer, Route as RouteIcon, Share2, StickyNote, ThumbsUp, Trash2, Users, WifiOff } from "@lucide/solid";
import { del, errText, get, patch, post, put } from "~/lib/api";
import { directionLinks } from "~/lib/gmaps";
import { approved, useSession } from "~/lib/session";
import { n } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Badge } from "~/components/ui/badge";
import { Skeleton } from "~/components/ui/skeleton";
import { PageHeader } from "~/components/Stat";
import { ExportLinks, viewOf } from "~/components/ExportLinks";
import { GoogleMapsShare } from "~/components/GoogleMapsShare";
import { BestTime } from "~/components/BestTime";
import { PlaceSearch, type Picked } from "~/components/PlaceSearch";
import { Flag } from "~/components/Flag";

const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const LIST_NAME: Record<string, string> = { packing: "Packing", bookings: "Bookings", todo: "To do" };
const PRECISION: Record<string, string> = { none: "shares nothing with you", country: "shares countries", city: "shares countries and their home city", place: "shares places" };
const dayLabel = (d: { n: number; date: string | null }) => d.date
  ? `Day ${d.n} · ${new Date(`${d.date}T12:00:00Z`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}` : `Day ${d.n}`;
const span = (t: any) => t.start_date ? `${t.start_date}${t.end_date && t.end_date !== t.start_date ? ` → ${t.end_date}` : ""} · ${t.days} days` : `${t.days} days, no dates yet`;
const Avatar = (p: { who: any }) => <span class="inline-flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-xs font-semibold" title={p.who?.name}>
  <Show when={p.who?.photo} fallback={(p.who?.name ?? "?").slice(0, 1)}><img src={p.who.photo} alt="" class="h-full w-full object-cover" /></Show></span>;

/** Your trips and a new one. */
export default function Plans() {
  const ses = useSession();
  const navigate = useNavigate();
  const q = useQuery(() => ({ queryKey: ["plans"], queryFn: () => get("/api/v1/plans") }));
  const [saved, setSaved] = createSignal<any[]>([]);
  createEffect(() => approved(ses.data), (ok) => { if (ok) get("/api/v1/journeys/plans").then((r) => setSaved(r.plans ?? [])).catch(() => setSaved([])); });
  const [dest, setDest] = createSignal<Picked | null>(null), [title, setTitle] = createSignal(""), [start, setStart] = createSignal(""), [end, setEnd] = createSignal("");
  const [days, setDays] = createSignal(3), [from, setFrom] = createSignal(""), [err, setErr] = createSignal(""), [busy, setBusy] = createSignal(false);
  const create = async (e: Event) => {
    e.preventDefault(); setErr(""); setBusy(true);
    const d = dest(), place = d?.ref?.startsWith("place:") ? d.ref.slice(6) : null;
    try {
      const r = await post("/api/v1/plans", { title: title() || undefined, place, destination: d && !place ? d.name : undefined, start_date: start() || undefined,
        end_date: end() || undefined, days: start() ? undefined : days(), from_plan: from() || undefined });
      navigate({ to: "/plans/$id", params: { id: r.id } });
    } catch (x) { setErr(errText(x)); } finally { setBusy(false); }
  };
  return (
    <div class="space-y-6" data-testid="plans">
      <PageHeader title={<>Trip <span class="vibrant-text">planner</span></>}
        subtitle="Day-by-day agendas and checklists for the trips you're planning, alone or with people from your circles. Works offline once opened, prints on paper, and opens any day in Google Maps."
        actions={<Link to="/tours" class="text-sm font-medium">Tours →</Link>} />
      <Card class="relative focus-within:z-20"><CardHeader title="Plan a trip" subtitle="A destination and dates, or start from a route you saved on Next journeys" />
        <CardContent>
          <form onSubmit={create} class="grid gap-3 md:grid-cols-2" data-testid="new-trip">
            <div class="space-y-1"><span class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Where</span>
              <Show when={dest()} fallback={<PlaceSearch label="Destination" placeholder="A country, region or city" allowText onPick={setDest} />}>
                <div class="flex items-center gap-2 text-sm"><Flag cc={dest()!.cc} /><b>{dest()!.name}</b>
                  <button type="button" class="text-xs text-muted-foreground underline" onClick={() => setDest(null)}>change</button></div></Show></div>
            <label class="space-y-1"><span class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Name (optional)</span>
              <Input aria-label="Trip name" placeholder="Autumn in the mountains" value={title()} onInput={(e) => setTitle(e.currentTarget.value)} /></label>
            <div class="flex flex-wrap items-end gap-2">
              <label class="space-y-1"><span class="block text-xs font-semibold uppercase tracking-wider text-muted-foreground">From</span>
                <Input type="date" aria-label="Start date" value={start()} onInput={(e) => setStart(e.currentTarget.value)} class="w-40" /></label>
              <label class="space-y-1"><span class="block text-xs font-semibold uppercase tracking-wider text-muted-foreground">To</span>
                <Input type="date" aria-label="End date" value={end()} min={start()} onInput={(e) => setEnd(e.currentTarget.value)} class="w-40" /></label>
              <Show when={!start()}><label class="space-y-1"><span class="block text-xs font-semibold uppercase tracking-wider text-muted-foreground">Or days</span>
                <Input type="number" min="1" max="183" aria-label="Number of days" value={String(days())} onInput={(e) => setDays(Number(e.currentTarget.value) || 1)} class="w-24" /></label></Show>
            </div>
            <label class="space-y-1"><span class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Start from</span>
              <select aria-label="Start from a saved route" class="block h-9 w-full rounded-full border bg-card px-3 text-sm" value={from()} onChange={(e) => setFrom(e.currentTarget.value)}>
                <option value="">An empty agenda</option>
                <For each={saved()}>{(p: any) => <option value={p.id}>Saved route: {p.plan.title}</option>}</For>
              </select></label>
            <div class="flex items-center gap-3 md:col-span-2">
              <Button type="submit" disabled={busy()}><CalendarDays class="h-4 w-4" />{busy() ? "Planning…" : "Start planning"}</Button>
              <Show when={err()}><span role="alert" class="text-sm text-bad">{err()}</span></Show>
            </div>
          </form>
        </CardContent></Card>
      <Holidays />
      <Show when={q.data} fallback={<Skeleton class="h-40" />}>
        <Show when={q.data!.trips.length} fallback={<p class="text-sm text-muted-foreground">No trips planned yet. Start one above, or from a <Link to="/tours" class="text-primary hover:underline">tour</Link> or a <Link to="/journeys" class="text-primary hover:underline">saved route</Link>.</p>}>
          <ul class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="trip-list">
            <For each={q.data!.trips}>{(t: any) => (
              <li><Link to="/plans/$id" params={{ id: t.id }} class="flex h-full flex-col gap-1.5 rounded-2xl border bg-card p-4 hover:border-primary/40">
                <span class="flex items-center justify-between gap-2 font-semibold">{t.title}<Show when={t.role !== "owner"}><Badge variant="blue">with {t.owner.name}</Badge></Show></span>
                <span class="text-xs text-muted-foreground">{span(t)}</span>
                <span class="mt-auto flex flex-wrap gap-3 pt-1 text-xs text-muted-foreground"><span>{t.stops} stops</span>
                  <span>{t.checklist.done}/{t.checklist.total} checked</span><Show when={t.people > 1}><span><Users class="inline h-3 w-3" /> {t.people}</span></Show></span>
              </Link></li>)}</For>
          </ul>
        </Show>
      </Show>
    </div>
  );
}

// ------------------------------------------------------------------------------------------- offline queue ---
type Change = { method: "POST" | "PATCH" | "DELETE"; path: string; body?: unknown };
const queueKey = (id: string) => `ia-plan-queue:${id}`;
const readQueue = (id: string): Change[] => { try { return JSON.parse(localStorage.getItem(queueKey(id)) ?? "[]"); } catch { return []; } };
const writeQueue = (id: string, q: Change[]) => { try { if (q.length) localStorage.setItem(queueKey(id), JSON.stringify(q)); else localStorage.removeItem(queueKey(id)); } catch { /* private mode */ } };
const sendChange = (c: Change) => c.method === "POST" ? post(c.path, c.body) : c.method === "PATCH" ? patch(c.path, c.body) : del(c.path);

/** @public (loaded by name from the router) */
export function PlanPage() {
  const params = useParams({ strict: false }) as () => { id: string };
  const id = () => params().id;
  const qc = useQueryClient();
  const navigate = useNavigate();
  const q = useQuery(() => ({ queryKey: ["plan", id()], queryFn: () => get(`/api/v1/plans/${id()}`), refetchInterval: 30_000 }));
  const [err, setErr] = createSignal(""), [queued, setQueued] = createSignal(readQueue(id()).length);
  const [ticks, setTicks] = createSignal<Record<string, boolean>>({});   // checklist changes made offline, shown until synced
  const refresh = () => qc.invalidateQueries({ queryKey: ["plan", id()] });
  /** Send a change; with no connection, keep it on this device and send it when we're back online. */
  const change = async (c: Change, after?: () => void) => {
    setErr("");
    try { await sendChange(c); after?.(); refresh(); return true; }
    catch (e: any) {
      if (e?.status === 0) { const qq = [...readQueue(id()), c]; writeQueue(id(), qq); setQueued(qq.length); after?.(); return true; }
      setErr(errText(e)); return false;
    }
  };
  const flush = async () => {
    const qq = readQueue(id());
    while (qq.length) { try { await sendChange(qq[0]); } catch (e: any) { if (e?.status === 0) break; } qq.shift(); writeQueue(id(), qq); }
    setQueued(qq.length);
    if (!qq.length) { setTicks({}); refresh(); }
  };
  onSettled(() => { void flush(); addEventListener("online", flush); });
  onCleanup(() => removeEventListener("online", flush));
  const d = () => q.data;
  const days = createMemo(() => [...(d()?.days ?? []), { n: 0, date: null }]);
  const itemsOn = (day: number) => (d()?.items ?? []).filter((i: any) => i.day === day);
  const owner = () => d()?.role === "owner";
  const base = () => `/api/v1/plans/${id()}`;
  return (
    <Show when={d()} fallback={<div class="py-16 text-center text-muted-foreground">{q.isError ? "This trip isn't shared with you (or doesn't exist)." : "Loading…"}</div>}>
      <article class="space-y-6" data-testid="plan-page" data-printable>
        <PageHeader title={d().trip.title} subtitle={<>{d().trip.destination ? `${d().trip.destination} · ` : ""}{span(d().trip)}</>}
          crumbs={<><Link to="/plans">← Your trips</Link><span class="stamp">{owner() ? "Your trip" : "Shared with you"}</span></>}
          actions={<div class="flex flex-wrap items-center gap-2 print:hidden">
            <ExportLinks href={(f) => `/plans/export.${f}?id=${id()}`} formats={["csv", "kml", "json", "geojson", "gpx"]} name={d().trip.title} view={viewOf(d().items)} />
            <GoogleMapsShare name={d().trip.title} groups={days().filter((x) => x.n).map((x) => ({ name: dayLabel(x),
              points: itemsOn(x.n).filter((i: any) => i.lat != null).map((i: any) => ({ name: i.name, lat: i.lat, lng: i.lng, note: i.note ?? undefined })) }))} />
            <Button size="sm" variant="outline" onClick={() => print()}><Printer class="h-4 w-4" />Print</Button></div>} />
        <Show when={queued()}><p role="status" class="flex items-center gap-2 rounded-xl bg-warn/10 p-3 text-sm print:hidden"><WifiOff class="h-4 w-4" />{queued()} change{queued() === 1 ? "" : "s"} saved on this device; they're sent when you're back online.</p></Show>
        <Show when={err()}><p role="alert" class="rounded-xl bg-bad/10 p-3 text-sm text-bad">{err()}</p></Show>

        <div class="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div class="space-y-4">
            <Show when={d().season}><BestTime season={d().season} title={`When to go${d().season.place?.name ? ` to ${d().season.place.name}` : ""}`} compact /></Show>
            <Show when={d().fit || d().holidays.length || d().school_holidays?.length}><When fit={d().fit} holidays={d().holidays} school={d().school_holidays ?? []} /></Show>
            <Show when={d().recap}><Recap recap={d().recap} /></Show>
            <p class="text-xs text-muted-foreground print:hidden">Drag stops between days and up or down, or use each stop's arrows and day menu.</p>
            <For each={days()}>{(day) => <Day day={day} items={itemsOn(day.n)} days={d().days} base={base()} change={change}
              onOrder={() => change({ method: "POST", path: `${base()}/days/${day.n}/order` })} />}</For>
            <Ideas base={base()} days={d().days} change={change} onChange={refresh} />
          </div>
          <div class="space-y-4">
            <People people={d().people} owner={owner()} base={base()} onChange={refresh} onLeft={() => navigate({ to: "/plans" })} />
            <Together base={base()} me={d().me} owner={owner()} trip={d().trip} change={change} onChange={refresh} />
            <Checklist checks={d().checks} lists={d().lists} ticks={ticks()} base={base()}
              onTick={(c, done) => change({ method: "PATCH", path: `${base()}/checks/${c}`, body: { done } }, () => setTicks({ ...ticks(), [c]: done }))}
              change={change} />
            <Show when={owner()}><TripSettings trip={d().trip} base={base()} onChange={refresh} onDeleted={() => navigate({ to: "/plans" })} /></Show>
          </div>
        </div>
      </article>
    </Show>
  );
}

/** How the dates fit the place: best months, crowds, months to avoid and public holidays. */
function When(p: { fit: any; holidays: any[]; school: any[] }) {
  const months = (ms: number[]) => ms.map((m) => MONTH[m]).join(", ");
  return (
    <div class="space-y-1 rounded-2xl border bg-card p-4 text-sm" data-testid="trip-fit">
      <Show when={p.fit?.good?.length}><p class="text-ok-fg"><Check class="mr-1 inline h-4 w-4" />{months(p.fit.good)} {p.fit.good.length === 1 ? "is" : "are"} among the best months to go.</p></Show>
      <Show when={p.fit && !p.fit.good.length}><p>Your dates fall outside the best months there.</p></Show>
      <Show when={p.fit?.peak?.length}><p class="text-warn"><Users class="mr-1 inline h-4 w-4" />{months(p.fit.peak)}: when most explorers go, so expect crowds.</p></Show>
      <Show when={p.fit?.avoid?.length}><p class="text-bad">{months(p.fit.avoid)}: the hardest months for weather.</p></Show>
      <Show when={p.holidays.length}><p><CalendarDays class="mr-1 inline h-4 w-4" />Public holidays on your dates: {p.holidays.map((h: any) => `${h.name} (${h.date}, ${h.cc})`).join("; ")}. Expect closures and busy roads.
        <span class="ml-1 text-xs text-muted-foreground">From Nager.Date.</span></p></Show>
      <Show when={p.school.length}><p data-testid="school-holidays"><CalendarDays class="mr-1 inline h-4 w-4" />School holidays on your dates: {p.school.map((h: any) =>
        `${h.name} in ${h.country}${h.regions ? ` (${h.regions.join(", ")})` : ""}, ${h.start} to ${h.end}`).join("; ")}. Families travel then.
        <span class="ml-1 text-xs text-muted-foreground">School holidays from the <a href="https://www.openholidaysapi.org" target="_blank" rel="noopener" class="underline">OpenHolidays API</a> (ODbL).</span></p></Show>
    </div>
  );
}

function Day(p: { day: { n: number; date: string | null }; items: any[]; days: any[]; base: string; change: (c: Change, after?: () => void) => Promise<boolean>; onOrder: () => void }) {
  const stops = () => p.items.filter((i) => i.lat != null);
  const maps = () => directionLinks(stops().map((i) => ({ name: i.name, lat: i.lat, lng: i.lng })), "walking")[0];
  const move = (i: any, dir: -1 | 1) => p.change({ method: "PATCH", path: `${p.base}/items/${i.id}`, body: { position: Math.max(0, p.items.indexOf(i) + dir) } });
  // drag and drop: onto a stop puts it there, onto the day (or an empty one) puts it last
  const [over, setOver] = createSignal(false);
  const dropAt = (e: DragEvent, position: number) => {
    e.preventDefault(); e.stopPropagation(); setOver(false);
    const iid = e.dataTransfer?.getData("text/x-ia-item");
    if (iid) void p.change({ method: "PATCH", path: `${p.base}/items/${iid}`, body: { day: p.day.n, position } });
  };
  return (
    <section class={`relative rounded-2xl border bg-card focus-within:z-20 ${over() ? "ring-2 ring-primary/40" : ""}`} data-testid={`day-${p.day.n}`}
      onDragOver={(e) => { if (e.dataTransfer?.types.includes("text/x-ia-item")) { e.preventDefault(); setOver(true); } }}
      onDragLeave={() => setOver(false)} onDrop={(e) => dropAt(e, p.items.length)}>
      <header class="flex flex-wrap items-center gap-2 border-b px-4 py-2.5">
        <h3 class="font-semibold">{p.day.n ? dayLabel(p.day) : "Ideas, not on a day yet"}</h3>
        <span class="text-xs text-muted-foreground">{p.items.length ? `${p.items.length} planned` : ""}</span>
        <span class="ml-auto flex items-center gap-1 print:hidden">
          <Show when={p.day.n && stops().length > 2}><Button size="sm" variant="ghost" onClick={p.onOrder} title="Nearest next, starting from where the day before ended"><RouteIcon class="h-4 w-4" />Order by route</Button></Show>
          <Show when={p.day.n && maps()}><a href={maps()!.url} target="_blank" rel="noopener" class="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs ring-1 ring-border hover:bg-muted"><MapIcon class="h-3.5 w-3.5" />Open in Google Maps</a></Show>
        </span>
      </header>
      <ol class="divide-y">
        <For each={p.items}>{(i: any, k) => (
          <li class="flex cursor-grab items-start gap-2 px-4 py-2 text-sm" data-testid="agenda-item" draggable="true"
            onDragStart={(e) => { e.dataTransfer?.setData("text/x-ia-item", i.id); if (e.dataTransfer) e.dataTransfer.effectAllowed = "move"; }}
            onDragOver={(e) => { if (e.dataTransfer?.types.includes("text/x-ia-item")) e.preventDefault(); }} onDrop={(e) => dropAt(e, k())}>
            <span class="mt-0.5 shrink-0 text-muted-foreground">{i.kind === "travel" ? <Plane class="h-4 w-4" /> : i.kind === "note" ? <StickyNote class="h-4 w-4" /> : <span class="inline-block w-4 text-center text-xs tabular-nums">{k() + 1}</span>}</span>
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-baseline gap-x-2">
                <Show when={i.time}><span class="text-xs font-semibold tabular-nums text-primary">{i.time}</span></Show>
                <span class="font-medium">{i.name}</span>
                <Show when={i.you_been}><Badge variant="ok">you've been</Badge></Show>
                <Show when={i.ticked_by?.length}><Badge variant="ok"><Check class="h-3 w-3" />checked in: {i.ticked_by.join(", ")}</Badge></Show>
                <Show when={i.added_by}><span class="text-[11px] text-muted-foreground">added by {i.added_by}</span></Show>
              </div>
              <Show when={i.note}><p class="text-xs text-muted-foreground">{i.note}</p></Show>
              <div class="mt-1 flex flex-wrap items-center gap-1 print:hidden">
                <input type="time" aria-label={`Time for ${i.name}`} class="h-7 rounded-full border bg-card px-2 text-xs" value={i.time ?? ""}
                  onChange={(e) => p.change({ method: "PATCH", path: `${p.base}/items/${i.id}`, body: { time: e.currentTarget.value || null } })} />
                <select aria-label={`Move ${i.name} to a day`} class="h-7 rounded-full border bg-card px-2 text-xs" value={String(i.day)}
                  onChange={(e) => p.change({ method: "PATCH", path: `${p.base}/items/${i.id}`, body: { day: Number(e.currentTarget.value) } })}>
                  <option value="0">Ideas</option><For each={p.days}>{(x: any) => <option value={String(x.n)}>{dayLabel(x)}</option>}</For></select>
                <button aria-label={`Move ${i.name} up`} class="rounded-full p-1 hover:bg-muted disabled:opacity-30" disabled={k() === 0} onClick={() => move(i, -1)}><ArrowUp class="h-3.5 w-3.5" /></button>
                <button aria-label={`Move ${i.name} down`} class="rounded-full p-1 hover:bg-muted disabled:opacity-30" disabled={k() === p.items.length - 1} onClick={() => move(i, 1)}><ArrowDown class="h-3.5 w-3.5" /></button>
                <button aria-pressed={i.voted ? "true" : "false"} aria-label={`Vote for ${i.name}`} class={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs ring-1 ${i.voted ? "bg-primary/10 text-primary ring-primary/40" : "ring-border hover:bg-muted"}`}
                  onClick={() => p.change({ method: "POST", path: `${p.base}/items/${i.id}/vote` })}><ThumbsUp class="h-3 w-3" />{i.votes || ""}</button>
                <button aria-label={`Remove ${i.name}`} class="rounded-full p-1 text-muted-foreground hover:text-bad" onClick={() => p.change({ method: "DELETE", path: `${p.base}/items/${i.id}` })}><Trash2 class="h-3.5 w-3.5" /></button>
              </div>
            </div>
          </li>)}</For>
      </ol>
      <div class="px-4 py-2.5 print:hidden">
        <PlaceSearch label={p.day.n ? `Add to day ${p.day.n}` : "Add an idea"} placeholder={p.day.n ? "Add a stop or a note" : "Add an idea"} allowText
          onPick={(x) => p.change({ method: "POST", path: `${p.base}/items`, body: { day: p.day.n, name: x.name, lat: x.lat, lng: x.lng, ref: x.ref ?? null, kind: x.lat == null ? "note" : "stop" } })} />
      </div>
    </section>
  );
}

function Checklist(p: { checks: any[]; lists: string[]; ticks: Record<string, boolean>; base: string; onTick: (id: string, done: boolean) => void;
  change: (c: Change, after?: () => void) => Promise<boolean> }) {
  const [text, setText] = createSignal<Record<string, string>>({});
  const doneOf = (c: any) => p.ticks[c.id] ?? c.done;
  return (
    <Card data-testid="checklist"><CardHeader title="Checklist" subtitle="Packing, bookings and anything else: whoever does it ticks it" />
      <CardContent class="space-y-4">
        <For each={p.lists}>{(l) => {
          const items = () => p.checks.filter((c) => c.list === l);
          return (
            <section class="space-y-1.5">
              <h4 class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{LIST_NAME[l] ?? l} · {items().filter(doneOf).length}/{items().length}</h4>
              <ul class="space-y-1">
                <For each={items()}>{(c: any) => (
                  <li class="group flex items-center gap-2 text-sm">
                    <label class="flex min-w-0 flex-1 items-center gap-2">
                      <input type="checkbox" checked={doneOf(c)} onChange={(e) => p.onTick(c.id, e.currentTarget.checked)} aria-label={c.text} />
                      <span class={doneOf(c) ? "text-muted-foreground line-through" : ""}>{c.text}</span>
                      <Show when={doneOf(c) && c.done_by}><span class="text-[11px] text-muted-foreground">({c.done_by})</span></Show>
                    </label>
                    <button aria-label={`Remove ${c.text}`} class="rounded-full p-1 text-muted-foreground opacity-60 hover:text-bad group-hover:opacity-100 print:hidden"
                      onClick={() => p.change({ method: "DELETE", path: `${p.base}/checks/${c.id}` })}><Trash2 class="h-3 w-3" /></button>
                  </li>)}</For>
              </ul>
              <form class="flex gap-2 print:hidden" onSubmit={(e) => { e.preventDefault(); const t = (text()[l] ?? "").trim(); if (!t) return;
                void p.change({ method: "POST", path: `${p.base}/checks`, body: { list: l, text: t } }, () => setText({ ...text(), [l]: "" })); }}>
                <Input aria-label={`Add to ${LIST_NAME[l] ?? l}`} placeholder={`Add to ${(LIST_NAME[l] ?? l).toLowerCase()}`} value={text()[l] ?? ""} onInput={(e) => setText({ ...text(), [l]: e.currentTarget.value })} class="h-8 text-xs" />
                <Button type="submit" size="sm" variant="outline">Add</Button>
              </form>
            </section>);
        }}</For>
      </CardContent></Card>
  );
}

/** Who's on the trip, what each shares with you, and (for the planner) bringing people from your circles. */
function People(p: { people: any[]; owner: boolean; base: string; onChange: () => void; onLeft: () => void }) {
  const [opts, setOpts] = createSignal<any>(null), [msg, setMsg] = createSignal(""), [err, setErr] = createSignal(""), [sure, setSure] = createSignal(false);
  const open = async () => { try { setOpts(await get(`${p.base}/share`)); } catch (e) { setErr(errText(e)); } };
  const share = async (body: any) => {
    setErr(""); setMsg("");
    try { const r = await post(`${p.base}/members`, body); setMsg(`${r.added} added${r.skipped ? `, ${r.skipped} skipped (only people you're connected with)` : ""}.`); p.onChange(); await open(); }
    catch (e) { setErr(errText(e)); }
  };
  const remove = async (m: string) => { try { await del(`${p.base}/members/${m}`); if (m === "me") p.onLeft(); else p.onChange(); } catch (e) { setErr(errText(e)); } };
  return (
    <Card data-testid="trip-people"><CardHeader title="Who's going" subtitle="Everyone here can edit the agenda and the checklist"
      action={<Show when={p.owner && !opts()}><Button size="sm" variant="outline" class="print:hidden" onClick={open}><Share2 class="h-4 w-4" />Share</Button></Show>} />
      <CardContent class="space-y-3">
        <ul class="space-y-2">
          <For each={p.people}>{(m: any) => (
            <li class="flex items-start gap-2 text-sm" data-testid="trip-person">
              <Avatar who={m} />
              <div class="min-w-0 flex-1">
                <div class="font-medium">{m.name}{m.me ? " (you)" : ""} <Show when={m.role === "owner"}><Badge>planner</Badge></Show></div>
                <Show when={m.profile}>{(pr) => (
                  <div class="text-xs text-muted-foreground">
                    <Show when={pr().precision !== "none"} fallback={<>Shares nothing with you, so they're planned around.</>}>
                      <Show when={pr().home_city}>From {pr().home_city}. </Show>
                      <Show when={pr().countries}>{pr().countries.length ? `Has been to ${pr().countries.map((c: any) => c.name).join(", ")}. ` : "New to this trip's countries. "}</Show>
                      <Show when={pr().been}>{pr().been.length ? `Has been to ${pr().been.length} of the stops.` : "Hasn't been to any of the stops."}</Show>
                      <span class="ml-1 opacity-70">({PRECISION[pr().precision]})</span>
                    </Show>
                  </div>)}</Show>
              </div>
              <Show when={(p.owner && m.role !== "owner") || (m.me && m.role !== "owner")}>
                <button class="text-xs text-muted-foreground hover:text-bad print:hidden" onClick={() => m.me ? (sure() ? remove("me") : setSure(true)) : remove(m.id)}>
                  {m.me ? (sure() ? "Leave for good" : "Leave") : "Remove"}</button>
              </Show>
            </li>)}</For>
        </ul>
        <Show when={opts()}>{(o) => (
          <div class="space-y-2 rounded-xl border p-3 text-sm print:hidden" data-testid="share-options">
            <p class="text-xs text-muted-foreground">Bring a whole circle or one person. Only people you're connected with can join; each sees the others only as much as their own circles allow.</p>
            <For each={o().circles}>{(c: any) => (
              <div class="space-y-1">
                <div class="flex items-center gap-2"><span class="font-medium">{c.name}</span>
                  <Show when={c.people.some((x: any) => !x.on_trip)}><Button size="sm" variant="ghost" onClick={() => share({ circle_ids: [c.id] })}>Add everyone</Button></Show></div>
                <div class="flex flex-wrap gap-1.5">
                  <For each={c.people}>{(x: any) => (
                    <button disabled={x.on_trip} aria-pressed={x.on_trip ? "true" : "false"} class={`rounded-full px-2.5 py-1 text-xs ring-1 ${x.on_trip ? "bg-primary/10 text-primary ring-primary/30" : "ring-border hover:bg-muted"}`}
                      onClick={() => share({ member_ids: [x.id] })}>{x.on_trip ? "✓ " : "+ "}{x.name}</button>)}</For>
                  <Show when={!c.people.length}><span class="text-xs text-muted-foreground">Nobody in this circle yet.</span></Show>
                </div>
              </div>)}</For>
            <Show when={!o().circles.some((c: any) => c.people.length)}><p class="text-xs">Connect with people on <Link to="/circles" class="text-primary hover:underline">Circles</Link> first.</p></Show>
            <ReadOnlyLink base={p.base} active={o().link?.active} remote={o().remote ?? []} />
          </div>)}</Show>
        <Show when={msg()}><p role="status" class="text-xs text-muted-foreground">{msg()}</p></Show>
        <Show when={err()}><p role="alert" class="text-xs text-bad">{err()}</p></Show>
      </CardContent></Card>
  );
}

function TripSettings(p: { trip: any; base: string; onChange: () => void; onDeleted: () => void }) {
  const [title, setTitle] = createSignal(p.trip.title), [start, setStart] = createSignal(p.trip.start_date ?? ""), [end, setEnd] = createSignal(p.trip.end_date ?? "");
  const [days, setDays] = createSignal(p.trip.days), [err, setErr] = createSignal(""), [sure, setSure] = createSignal(false);
  const save = async () => {
    setErr("");
    try { await patch(p.base, start() ? { title: title(), start_date: start(), end_date: end() || null } : { title: title(), start_date: null, days: days() }); p.onChange(); }
    catch (e) { setErr(errText(e)); }
  };
  return (
    <Card class="print:hidden" data-testid="trip-settings"><CardHeader title="Trip" subtitle="Days that fall off a shorter trip go back to ideas" />
      <CardContent class="space-y-2">
        <Input aria-label="Trip name" value={title()} onInput={(e) => setTitle(e.currentTarget.value)} />
        <div class="flex flex-wrap gap-2">
          <Input type="date" aria-label="Start date" class="w-40" value={start()} onInput={(e) => setStart(e.currentTarget.value)} />
          <Input type="date" aria-label="End date" class="w-40" value={end()} min={start()} onInput={(e) => setEnd(e.currentTarget.value)} />
          <Show when={!start()}><Input type="number" aria-label="Number of days" min="1" max="183" class="w-24" value={String(days())} onInput={(e) => setDays(Number(e.currentTarget.value) || 1)} /></Show>
        </div>
        <div class="flex flex-wrap gap-2">
          <Button size="sm" onClick={save}>Save</Button>
          <Button size="sm" variant={sure() ? "destructive" : "ghost"} onBlur={() => setSure(false)}
            onClick={async () => { if (!sure()) { setSure(true); return; } try { await del(p.base); p.onDeleted(); } catch (e) { setErr(errText(e)); } }}>
            <Trash2 class="h-4 w-4" />{sure() ? "Delete the trip for everyone" : "Delete trip"}</Button>
        </div>
        <Show when={err()}><p role="alert" class="text-xs text-bad">{err()}</p></Show>
        <p class="text-xs text-muted-foreground">{n(p.trip.days)} days{p.trip.origin?.tour ? " · from a tour" : p.trip.origin?.plan ? " · from a saved route" : ""}</p>
      </CardContent></Card>
  );
}

// ------------------------------------------------------------------------------------------- plan, part two ---
const fmtDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/** Your holidays (private) and the trip windows they make, stretched over the weekends and public holidays around them. */
function Holidays() {
  const [list, setList] = createSignal<any[] | null>(null), [wins, setWins] = createSignal<any[]>([]);
  const [start, setStart] = createSignal(""), [end, setEnd] = createSignal(""), [label, setLabel] = createSignal(""), [err, setErr] = createSignal("");
  const load = async () => {
    try { setList((await get("/api/v1/holidays")).holidays); setWins((await get("/api/v1/holidays/windows")).windows); } catch { setList([]); }
  };
  onSettled(() => { void load(); });
  const add = async (e: Event) => {
    e.preventDefault(); setErr("");
    try { await post("/api/v1/holidays", { start: start(), end: end() || start(), label: label() || undefined }); setStart(""); setEnd(""); setLabel(""); await load(); }
    catch (x) { setErr(errText(x)); }
  };
  return (
    <Card data-testid="holidays"><CardHeader title="Your holidays" subtitle="Only you see these. They suggest when you could go, and you can give a group trip the dates that work for you." />
      <CardContent class="space-y-3">
        <form onSubmit={add} class="flex flex-wrap items-end gap-2">
          <Input type="date" aria-label="Holiday starts" class="w-40" value={start()} onInput={(e) => setStart(e.currentTarget.value)} />
          <Input type="date" aria-label="Holiday ends" class="w-40" min={start()} value={end()} onInput={(e) => setEnd(e.currentTarget.value)} />
          <Input aria-label="Holiday name" placeholder="Name (optional)" class="w-48" value={label()} onInput={(e) => setLabel(e.currentTarget.value)} />
          <Button type="submit" size="sm" variant="outline" disabled={!start()}>Add holiday</Button>
          <Show when={err()}><span role="alert" class="text-xs text-bad">{err()}</span></Show>
        </form>
        <Show when={list()?.length}>
          <ul class="space-y-1 text-sm">
            <For each={list()!}>{(h: any) => {
              const w = () => wins().find((x) => x.holiday === h.id);
              return (
                <li class="flex flex-wrap items-center gap-2" data-testid="holiday">
                  <span class="font-medium">{h.label ?? "Holiday"}</span><span class="text-xs text-muted-foreground">{fmtDay(h.start)} → {fmtDay(h.end)}</span>
                  <Show when={w()}><Badge variant="ok">{`${fmtDay(w()!.start)} → ${fmtDay(w()!.end)}: ${w()!.why}`}</Badge></Show>
                  <button aria-label={`Remove ${h.label ?? "holiday"}`} class="ml-auto rounded-full p-1 text-muted-foreground hover:text-bad"
                    onClick={async () => { await del(`/api/v1/holidays/${h.id}`).catch(() => null); await load(); }}><Trash2 class="h-3.5 w-3.5" /></button>
                </li>);
            }}</For>
          </ul>
        </Show>
      </CardContent></Card>
  );
}

/** After the trip: what the group did together. */
function Recap(p: { recap: any }) {
  const r = () => p.recap;
  return (
    <Card data-testid="trip-recap"><CardHeader title="Trip recap" subtitle="From everyone's check-ins during the trip" />
      <CardContent class="space-y-2 text-sm">
        <p><b>{r().visited}</b> of {r().stops} planned stops, over {r().days} days{r().km ? `, about ${n(r().km)} km between them` : ""}. Checklist: {r().checklist.done}/{r().checklist.total}.</p>
        <Show when={r().route.length}><ol class="flex flex-wrap gap-1 text-xs">
          <For each={r().route}>{(s: any) => <li class="rounded-full bg-primary/10 px-2 py-0.5 text-primary">{s.name} <span class="opacity-70">({s.who.join(", ")})</span></li>}</For></ol></Show>
        <Show when={r().favourites.length}><p class="text-xs">Most voted, and done: {r().favourites.join(", ")}.</p></Show>
        <Show when={r().missed.length}><p class="text-xs text-muted-foreground">Missed this time: {r().missed.join(", ")}.</p></Show>
        <ul class="flex flex-wrap gap-3 text-xs text-muted-foreground"><For each={r().people}>{(x: any) => <li>{x.name}: {x.stops} stops, {x.added} added</li>}</For></ul>
      </CardContent></Card>
  );
}

/** Planning together: the dates that work for you, whether your check-ins tick the agenda, and the planner's proposals. */
function Together(p: { base: string; me: any; owner: boolean; trip: any; change: (c: Change, after?: () => void) => Promise<boolean>; onChange: () => void }) {
  const [from, setFrom] = createSignal(""), [to, setTo] = createSignal(""), [err, setErr] = createSignal(""), [prop, setProp] = createSignal<any>(null), [busy, setBusy] = createSignal(false);
  const ranges = () => p.me?.available ?? [];
  const save = async (available: any[]) => { setErr(""); try { await put(`${p.base}/me`, { available }); p.onChange(); } catch (e) { setErr(errText(e)); } };
  const useHolidays = async () => {
    try { const h = (await get("/api/v1/holidays/windows")).windows; if (!h.length) { setErr("Add your holidays on the planner's front page first."); return; }
      await save([...ranges(), ...h.map((w: any) => ({ from: w.start, to: w.end }))]); } catch (e) { setErr(errText(e)); }
  };
  const propose = async () => { setBusy(true); setErr(""); try { setProp(await get(`${p.base}/propose`)); } catch (e) { setErr(errText(e)); } finally { setBusy(false); } };
  return (
    <Card class="print:hidden" data-testid="together"><CardHeader title="Plan it together" subtitle="Your dates are shared with this trip only; nobody's calendar is read" />
      <CardContent class="space-y-3 text-sm">
        <div class="space-y-1.5">
          <h4 class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Dates that work for you</h4>
          <ul class="flex flex-wrap gap-1.5"><For each={ranges()}>{(r: any, k) => (
            <li class="inline-flex items-center gap-1 rounded-full py-0.5 pl-2.5 pr-1 text-xs ring-1 ring-border">{fmtDay(r.from)} → {fmtDay(r.to)}
              <button aria-label={`Remove ${r.from} to ${r.to}`} class="rounded-full p-0.5 hover:text-bad" onClick={() => save(ranges().filter((_: any, i: number) => i !== k()))}><Trash2 class="h-3 w-3" /></button></li>)}</For>
            <Show when={!ranges().length}><li class="text-xs text-muted-foreground">None yet: you're planned around.</li></Show></ul>
          <form class="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (from()) void save([...ranges(), { from: from(), to: to() || from() }]).then(() => { setFrom(""); setTo(""); }); }}>
            <Input type="date" aria-label="Available from" class="w-36" value={from()} onInput={(e) => setFrom(e.currentTarget.value)} />
            <Input type="date" aria-label="Available until" class="w-36" min={from()} value={to()} onInput={(e) => setTo(e.currentTarget.value)} />
            <Button type="submit" size="sm" variant="outline" disabled={!from()}>Add</Button>
            <Button type="button" size="sm" variant="ghost" onClick={useHolidays}>Use my holidays</Button>
          </form>
          <label class="flex items-center gap-2 text-xs"><input type="checkbox" checked={p.me?.share_ticks !== false}
            onChange={async (e) => { try { await put(`${p.base}/me`, { share_ticks: e.currentTarget.checked }); p.onChange(); } catch (x) { setErr(errText(x)); } }} />
            My check-ins during the trip tick the agenda for everyone</label>
        </div>
        <Button size="sm" onClick={propose} disabled={busy()}>{busy() ? "Thinking…" : "Propose where and when"}</Button>
        <Show when={prop()}>{(r) => (
          <div class="space-y-3" data-testid="proposal">
            <Show when={r().planned_around.length}><p class="text-xs text-muted-foreground">{r().planned_around.join(", ")} share{r().planned_around.length === 1 ? "s" : ""} no home city with you, so the proposal plans around them.</p></Show>
            <Show when={r().meeting.length}>
              <div><h4 class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">A fair meeting point</h4>
                <ul class="space-y-1"><For each={r().meeting}>{(m: any) => (
                  <li data-testid="meeting-point"><b>{m.name}</b>{m.country ? `, ${m.country}` : ""}: the longest trip is {n(m.longest_km)} km
                    <span class="block text-xs text-muted-foreground">{m.from.map((f: any) => `${f.who} from ${f.home}: ${n(f.km)} km`).join(" · ")}</span></li>)}</For></ul></div>
            </Show>
            <Show when={r().places.length}>
              <div><h4 class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Places {r().places[0]?.none_been ? "none of you has seen" : "you haven't seen (as far as you know)"}{r().centre ? ` near ${r().centre.name}` : ""}</h4>
                <ul class="space-y-1"><For each={r().places}>{(x: any) => (
                  <li class="flex items-start gap-2"><div class="min-w-0 flex-1"><span class="font-medium">{x.name}</span> <span class="text-xs text-muted-foreground">{x.km} km · {x.why.join("; ")}</span></div>
                    <Button size="sm" variant="ghost" onClick={() => p.change({ method: "POST", path: `${p.base}/items`, body: { day: 0, name: x.name, lat: x.lat, lng: x.lng, ref: x.ref } })}>Add</Button></li>)}</For></ul></div>
            </Show>
            <div><h4 class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">When</h4>
              <Show when={r().dates.windows.length} fallback={<p class="text-xs text-muted-foreground">No {p.trip.days}-day window fits everyone's dates in the next year.</p>}>
                <ul class="space-y-1"><For each={r().dates.windows}>{(w: any) => (
                  <li class="flex items-start gap-2" data-testid="date-window"><div class="min-w-0 flex-1"><b>{fmtDay(w.start)} → {fmtDay(w.end)}</b>
                    <Show when={w.why.length}><span class="block text-xs text-muted-foreground">{w.why.join("; ")}</span></Show></div>
                    <Show when={p.owner}><Button size="sm" variant="ghost" onClick={async () => { try { await patch(p.base, { start_date: w.start, end_date: w.end }); p.onChange(); } catch (e) { setErr(errText(e)); } }}>Use these dates</Button></Show></li>)}</For></ul>
              </Show>
              <p class="text-xs text-muted-foreground">{r().dates.from_people.length ? `From the dates ${r().dates.from_people.join(", ")} gave` : "Nobody has given dates yet"}{r().dates.season ? `; best season: ${r().dates.season.text}` : ""}.</p>
            </div>
          </div>)}</Show>
        <Show when={err()}><p role="alert" class="text-xs text-bad">{err()}</p></Show>
      </CardContent></Card>
  );
}

/** Ideas for the trip: Wikivoyage listings (names and places, credited), community picks, and the optional AI draft. */
function Ideas(p: { base: string; days: any[]; change: (c: Change, after?: () => void) => Promise<boolean>; onChange: () => void }) {
  const [r, setR] = createSignal<any>(null), [draft, setDraft] = createSignal<any>(null), [busy, setBusy] = createSignal(false), [err, setErr] = createSignal("");
  onSettled(() => { get(`${p.base}/ideas`).then(setR).catch(() => setR(null)); });
  const add = (x: any) => p.change({ method: "POST", path: `${p.base}/items`, body: { day: 0, name: x.name, lat: x.lat ?? null, lng: x.lng ?? null, ref: x.ref ?? null, kind: x.lat == null ? "note" : "stop" } });
  const run = async () => { setBusy(true); setErr(""); try { setDraft(await post(`${p.base}/draft`)); } catch (e) { setErr(errText(e)); } finally { setBusy(false); } };
  const apply = async () => { try { await post(`${p.base}/draft/apply`, { days: draft().draft }); setDraft(null); p.onChange(); } catch (e) { setErr(errText(e)); } };
  return (
    <Show when={r()}>{(x) => (
      <Card class="print:hidden" data-testid="trip-ideas"><CardHeader title="Ideas" subtitle="From the free travel guide and from explorers' favourites nearby"
        action={<Show when={x().ai?.available}><Button size="sm" variant="outline" onClick={run} disabled={busy()} data-testid="ai-draft">{busy() ? "Drafting…" : "Draft the days with AI"}</Button></Show>} />
        <CardContent class="space-y-3 text-sm">
          <Show when={draft()}>{(dr) => (
            <div class="space-y-2 rounded-xl bg-primary/5 p-3" data-testid="ai-draft-result">
              <p class="text-xs text-muted-foreground">{dr().note}</p>
              <For each={dr().draft}>{(d: any) => <div><b class="text-xs">Day {d.day}</b><ul class="text-xs">
                <For each={d.items}>{(i: any) => <li>{i.time ? `${i.time} ` : ""}{i.name}{i.why ? `: ${i.why}` : ""}</li>}</For></ul></div>}</For>
              <Show when={dr().unplaced.length}><p class="text-xs text-muted-foreground">Left as ideas: {dr().unplaced.join(", ")}</p></Show>
              <div class="flex gap-2"><Button size="sm" onClick={apply}>Apply this draft</Button><Button size="sm" variant="ghost" onClick={() => setDraft(null)}>Discard</Button></div>
            </div>)}</Show>
          <Show when={x().wikivoyage?.listings?.length}>
            <div><h4 class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">On Wikivoyage: {x().wikivoyage.page}</h4>
              <ul class="flex flex-wrap gap-1.5"><For each={x().wikivoyage.listings}>{(l: any) => (
                <li><button class="rounded-full px-2.5 py-1 text-xs ring-1 ring-border hover:bg-muted" onClick={() => add(l)} title={`Add ${l.name} to ideas`}>+ {l.name} <span class="opacity-60">({l.kind})</span></button></li>)}</For></ul>
              <p class="mt-1 text-xs text-muted-foreground">{x().wikivoyage.attribution} <a href={x().wikivoyage.url} target="_blank" rel="noopener" class="underline">Read {x().wikivoyage.page} on Wikivoyage ↗</a></p></div>
          </Show>
          <Show when={x().community.length}>
            <div><h4 class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Community picks</h4>
              <ul class="flex flex-wrap gap-1.5"><For each={x().community}>{(c: any) => (
                <li><button class="rounded-full px-2.5 py-1 text-xs ring-1 ring-border hover:bg-muted" onClick={() => add(c)}>+ {c.name} <span class="opacity-60">({c.explorers} explorers)</span></button></li>)}</For></ul></div>
          </Show>
          <Show when={!x().wikivoyage?.listings?.length && !x().community.length}><p class="text-xs text-muted-foreground">No ideas for this destination yet.</p></Show>
          <Show when={err()}><p role="alert" class="text-xs text-bad">{err()}</p></Show>
        </CardContent></Card>)}</Show>
  );
}

/** For the planner: a read-only link to the agenda (places and times only), the way to bring friends on other servers. */
function ReadOnlyLink(p: { base: string; active: boolean; remote: any[] }) {
  const [url, setUrl] = createSignal(""), [on, setOn] = createSignal(p.active), [err, setErr] = createSignal("");
  const make = async () => { setErr(""); try { const r = await post(`${p.base}/link`); setUrl(`${location.origin}${r.url}`); setOn(true); } catch (e) { setErr(errText(e)); } };
  const off = async () => { setErr(""); try { await del(`${p.base}/link`); setUrl(""); setOn(false); } catch (e) { setErr(errText(e)); } };
  return (
    <div class="space-y-1.5 border-t pt-2" data-testid="read-only-link">
      <span class="font-medium">A read-only link</span>
      <p class="text-xs text-muted-foreground">Shows the days, places and times; never who's going, notes or votes. Send it yourself to friends on other servers{p.remote.length ? `, like ${p.remote.slice(0, 3).map((r) => r.handle ?? r.name).join(", ")}` : ""}: nothing is sent for you.</p>
      <div class="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={make}>{on() ? "Make a new link" : "Make a link"}</Button>
        <Show when={on()}><Button size="sm" variant="ghost" onClick={off}>Turn the link off</Button></Show>
      </div>
      <Show when={url()}><input readonly value={url()} aria-label="Read-only link" class="w-full rounded-lg border bg-background px-2 py-1 text-xs" onFocus={(e) => e.currentTarget.select()} /></Show>
      <Show when={err()}><p role="alert" class="text-xs text-bad">{err()}</p></Show>
    </div>
  );
}

/** @public (loaded by name from the router) */
export function SharedPlanPage() {
  const params = useParams({ strict: false }) as () => { token: string };
  const q = useQuery(() => ({ queryKey: ["trip-link", params().token], queryFn: () => get(`/api/v1/public/trip-links/${params().token}`), retry: false }));
  return (
    <Show when={q.data} fallback={<div class="py-16 text-center text-muted-foreground">{q.isError ? "This link was turned off, or never existed." : "Loading…"}</div>}>
      {(d) => (
        <article class="space-y-4" data-testid="shared-plan">
          <PageHeader title={d().trip.title} subtitle={<>{d().trip.destination ? `${d().trip.destination} · ` : ""}{span(d().trip)}</>} crumbs={<span class="stamp">A trip shared with you</span>} />
          <For each={d().days}>{(day: any) => (
            <section class="rounded-2xl border bg-card"><h3 class="border-b px-4 py-2.5 font-semibold">{dayLabel(day)}</h3>
              <ol class="divide-y"><For each={day.items} fallback={<li class="px-4 py-2 text-sm text-muted-foreground">Nothing planned yet.</li>}>{(i: any) => (
                <li class="flex items-baseline gap-2 px-4 py-2 text-sm"><Show when={i.time}><span class="text-xs font-semibold tabular-nums text-primary">{i.time}</span></Show>
                  <span class="font-medium">{i.name}</span>
                  <Show when={i.lat != null}><a href={`https://www.google.com/maps/search/?api=1&query=${i.lat},${i.lng}`} target="_blank" rel="noopener" class="text-xs text-muted-foreground hover:text-primary">map ↗</a></Show></li>)}</For></ol>
            </section>)}</For>
          <Show when={d().ideas}><p class="text-xs text-muted-foreground">{d().ideas} more idea{d().ideas === 1 ? "" : "s"} not on a day yet.</p></Show>
        </article>)}
    </Show>
  );
}
