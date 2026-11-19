/**
 * Admin › KPIs: the product's measures (archive, editorial, audience, quality) with where each comes from, the privacy
 * incident log, and two accuracy checks made on the administrator's own data (merged duplicates, found trips).
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/solid-query";
import { createSignal, For, Show } from "solid-js";
import { Check, RefreshCw, X } from "@lucide/solid";
import { errText, get, post } from "~/lib/api";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Badge } from "~/components/ui/badge";

type Kpi = { group: string; name: string; value: number | null; unit: string; detail?: string; source: string; measurable: "yes" | "partly" | "no"; target?: string };
type Incident = { id: string; at: number; what: string; affected: number | null; cause: string | null; fixed_at: number | null };
const GROUPS = ["Archive", "Editorial", "Audience", "Quality"];
const day = (s: number) => new Date(s * 1000).toISOString().slice(0, 10);
const shown = (k: Kpi) => (k.value == null ? "—" : `${k.value.toLocaleString("en-US")}${k.unit === "%" ? "%" : ""}`);

export function KpiPanel() {
  const qc = useQueryClient();
  const [fresh, setFresh] = createSignal(0);
  const q = useQuery(() => ({ queryKey: ["admin-kpis", fresh()], queryFn: () => get<{ at: number; members_counted: number; kpis: Kpi[]; incidents: Incident[] }>("/api/v1/admin/kpis", fresh() ? { fresh: 1 } : undefined), staleTime: 300_000 }));
  return (
    <div class="space-y-6" data-testid="admin-kpis">
      <div class="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <Show when={q.data}>{(d) => <span>Worked out {new Date(d().at * 1000).toLocaleString()} over {d().members_counted} member{d().members_counted === 1 ? "" : "s"}; reader figures are the last 30 days.</span>}</Show>
        <Button variant="outline" size="sm" class="ml-auto" disabled={q.isFetching} onClick={() => setFresh((n) => n + 1)} data-testid="kpis-refresh">
          <RefreshCw class="mr-1.5 h-4 w-4" />Work out again</Button>
      </div>
      <Show when={q.error}><p role="alert" class="text-sm text-destructive">{errText(q.error)}</p></Show>
      <Show when={q.data}>{(d) => <>
        <For each={GROUPS}>{(g) => (
          <Card><CardHeader title={g} />
            <CardContent>
              <dl class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <For each={d().kpis.filter((k) => k.group === g)}>{(k) => (
                  <div class="rounded-2xl border bg-card p-4" data-testid="kpi">
                    <dt class="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{k.name}
                      <Show when={k.measurable !== "yes"}><Badge variant="outline">{k.measurable === "partly" ? "partly measured" : "not measured"}</Badge></Show></dt>
                    <dd class="mt-1 font-display text-2xl font-semibold tabular-nums">{shown(k)}
                      <Show when={k.unit && k.unit !== "%"}><span class="ml-1 text-sm font-normal text-muted-foreground">{k.unit}</span></Show>
                      <Show when={k.target}><span class="ml-2 text-xs font-normal text-muted-foreground">target {k.target}</span></Show></dd>
                    <Show when={k.detail}><dd class="mt-1 text-xs text-muted-foreground">{k.detail}</dd></Show>
                    <dd class="mt-1 text-[11px] text-muted-foreground/80">From {k.source}</dd>
                  </div>)}</For>
              </dl>
            </CardContent></Card>)}</For>
        <Incidents list={d().incidents} onChange={() => qc.invalidateQueries({ queryKey: ["admin-kpis"] })} />
        <Audit kind="duplicates" title="Check merged duplicates" what="Photos your libraries treated as the same picture. Say whether each pair really is one photo." onDone={() => qc.invalidateQueries({ queryKey: ["admin-kpis"] })} />
        <Audit kind="trips" title="Check found trips" what="Trips found in your own check-ins. Say whether each is one real trip, with the right dates." onDone={() => qc.invalidateQueries({ queryKey: ["admin-kpis"] })} />
      </>}</Show>
    </div>
  );
}

function Incidents(props: { list: Incident[]; onChange: () => void }) {
  const [what, setWhat] = createSignal(""), [cause, setCause] = createSignal(""), [affected, setAffected] = createSignal("");
  const add = useMutation(() => ({
    mutationFn: () => post("/api/v1/admin/kpis/incidents", { what: what(), cause: cause(), affected: affected() ? Number(affected()) : undefined }),
    onSuccess: () => { setWhat(""); setCause(""); setAffected(""); props.onChange(); },
  }));
  const fix = useMutation(() => ({ mutationFn: (id: string) => post(`/api/v1/admin/kpis/incidents/${id}/fixed`, {}), onSuccess: props.onChange }));
  return (
    <Card data-testid="incidents"><CardHeader title="Privacy incidents" subtitle="Anything shown beyond its audience, or inside a privacy zone. The target is none." />
      <CardContent class="space-y-4">
        <Show when={props.list.length} fallback={<p class="text-sm text-muted-foreground">None recorded.</p>}>
          <ul class="divide-y text-sm">
            <For each={props.list}>{(i) => (
              <li class="flex flex-wrap items-start gap-2 py-2">
                <span class="w-24 shrink-0 tabular-nums text-muted-foreground">{day(i.at)}</span>
                <span class="min-w-0 flex-1">{i.what}{i.affected != null ? ` (${i.affected} affected)` : ""}
                  <Show when={i.cause}><span class="block text-xs text-muted-foreground">Cause: {i.cause}</span></Show></span>
                <Show when={i.fixed_at} fallback={<Button size="sm" variant="outline" disabled={fix.isPending} onClick={() => fix.mutate(i.id)}>Mark fixed</Button>}>
                  <Badge variant="outline">fixed {day(i.fixed_at!)}</Badge></Show>
              </li>)}</For>
          </ul>
        </Show>
        <form class="grid gap-2 sm:grid-cols-[1fr_1fr_8rem_auto]" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
          <label class="text-sm"><span class="sr-only">What was shown, to whom</span>
            <input class="w-full rounded-lg border bg-background px-3 py-2" placeholder="What was shown, and to whom" value={what()} onInput={(e) => setWhat(e.currentTarget.value)} required data-testid="incident-what" /></label>
          <label class="text-sm"><span class="sr-only">Cause</span>
            <input class="w-full rounded-lg border bg-background px-3 py-2" placeholder="Cause, if known" value={cause()} onInput={(e) => setCause(e.currentTarget.value)} /></label>
          <label class="text-sm"><span class="sr-only">People affected</span>
            <input class="w-full rounded-lg border bg-background px-3 py-2" inputmode="numeric" pattern="[0-9]*" placeholder="Affected" value={affected()} onInput={(e) => setAffected(e.currentTarget.value)} /></label>
          <Button type="submit" disabled={add.isPending || !what().trim()} data-testid="incident-add">Record</Button>
        </form>
        <Show when={add.error}><p role="alert" class="text-sm text-destructive">{errText(add.error)}</p></Show>
      </CardContent></Card>
  );
}

function Audit(props: { kind: "duplicates" | "trips"; title: string; what: string; onDone: () => void }) {
  const [open, setOpen] = createSignal(false);
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["kpi-audit", props.kind], queryFn: () => get<{ items: any[] }>(`/api/v1/admin/kpis/audit/${props.kind}`), enabled: open() }));
  const answer = useMutation(() => ({
    mutationFn: (b: { item: string; correct: boolean }) => post("/api/v1/admin/kpis/audit", { kind: props.kind, ...b }),
    onSuccess: (_r, b) => {
      qc.setQueryData(["kpi-audit", props.kind], (d: any) => (d ? { ...d, items: d.items.filter((x: any) => x.item !== b.item) } : d));
      props.onDone();
    },
  }));
  return (
    <Card data-testid={`audit-${props.kind}`}><CardHeader title={props.title} subtitle={props.what} />
      <CardContent>
        <Show when={open()} fallback={<Button variant="outline" onClick={() => setOpen(true)} data-testid={`audit-${props.kind}-start`}>Start checking</Button>}>
          <Show when={q.status === "success"} fallback={<p class="text-sm text-muted-foreground">{q.error ? errText(q.error) : "Loading a sample…"}</p>}>
            <Show when={q.data!.items.length} fallback={<p class="text-sm text-muted-foreground">Nothing left to check right now.</p>}>
              <ul class="divide-y">
                <For each={q.data!.items}>{(it) => (
                  <li class="flex flex-wrap items-center gap-3 py-2 text-sm">
                    <Show when={props.kind === "duplicates"} fallback={<span class="min-w-0 flex-1"><b>{it.name}</b>
                      <span class="block text-xs text-muted-foreground">{it.start} to {it.end} · {it.days} day{it.days === 1 ? "" : "s"}{it.countries?.length ? ` · ${it.countries.join(", ")}` : ""}</span></span>}>
                      <span class="flex min-w-0 flex-1 items-center gap-2">
                        <Show when={it.thumb}><img src={it.thumb} alt="Photo kept" width="64" height="64" class="h-16 w-16 rounded-lg object-cover" loading="lazy" /></Show>
                        <img src={it.other} alt="Photo it was matched with" width="64" height="64" class="h-16 w-16 rounded-lg object-cover" loading="lazy" />
                        <span class="text-xs text-muted-foreground">{it.date}</span></span>
                    </Show>
                    <Button size="sm" variant="outline" disabled={answer.isPending} onClick={() => answer.mutate({ item: it.item, correct: true })} aria-label={`Right: ${it.name ?? it.item}`}><Check class="h-4 w-4" /></Button>
                    <Button size="sm" variant="outline" disabled={answer.isPending} onClick={() => answer.mutate({ item: it.item, correct: false })} aria-label={`Wrong: ${it.name ?? it.item}`}><X class="h-4 w-4" /></Button>
                  </li>)}</For>
              </ul>
            </Show>
          </Show>
        </Show>
      </CardContent></Card>
  );
}
