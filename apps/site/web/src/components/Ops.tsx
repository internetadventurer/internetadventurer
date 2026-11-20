/**
 * Operations for the administrator: every member's sync at a glance, and a drill-down into one member's queue,
 * rate-limit windows, the last day of Foursquare calls, recent calls, cache versions and real-time pushes.
 */
import { useQuery } from "@tanstack/solid-query";
import { createMemo, createSignal, For, Show } from "solid-js";
import { Activity, Radio, Timer } from "@lucide/solid";
import { get } from "~/lib/api";
import { n } from "~/lib/utils";
import { Badge } from "~/components/ui/badge";
import { Progress } from "~/components/ui/progress";

const ago = (t?: number | null) => {
  if (!t) return "never";
  const s = Date.now() / 1000 - t;
  return s < 0 ? `in ${until(t)}` : s < 90 ? "just now" : s < 5400 ? `${Math.round(s / 60)} min ago` : s < 172800 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} d ago`;
};
const until = (t?: number | null) => {
  if (!t) return "—";
  const s = t - Date.now() / 1000;
  return s <= 0 ? "now" : s < 5400 ? `${Math.max(1, Math.round(s / 60))} min` : `${(s / 3600).toFixed(1)} h`;
};
const clock = (t: number) => new Date(t * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const STATE: Record<string, "ok" | "warn" | "bad" | "default"> = { finished: "ok", running: "default", paused: "warn", error: "bad", auth_error: "bad" };

/** One row per approved member; click a row to drill down. */
export function Fleet() {
  const q = useQuery(() => ({ queryKey: ["admin-ops"], queryFn: () => get("/api/v1/admin/ops"), refetchInterval: 15_000 }));
  const [open, setOpen] = createSignal<string | null>(null);
  return (
    <Show when={q.data} fallback={<p class="text-sm text-muted-foreground">Loading operations…</p>}>
      <div class="overflow-x-auto">
        <table class="w-full text-sm" data-testid="ops-fleet">
          <thead class="text-left text-xs text-muted-foreground"><tr>
            <th class="py-2 pr-3 font-medium">Member</th><th class="pr-3 font-medium">Sync</th><th class="pr-3 text-right font-medium">Queued</th>
            <th class="pr-3 text-right font-medium">Due now</th><th class="pr-3 text-right font-medium">Calls 1 h / 24 h</th>
            <th class="pr-3 font-medium">Rate limits</th><th class="pr-3 font-medium">Last push</th><th class="font-medium">Last pass</th></tr></thead>
          <tbody class="divide-y">
            <For each={q.data.members}>{(m: any) => (<>
              <tr class="cursor-pointer hover:bg-muted/40" onClick={() => setOpen(open() === m.id ? null : m.id)} aria-expanded={open() === m.id ? "true" : "false"}>
                <td class="py-2 pr-3"><div class="font-medium">{m.name}</div><div class="text-xs text-muted-foreground">@{m.handle}</div></td>
                <td class="pr-3"><Badge variant={m.error ? "bad" : STATE[m.state] ?? "default"}>{m.error ? "error" : m.state}</Badge>
                  <Show when={m.running}> <Badge variant="default"><Activity class="mr-1 inline h-3 w-3 animate-pulse" />running</Badge></Show></td>
                <td class="pr-3 text-right tabular-nums">{n(m.queue.pending + m.queue.running)}</td>
                <td class="pr-3 text-right tabular-nums">{n(m.queue.due)}<Show when={m.queue.oldest_due_age > 900}>
                  <span class="ml-1 text-xs text-warn" title="oldest due task waiting">({Math.round(m.queue.oldest_due_age / 60)} min)</span></Show></td>
                <td class="pr-3 text-right tabular-nums">{n(m.calls.last_hour)} / {n(m.calls.last_day)}
                  <Show when={m.calls.errors_hour}><span class="ml-1 text-xs text-bad">{m.calls.errors_hour} err</span></Show></td>
                <td class="pr-3 text-xs"><Show when={m.limited.length} fallback={<span class="text-muted-foreground">clear</span>}>
                  <For each={m.limited}>{(g: any) => <Badge variant="warn" class="mr-1">{g.group} · {until(g.until)}</Badge>}</For></Show></td>
                <td class="pr-3 text-xs text-muted-foreground">{ago(m.last_push?.at)}</td>
                <td class="text-xs text-muted-foreground">{ago(m.last_tick)}</td>
              </tr>
              <Show when={open() === m.id}><tr><td colspan={8} class="bg-muted/20 p-3"><Drill uid={m.id} /></td></tr></Show>
            </>)}</For>
          </tbody>
        </table>
      </div>
    </Show>
  );
}

/** Everything about one member's sync. */
export function Drill(props: { uid: string }) {
  const q = useQuery(() => ({ queryKey: ["admin-drill", props.uid], queryFn: () => get(`/api/v1/admin/users/${props.uid}/ops`), refetchInterval: 10_000 }));
  return (
    <Show when={q.data} fallback={<p class="text-sm text-muted-foreground">Loading…</p>}>
      <div class="grid gap-4 text-sm lg:grid-cols-2" data-testid="ops-drill">
        <Section title="Queue" icon={<Timer class="h-4 w-4" />}>
          <p class="text-xs text-muted-foreground">{n(q.data.queue.pending)} pending · {n(q.data.queue.due)} due now · {n(q.data.queue.running)} running ·
            {" "}{n(q.data.queue.failed)} failed{q.data.queue.next_at ? ` · next in ${until(q.data.queue.next_at)}` : ""}
            {q.data.lease ? ` · pass running (lease ${until(q.data.lease.until)})` : ""}</p>
          <table class="mt-2 w-full text-xs"><thead class="text-left text-muted-foreground"><tr><th class="py-1">Stage</th><th>Group</th>
            <th class="text-right">Pending</th><th class="text-right">Done</th><th class="text-right">Failed</th><th class="text-right">Skipped</th><th class="text-right">Next</th></tr></thead>
            <tbody><For each={q.data.queue.stages}>{(s: any) => (
              <tr class="border-t"><td class="py-1">{s.label}</td><td>{s.group}</td><td class="text-right tabular-nums">{n(s.pending + s.running)}</td>
                <td class="text-right tabular-nums">{n(s.done)}</td><td class={`text-right tabular-nums ${s.failed ? "text-bad" : ""}`}>{n(s.failed)}</td>
                <td class="text-right tabular-nums">{n(s.skipped)}</td><td class="text-right">{s.pending ? until(s.next_at) : "—"}</td></tr>
            )}</For></tbody></table>
          <Show when={q.data.queue.failed.length}>
            <details class="mt-2"><summary class="cursor-pointer text-xs font-medium text-bad">Failed tasks ({q.data.queue.failed.length})</summary>
              <ul class="mt-1 space-y-1 text-xs"><For each={q.data.queue.failed}>{(f: any) => (
                <li><span class="font-medium">{f.kind}</span> <span class="text-muted-foreground">{f.key} · {f.attempts}×</span><div class="text-bad">{f.last_error}</div></li>
              )}</For></ul></details>
          </Show>
        </Section>

        <Section title="Rate limits (rolling hour)" icon={<Activity class="h-4 w-4" />}>
          <div class="space-y-2"><For each={q.data.rate}>{(g: any) => (
            <div>
              <div class="flex justify-between text-xs"><span class="font-medium">{g.group}</span>
                <span class="tabular-nums text-muted-foreground">{n(g.used)} / {n(g.budget)} (limit {n(g.limit)}{g.remaining != null ? `, Foursquare says ${n(g.remaining)} left` : ""})
                  {g.wait ? ` · ${g.paused_until ? "paused" : "full"}, frees in ${until(Date.now() / 1000 + g.wait)}` : ""}</span></div>
              <Progress value={Math.min(100, (100 * g.used) / g.budget)} />
            </div>
          )}</For></div>
        </Section>

        <Section title={`Foursquare calls · last ${q.data.calls.history_hours > 24 ? 24 : q.data.calls.history_hours} h`}>
          <CallChart hourly={q.data.calls.hourly} />
        </Section>

        <Section title="Cache, snapshots & real-time" icon={<Radio class="h-4 w-4" />}>
          <dl class="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
            <dt class="text-muted-foreground">Data version</dt><dd class="tabular-nums">{q.data.cache.data_version}</dd>
            <dt class="text-muted-foreground">Dashboard snapshot</dt><dd>{q.data.cache.snapshot_at ? `v${q.data.cache.snapshot_version} · ${ago(q.data.cache.snapshot_at)}` : "stale (rebuilds next pass)"}</dd>
            <dt class="text-muted-foreground">Planner last ran</dt><dd>{ago(q.data.cache.last_plan_at)}</dd>
            <dt class="text-muted-foreground">Run</dt><dd>#{q.data.cache.run} · started {ago(q.data.cache.run_started_at)}{q.data.cache.run_finished_at ? ` · finished ${ago(q.data.cache.run_finished_at)}` : ""}</dd>
            <dt class="text-muted-foreground">Last real-time push</dt><dd>{q.data.realtime.last_push ? `${ago(q.data.realtime.last_push.at)} (checkin ${q.data.realtime.last_push.checkin})` : "none yet"}</dd>
            <dt class="text-muted-foreground">Last error</dt><dd class={q.data.error ? "text-bad" : ""}>{q.data.error ? `${q.data.error.where}: ${q.data.error.message}` : "none"}</dd>
          </dl>
        </Section>

        <Section title="Recent calls" class="lg:col-span-2">
          <div class="max-h-64 overflow-auto"><table class="w-full text-xs"><thead class="sticky top-0 bg-card text-left text-muted-foreground"><tr>
            <th class="py-1">Time</th><th>Group</th><th>Request</th><th class="text-right">Status</th><th class="text-right">Remaining</th></tr></thead>
            <tbody><For each={q.data.calls.recent}>{(r: any) => (
              <tr class="border-t"><td class="py-0.5 tabular-nums">{clock(r.ts)}</td><td>{r.grp}</td><td class="font-mono">{r.method} {r.path}</td>
                <td class={`text-right tabular-nums ${r.status >= 400 || r.status === 0 ? "text-bad" : ""}`}>{r.status}</td>
                <td class="text-right tabular-nums">{r.remaining == null ? "—" : `${n(r.remaining)}/${n(r.lim)}`}</td></tr>
            )}</For></tbody></table></div>
        </Section>
      </div>
    </Show>
  );
}

function Section(props: { title: string; icon?: any; class?: string; children: any }) {
  return (
    <section class={`rounded-xl border bg-card p-3 ${props.class ?? ""}`}>
      <h4 class="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{props.icon}{props.title}</h4>
      {props.children}
    </section>
  );
}

const GROUP_COLOR: Record<string, string> = { users: "bg-[#5B4BFF]", lists: "bg-[#14C79A]", venues: "bg-[#C9C2FF]", geo: "bg-[#0B1F4D]" };

/** 24 hourly columns, stacked by group; red marks rate-limited or failed calls. */
function CallChart(props: { hourly: any[] }) {
  const hours = createMemo(() => {
    const top = Math.floor(Date.now() / 3600000) * 3600;
    const cols = Array.from({ length: 24 }, (_, i) => ({ hour: top - (23 - i) * 3600, groups: {} as Record<string, number>, total: 0, bad: 0 }));
    for (const r of props.hourly) {
      const col = cols.find((c) => c.hour === Number(r.hour));
      if (!col) continue;
      col.groups[r.grp] = (col.groups[r.grp] ?? 0) + r.calls;
      col.total += r.calls;
      col.bad += r.limited + r.server + r.client;
    }
    return cols;
  });
  const max = () => Math.max(1, ...hours().map((c) => c.total));
  const groups = () => [...new Set(props.hourly.map((r) => r.grp))];
  return (
    <div>
      <div class="flex h-28 items-end gap-0.5" role="img" aria-label="Foursquare calls per hour, last 24 hours">
        <For each={hours()}>{(c) => (
          <div class="flex h-full flex-1 flex-col justify-end" title={`${new Date(c.hour * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}: ${c.total} calls${c.bad ? `, ${c.bad} not OK` : ""}\n${Object.entries(c.groups).map(([g, v]) => `${g} ${v}`).join(" · ")}`}>
            <For each={Object.entries(c.groups)}>{([g, v]) => <div class={GROUP_COLOR[g] ?? "bg-muted-foreground"} style={{ height: `${(100 * v) / max()}%` }} />}</For>
            <Show when={c.bad}><div class="h-0.5 bg-bad" /></Show>
          </div>
        )}</For>
      </div>
      <div class="mt-1 flex justify-between text-[10px] text-muted-foreground"><span>24 h ago</span><span>peak {n(max())}/h</span><span>now</span></div>
      <div class="mt-1 flex flex-wrap gap-2 text-[11px]"><For each={groups()}>{(g) => <span class="flex items-center gap-1"><span class={`h-2 w-2 rounded-sm ${GROUP_COLOR[g] ?? "bg-muted-foreground"}`} />{g}</span>}</For>
        <span class="flex items-center gap-1"><span class="h-0.5 w-2 bg-bad" />not OK</span></div>
    </div>
  );
}
