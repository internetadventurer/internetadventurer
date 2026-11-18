/**
 * Check in from the web: pick a place near you (yours first, then notable places), find one of yours by name, or name
 * a new one where you are. Choose who sees it; nobody is the default.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/solid-query";
import { createSignal, For, Show } from "solid-js";
import { LocateFixed, MapPin } from "@lucide/solid";
import { errText, get, post } from "~/lib/api";
import { date } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";

type Pick = { venue_id?: string; place_id?: string; name: string; sub?: string };
const pill = (on: boolean) => `rounded-full px-2.5 py-1 text-xs ring-1 transition ${on ? "bg-primary text-primary-foreground ring-primary" : "ring-border hover:bg-muted"}`;

export function CheckInCard(props: { circles: { id: string; name: string }[] }) {
  const qc = useQueryClient();
  const [pos, setPos] = createSignal<{ lat: number; lng: number } | null>(null), [locErr, setLocErr] = createSignal("");
  const [q, setQ] = createSignal(""), [pick, setPick] = createSignal<Pick | null>(null), [newName, setNewName] = createSignal("");
  const [note, setNote] = createSignal(""), [to, setTo] = createSignal<string[]>([]), [msg, setMsg] = createSignal(""), [pub, setPub] = createSignal(false);
  const fed = useQuery(() => ({ queryKey: ["federation"], queryFn: () => get("/api/v1/federation") }));
  // nearby places are fetched straight into a signal from the button and the search box (no query to suspend on)
  const [near, setNear] = createSignal<any>(null);
  let seq = 0, timer: any;
  const lookup = async () => {
    const mine = ++seq, p = pos(), text = q().trim();
    if (!p && text.length < 2) return setNear(null);
    try { const d = await get("/api/v1/checkin/nearby", { lat: p?.lat, lng: p?.lng, q: text }); if (mine === seq) setNear(d); }
    catch (e) { if (mine === seq) setLocErr(errText(e)); }
  };
  const search = (v: string) => { setQ(v); clearTimeout(timer); timer = setTimeout(lookup, 250); };
  const mine = useQuery(() => ({ queryKey: ["checkin-mine"], queryFn: () => get("/api/v1/checkin/mine") }));
  const locate = () => {
    setLocErr("");
    if (!navigator.geolocation) return setLocErr("This browser can't share its location. Find one of your places by name instead.");
    navigator.geolocation.getCurrentPosition((p) => { setPos({ lat: p.coords.latitude, lng: p.coords.longitude }); lookup(); },
      () => setLocErr("Location wasn't shared. Find one of your places by name instead."), { enableHighAccuracy: true, timeout: 10_000 });
  };
  const send = useMutation(() => ({
    mutationFn: () => {
      const p = pick();
      const where = p ? { venue_id: p.venue_id, place_id: p.place_id } : { name: newName(), lat: pos()?.lat, lng: pos()?.lng };
      return post("/api/v1/checkin", { ...where, note: note(), circles: to(), public: pub(), tz: -new Date().getTimezoneOffset() });
    },
    onSuccess: (r: any) => {
      setMsg(`Checked in at ${r.place.name}${r.public ? ", public" : r.shared_with ? `, shared with ${r.shared_with === 1 ? "one circle" : `${r.shared_with} circles`}` : ", just for you"}${r.federated ? ` (sent to ${r.federated} on other servers)` : ""}.`);
      setPick(null); setNewName(""); setNote(""); setTo([]); setPub(false);
      qc.invalidateQueries({ queryKey: ["checkin-mine"] });
    },
    onError: (e) => setMsg(errText(e)),
  }));
  const toggle = (id: string) => setTo(to().includes(id) ? to().filter((x) => x !== id) : [...to(), id]);
  const ready = () => Boolean(pick()) || (Boolean(newName().trim()) && Boolean(pos()));

  return (
    <Card data-testid="checkin"><CardHeader title="Check in" subtitle="It joins your own history. Choose who sees it; by default, nobody does." />
      <CardContent class="space-y-3 text-sm">
        <div class="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={locate}><LocateFixed class="h-3.5 w-3.5" />Places near me</Button>
          <Input aria-label="Find one of your places" placeholder="…or find one of your places" value={q()} onInput={(e) => search(e.currentTarget.value)} class="max-w-64" />
        </div>
        <Show when={locErr()}><p class="text-xs text-bad">{locErr()}</p></Show>
        <Show when={near()}>{(d) => (
          <ul class="max-h-56 space-y-1 overflow-auto">
            <For each={d().yours}>{(v: any) => <li><button type="button" class={pill(pick()?.venue_id === v.id)}
              onClick={() => setPick({ venue_id: v.id, name: v.name })}>{v.name}<span class="opacity-70"> · {[v.city, v.km != null ? `${v.km} km` : null].filter(Boolean).join(" · ")}</span></button></li>}</For>
            <For each={d().reference}>{(p: any) => <li><button type="button" class={pill(pick()?.place_id === p.id)}
              onClick={() => setPick({ place_id: p.id, name: p.name })}>{p.name}<span class="opacity-70"> · {p.kind} · {p.km} km</span></button></li>}</For>
          </ul>)}
        </Show>
        <Show when={pos() && !pick()}>
          <Input aria-label="New place name" placeholder={`Somewhere new${near()?.city ? ` in ${near().city.name}` : ""}: name it`} value={newName()} onInput={(e) => setNewName(e.currentTarget.value)} maxlength={120} />
        </Show>
        <Show when={pick()}><p class="flex items-center gap-1"><MapPin class="h-3.5 w-3.5" /><b>{pick()!.name}</b>
          <button type="button" class="ml-2 text-xs text-muted-foreground hover:underline" onClick={() => setPick(null)}>change</button></p></Show>
        <Input aria-label="Note" placeholder="A note (optional)" value={note()} onInput={(e) => setNote(e.currentTarget.value)} maxlength={280} />
        <div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="Who sees it">
          <span class="text-xs text-muted-foreground">Share with</span>
          <For each={props.circles}>{(c) => <button type="button" class={pill(to().includes(c.id))} aria-pressed={to().includes(c.id) ? "true" : "false"} onClick={() => toggle(c.id)}>{c.name}</button>}</For>
          <Show when={fed.data?.enabled}><button type="button" class={pill(pub())} aria-pressed={pub() ? "true" : "false"} onClick={() => setPub(!pub())}>Public</button></Show>
          <Show when={!to().length && !pub()}><span class="text-xs text-muted-foreground">· just you</span></Show>
        </div>
        <Button disabled={!ready() || send.isPending} onClick={() => send.mutate()}>Check in</Button>
        <Show when={msg()}><p role="status" class="rounded-xl bg-muted px-3 py-2">{msg()}</p></Show>
        <Show when={mine.data?.checkins?.length}>
          <details><summary class="cursor-pointer text-xs text-muted-foreground">Your recent shared check-ins</summary>
            <ul class="mt-2 space-y-1 text-xs"><For each={mine.data.checkins}>{(c: any) => <li>{c.name}{c.city ? `, ${c.city}` : ""} · {date(c.at)} · {c.circles.join(", ")}</li>}</For></ul></details>
        </Show>
      </CardContent></Card>
  );
}

/** Check-ins your connections shared with a circle you're in. */
export function CircleFeed() {
  const q = useQuery(() => ({ queryKey: ["circle-feed"], queryFn: () => get("/api/v1/circles/feed") }));
  return (
    <Card data-testid="circle-feed"><CardHeader title="From your circles" subtitle="Check-ins your people shared with you, the last two months." />
      <CardContent class="text-sm">
        <Show when={q.data?.checkins?.length} fallback={<p class="text-muted-foreground">Nothing shared with you yet.</p>}>
          <ul class="space-y-2"><For each={q.data.checkins}>{(c: any) => <li><b>{c.by.name}</b>{c.remote ? <span class="text-xs text-muted-foreground"> {c.by.handle}</span> : null}{c.name ? <> at <b>{c.name}</b>{c.city ? `, ${c.city}` : ""}</> : null}
            <span class="text-xs text-muted-foreground"> · {date(c.at, 16).replace("T", " ")}</span>{c.note ? <p class="text-muted-foreground">{c.remote ? c.note : `“${c.note}”`}</p> : null}
            {c.remote && c.url ? <a href={c.url} target="_blank" rel="noopener" class="text-xs text-primary hover:underline">open on their server</a> : null}</li>}</For></ul>
        </Show>
      </CardContent></Card>
  );
}
