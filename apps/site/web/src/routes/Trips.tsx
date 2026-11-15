import { useMutation, useQuery, useQueryClient } from "@tanstack/solid-query";
import { useNavigate, useSearch } from "@tanstack/solid-router";
import { createMemo, createSignal, For, Show } from "solid-js";
import { Camera, Download, EyeOff, Eye, Home, Link2, Merge, Pencil, Plane, Scissors, SlidersHorizontal, X } from "@lucide/solid";
import { get, post } from "~/lib/api";
import { n } from "~/lib/utils";
import { downloadPhotos } from "~/lib/photos";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Badge } from "~/components/ui/badge";
import { Skeleton } from "~/components/ui/skeleton";
import { PageHeader, Stat } from "~/components/Stat";
import { TripMap } from "~/components/TripMap";
import { Journal } from "~/components/Journal";

const fmtRange = (a: string, b: string) => (a === b ? a : `${a} → ${b}`);
const photoUrl = (id: string, thumb?: boolean) => `/api/v1/photos/${encodeURIComponent(id)}${thumb ? "?thumb=1" : ""}`;
const errText = (e: any) => String(e?.message ?? "").replace(/^\d+ /, "").replace(/^\{"detail":"|"\}$/g, "");

/** Private: trips inferred from the member's checkins, with journals, maps, edits and downloads. */
export default function Trips() {
  const search = useSearch({ from: "/trips" }) as () => { id?: string; year?: string };
  const navigate = useNavigate();
  const go = (s: Record<string, string | undefined>) => navigate({ to: "/trips", search: { ...search(), ...s } as any });
  const q = useQuery(() => ({ queryKey: ["trips"], queryFn: () => get("/api/v1/trips") }));
  const [showHidden, setShowHidden] = createSignal(false);
  const [showSettings, setShowSettings] = createSignal(false);
  const year = () => (search().year ? Number(search().year) : null);
  const list = createMemo(() => (q.data?.trips ?? []).filter((t: any) => (showHidden() || !t.hidden) && (!year() || t.year === year())));
  const ySum = () => (q.data?.years ?? []).find((y: any) => y.year === year());
  return (
    <>
      <PageHeader title={<><Plane class="mr-2 inline h-7 w-7 text-primary" />Trips</>}
        subtitle="Inferred from your checkins: time away from home, with nearby cities grouped together. Only you see these; your public profile shows just how many trips and days away."
        actions={<div class="flex gap-2">
          <Button variant="outline" onClick={() => setShowSettings(!showSettings())}><SlidersHorizontal class="h-4 w-4" />Detection</Button>
          <a href="/trips/export.kml" class="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium ring-1 ring-border hover:bg-muted"><Download class="h-4 w-4" />All trips (KML)</a>
        </div>} />
      <Show when={q.data} fallback={<Skeleton class="h-96" />}>
        <Show when={showSettings()}><Settings data={q.data} /></Show>
        <Show when={q.data.homes.length}>
          <p class="mb-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground"><Home class="h-4 w-4" />Home:
            <For each={q.data.homes}>{(h: any, i) => <span><b class="text-foreground">{h.name}</b> ({h.from} → {i() === q.data.homes.length - 1 ? "now" : h.to})</span>}</For>
          </p>
        </Show>
        <div class="mb-4 flex flex-wrap gap-2">
          <button onClick={() => go({ year: undefined })} class={`rounded-full px-3 py-1 text-sm ring-1 ring-border ${!year() ? "bg-primary text-primary-foreground ring-primary" : "hover:bg-muted"}`}>All years</button>
          <For each={q.data.years}>{(y: any) => (
            <button onClick={() => go({ year: String(y.year) })} class={`rounded-full px-3 py-1 text-sm ring-1 ring-border ${year() === y.year ? "bg-primary text-primary-foreground ring-primary" : "hover:bg-muted"}`}>
              {y.year} <span class="opacity-70">{y.trips}</span></button>
          )}</For>
        </div>
        <div class="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
          <Show when={ySum()} fallback={<>
            <Stat big label="Trips" value={n(q.data.totals.trips)} />
            <Stat label="Days away" value={n(q.data.totals.days)} />
            <Stat label="Countries on trips" value={n(q.data.totals.countries)} />
            <Stat label="Years travelled" value={n(q.data.years.length)} />
          </>}>{(y) => <>
            <Stat big label={`Trips in ${y().year}`} value={n(y().trips)} />
            <Stat label="Days away" value={n(y().days)} hint={`${n(y().km)} km`} />
            <Stat label="Countries" value={n(y().countries.length)} hint={y().countries.slice(0, 4).join(", ")} />
            <Stat label="Top destinations" value={<span class="text-base">{y().top.join(" · ") || "—"}</span>}
              hint={y().longest ? `Longest: ${y().longest.name} (${y().longest.days} days)` : undefined} />
          </>}</Show>
        </div>
        <div class="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <Card><CardHeader title={`${list().length} trip${list().length === 1 ? "" : "s"}`}
              action={<label class="flex items-center gap-1.5 text-xs text-muted-foreground"><input type="checkbox" checked={showHidden()}
                onChange={(e) => setShowHidden(e.currentTarget.checked)} />Show hidden</label>} />
            <CardContent class="max-h-[70vh] divide-y overflow-auto p-0">
              <For each={list()} fallback={<p class="p-6 text-sm text-muted-foreground">No trips yet. They appear once your history shows time away from home.</p>}>{(t: any) => (
                <button onClick={() => go({ id: t.id })} data-testid={`trip-${t.start}`}
                  class={`block w-full px-5 py-3 text-left hover:bg-muted/50 ${search().id === t.id ? "bg-primary/5 shadow-[inset_3px_0_0_var(--emerald)]" : ""} ${t.hidden ? "opacity-60" : ""}`}>
                  <div class="flex items-center gap-2 font-medium">{t.name}
                    <Show when={t.hidden}><Badge>hidden</Badge></Show><Show when={t.shared}><Badge variant="ok">shared</Badge></Show></div>
                  <div class="text-xs text-muted-foreground">{fmtRange(t.start, t.end)} · {t.days} day{t.days === 1 ? "" : "s"} · {t.checkins} checkins · {n(t.km)} km</div>
                  <div class="mt-0.5 truncate text-xs text-muted-foreground">{t.cities.slice(0, 6).join(" · ")}</div>
                </button>
              )}</For>
            </CardContent></Card>
          <Show when={search().id} fallback={<Card class="grid place-items-center p-10 text-center text-sm text-muted-foreground">Pick a trip to see its journal, map and photos.</Card>}>
            {(id) => <TripDetail id={id()} onGone={() => go({ id: undefined })} />}
          </Show>
        </div>
      </Show>
    </>
  );
}

function Settings(props: { data: any }) {
  const qc = useQueryClient();
  const [s, setS] = createSignal({ ...props.data.settings });
  const save = useMutation(() => ({ mutationFn: (body: any) => post("/api/v1/trips/settings", { settings: body }),
    onSuccess: (d: any) => { qc.setQueryData(["trips"], d); setS({ ...d.settings }); } }));
  const rows: [string, string, string][] = [["away_km", "Away from home beyond", "km"], ["merge_km", "Group cities within", "km"],
    ["gap_days", "A trip ends after", "days without checkins"]];
  return (
    <Card class="mb-6"><CardHeader title="Detection" subtitle="How trips are inferred. Changes recompute everything; your edits are kept." />
      <CardContent class="space-y-4 text-sm">
        <For each={rows}>{([k, label, unit]) => {
          const [lo, hi] = props.data.limits[k];
          return (
            <label class="flex flex-wrap items-center gap-3">
              <span class="w-48">{label}</span>
              <input type="range" min={lo} max={hi} step={k === "gap_days" ? 1 : 10} value={(s() as any)[k]} aria-label={label}
                onInput={(e) => setS({ ...s(), [k]: Number(e.currentTarget.value) })} class="w-64 accent-[var(--primary)]" />
              <span class="tabular-nums"><b>{(s() as any)[k]}</b> {unit}</span>
            </label>
          );
        }}</For>
        <div class="flex gap-2">
          <Button disabled={save.isPending} onClick={() => save.mutate(s())}>{save.isPending ? "Recomputing…" : "Apply"}</Button>
          <Button variant="outline" onClick={() => save.mutate(null)}>Reset to defaults</Button>
        </div>
      </CardContent></Card>
  );
}

function TripDetail(props: { id: string; onGone: () => void }) {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["trip", props.id], queryFn: () => get(`/api/v1/trips/${encodeURIComponent(props.id)}`), retry: false }));
  const [tab, setTab] = createSignal<"journal" | "map">("journal");
  const [renaming, setRenaming] = createSignal(false);
  const [name, setName] = createSignal("");
  const [note, setNote] = createSignal<string | null>(null);
  const [progress, setProgress] = createSignal<string | null>(null);
  const edit = useMutation(() => ({
    mutationFn: (a: { action: string; body?: any }) => post(`/api/v1/trips/${encodeURIComponent(props.id)}/${a.action}`, a.body ?? {}),
    onSuccess: (d: any, a) => {
      if (a.action === "share") { qc.invalidateQueries({ queryKey: ["trips"] }); qc.invalidateQueries({ queryKey: ["trip", props.id] }); return; }
      qc.setQueryData(["trips"], d);
      if (!d.trips.some((t: any) => t.id === props.id)) props.onGone();
      else qc.invalidateQueries({ queryKey: ["trip", props.id] });
      setRenaming(false); setNote(null);
    },
    onError: (e: any) => setNote(errText(e)),
  }));
  const photos = useMutation(() => ({
    mutationFn: () => downloadPhotos({ trip: props.id, name: `trip-${q.data.trip.start}-photos` }, (d, t) => setProgress(`${d} of ${t} photos`)),
    onSettled: () => setProgress(null),
    onSuccess: (got: number) => setNote(got ? `${got} photos downloaded` : "This trip has no photos."),
  }));
  const share = () => q.data?.share ? `${location.origin}${q.data.share}` : null;
  return (
    <div>
    <Show when={!q.isError} fallback={<Card class="p-6 text-sm">This trip changed. Pick it again from the list.</Card>}>
    <Show when={q.data} fallback={<Skeleton class="h-96" />}>
      {(d) => (
        <Card data-testid="trip-detail">
          <CardContent class="space-y-4 pt-5">
            <div class="flex flex-wrap items-start gap-3">
              <Show when={renaming()} fallback={
                <div class="min-w-0 flex-1"><h2 class="font-display text-2xl font-semibold">{d().trip.name}</h2>
                  <p class="text-sm text-muted-foreground">{fmtRange(d().trip.start, d().trip.end)} · {d().trip.days} day{d().trip.days === 1 ? "" : "s"} · {d().trip.countries.join(", ")}
                    <Show when={d().trip.renamed}> · auto: {d().trip.auto_name}</Show></p></div>}>
                <form class="flex flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); edit.mutate({ action: "rename", body: { name: name() } }); }}>
                  <input value={name()} onInput={(e) => setName(e.currentTarget.value)} aria-label="Trip name" maxlength={120}
                    class="min-w-0 flex-1 rounded-lg border bg-background px-3 py-1.5" placeholder={d().trip.auto_name} />
                  <Button type="submit" size="sm">Save</Button><Button type="button" size="sm" variant="ghost" onClick={() => setRenaming(false)}><X class="h-4 w-4" /></Button>
                </form>
              </Show>
            </div>
            <div class="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => { setName(d().trip.renamed ? d().trip.name : ""); setRenaming(true); }}><Pencil class="h-4 w-4" />Rename</Button>
              <Button size="sm" variant="outline" onClick={() => edit.mutate({ action: "hide", body: { hidden: !d().trip.hidden } })}>
                <Show when={d().trip.hidden} fallback={<><EyeOff class="h-4 w-4" />Hide</>}><Eye class="h-4 w-4" />Unhide</Show></Button>
              <Show when={d().trip.merged} fallback={<Button size="sm" variant="outline" onClick={() => edit.mutate({ action: "merge_next" })}><Merge class="h-4 w-4" />Merge with next</Button>}>
                <Button size="sm" variant="outline" onClick={() => edit.mutate({ action: "unmerge" })}><Merge class="h-4 w-4" />Unmerge</Button></Show>
              <Button size="sm" variant="outline" onClick={() => edit.mutate({ action: "share", body: { shared: !d().share } })}>
                <Link2 class="h-4 w-4" />{d().share ? "Stop sharing" : "Share journal"}</Button>
              <a href={`/trips/export.kml?id=${encodeURIComponent(props.id)}`} class="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium ring-1 ring-border hover:bg-muted"><Download class="h-4 w-4" />KML</a>
              <Button size="sm" variant="outline" disabled={photos.isPending || !d().journal.photos} onClick={() => photos.mutate()}>
                <Camera class="h-4 w-4" />{photos.isPending ? progress() ?? "Preparing…" : `Photos (${d().journal.photos})`}</Button>
            </div>
            <Show when={share()}>{(url) => (
              <div class="flex flex-wrap items-center gap-2 rounded-xl bg-primary/5 px-3 py-2 text-sm">Anyone with this link can read this journal (first names only, no home):
                <input readonly value={url()} aria-label="Share link" class="min-w-64 flex-1 rounded-lg border bg-background px-2 py-1 text-xs" onFocus={(e) => e.currentTarget.select()} />
                <Button size="sm" variant="ghost" onClick={() => { navigator.clipboard?.writeText(url()); setNote("Link copied"); }}>Copy</Button>
              </div>)}</Show>
            <Show when={note()}><p role="status" class="text-sm text-muted-foreground">{note()}</p></Show>
            <div class="flex gap-1 border-b">
              <For each={[["journal", "Journal"], ["map", "Map & checkins"]] as const}>{([k, label]) => (
                <button onClick={() => setTab(k)} aria-pressed={tab() === k ? "true" : "false"}
                  class={`-mb-px border-b-2 px-3 py-2 text-sm ${tab() === k ? "border-primary font-semibold text-primary" : "border-transparent text-muted-foreground"}`}>{label}</button>
              )}</For>
            </div>
            <Show when={tab() === "journal"} fallback={<>
              <TripMap checkins={d().checkins} />
              <ol class="divide-y text-sm">
                <For each={d().checkins}>{(c: any, i) => (
                  <li class="flex items-center gap-3 py-2">
                    <span class="w-6 text-right tabular-nums text-muted-foreground">{i() + 1}</span>
                    <div class="min-w-0 flex-1"><b>{c.venue}</b> <span class="text-muted-foreground">· {c.city} · {c.at}</span></div>
                    <Show when={i() > 0}><Button size="sm" variant="ghost" title="Start a new trip at this checkin"
                      onClick={() => edit.mutate({ action: "split", body: { checkin_id: c.id } })}><Scissors class="h-4 w-4" />Split here</Button></Show>
                  </li>
                )}</For>
              </ol>
            </>}>
              <Journal journal={d().journal} photoUrl={photoUrl} />
            </Show>
          </CardContent>
        </Card>
      )}
    </Show>
    </Show>
    </div>
  );
}
