// Per-member sync controls, live progress and best-of list publishing. Used on Account (yourself) and Admin (any member).
import { useMutation, useQuery, useQueryClient } from "@tanstack/solid-query";
import { createMemo, createSignal, For, Show } from "solid-js";
import { ExternalLink, ListPlus, RefreshCw, RotateCcw } from "@lucide/solid";
import { get, post } from "~/lib/api";
import { date, n } from "~/lib/utils";
import { Button } from "~/components/ui/button";
import { Badge } from "~/components/ui/badge";
import { Progress } from "~/components/ui/progress";

/** Endpoints for yourself, or for a member when the administrator is looking. */
type Target = { key: string; progress: string; restart: string; lists: string; publish: string; admin?: boolean };
export const SELF: Target = { key: "self", progress: "/api/v1/sync/progress", restart: "/api/v1/sync/restart",
  lists: "/api/v1/lists/publish", publish: "/api/v1/lists/publish" };
export const member = (uid: string): Target => ({ key: uid, progress: `/api/v1/admin/users/${uid}/progress`,
  restart: `/api/v1/admin/users/${uid}/sync`, lists: `/api/v1/admin/users/${uid}/lists`, publish: `/api/v1/admin/users/${uid}/lists`, admin: true });

/** Wake the background sync loop (Layout) so queued work starts now instead of at its next scheduled tick. */
const kickSync = () => window.dispatchEvent(new Event("ia:sync-kick"));

const STATE: Record<string, [string, "ok" | "warn" | "bad" | "default"]> = {
  finished: ["Up to date", "ok"], running: ["Syncing", "warn"], paused: ["Paused", "warn"], auth_error: ["Reconnect needed", "bad"],
  error: ["Error", "bad"], stuck: ["Stalled", "bad"],
};

/** "14:05 (in 23 min)" in the viewer's own time zone. */
export const resumes = (until: number) => {
  const mins = Math.max(1, Math.round((until * 1000 - Date.now()) / 60_000));
  const at = new Date(until * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return `${at} (in ${mins < 90 ? `${mins} min` : `${Math.round(mins / 60)} h`})`;
};
/** A pause from the snapshot that's still in force (a stale one whose window passed is just "resuming"). */
export const activePause = (p: any) => (p && p.until * 1000 > Date.now() ? p : null);

function PauseNotice(props: { pause: any }) {
  return (
    <Show when={activePause(props.pause)}>{(p) => (
      <div role="status" data-testid="pause-notice" class="space-y-1 rounded-xl border border-warn/40 bg-warn/10 px-3 py-2 text-sm">
        <Show when={p().groups.length}>
          <p><b>{p().blocked ? "Paused" : "Partly paused"} by Foursquare rate limits</b>: {p().groups.map((g: any) => g.label).join(", ")}.
            {" "}Resumes {resumes(Math.min(...p().groups.map((g: any) => g.until)))}. Nothing to do: it carries on by itself.</p>
        </Show>
        <For each={p().credits}>{(c: any) => (
          <p><b>{c.label} is paused</b>: Foursquare reported its credits are used up. {n(c.pending)} queued; next try {resumes(c.until)}
            {c.backoff ? `, then backing off up to 24 h` : ""}.</p>
        )}</For>
      </div>
    )}</Show>
  );
}

const when = (t?: number | null) => (t ? new Date(t * 1000).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "never");

/** Errors and stalls, with what to do about them. */
function ProblemNotice(props: { p: any }) {
  return (
    <>
      <Show when={props.p.state === "auth_error"}>
        <div role="alert" class="rounded-xl border border-bad/40 bg-bad/10 px-3 py-2 text-sm">
          <b>Foursquare stopped accepting this sign-in.</b> {props.p.message} Use <i>Reconnect Foursquare</i> to continue.</div>
      </Show>
      <Show when={props.p.error}>{(e) => (
        <div role="alert" data-testid="sync-error" class="rounded-xl border border-bad/40 bg-bad/10 px-3 py-2 text-sm">
          <b>{e().where === "start" ? "The sync couldn't start" : "The last sync step failed"}</b> ({when(e().at)}):
          <code class="ml-1 break-all text-xs">{e().message}</code>
          <p class="mt-1 text-xs text-muted-foreground">It retries by itself every couple of minutes while this site is open. Resume sync to try now.</p>
        </div>
      )}</Show>
      <Show when={props.p.stuck}>{(s) => (
        <div role="alert" data-testid="sync-stuck" class="rounded-xl border border-bad/40 bg-bad/10 px-3 py-2 text-sm">
          <b>The sync looks stuck:</b> {n(s().queued)} tasks are queued but nothing has run since {when(s().since)}.
          Resume sync to restart it{props.p.error ? "; the error above is the last thing that went wrong" : ""}.
        </div>
      )}</Show>
      <Show when={props.p.failed?.length}>
        <details class="rounded-xl border border-bad/30 px-3 py-2" data-testid="sync-failed">
          <summary class="cursor-pointer text-xs font-medium text-bad">{props.p.failed.length} task{props.p.failed.length === 1 ? "" : "s"} failed after retries</summary>
          <ul class="mt-2 space-y-1.5 text-xs">
            <For each={props.p.failed}>{(f: any) => (
              <li><b>{f.label}</b> <span class="text-muted-foreground">· {f.attempts} attempts</span><br /><code class="break-all text-muted-foreground">{f.error}</code></li>
            )}</For>
          </ul>
          <p class="mt-2 text-[11px] text-muted-foreground">Resume sync retries them.</p>
        </details>
      </Show>
    </>
  );
}

function RateStats(props: { rate: any[]; calls?: number }) {
  return (
    <details class="rounded-xl border px-3 py-2" data-testid="rate-stats">
      <summary class="cursor-pointer text-xs font-medium">Foursquare rate limits · {n(props.calls ?? 0)} calls in the last hour</summary>
      <div class="mt-2 space-y-2">
        <For each={props.rate}>{(g: any) => (
          <div>
            <div class="flex justify-between gap-2 text-xs">
              <span>{g.label ?? g.group}</span>
              <span class="tabular-nums text-muted-foreground">{n(g.used)} / {n(g.budget)} this hour
                {g.pending ? ` · ${n(g.pending)} queued` : ""}{g.frees_at && g.frees_at * 1000 > Date.now() ? ` · frees ${resumes(g.frees_at)}` : ""}</span>
            </div>
            <Progress value={g.budget ? Math.min(100, (100 * g.used) / g.budget) : 0} />
          </div>
        )}</For>
        <p class="text-[11px] text-muted-foreground">Limits are per member and per hour, as Foursquare reports them; we keep 10% spare.</p>
      </div>
    </details>
  );
}
/** One plain sentence: when the data last updated and whether new checkins are arriving in real time. */
function LiveLine(props: { h: any }) {
  const text = () => {
    const h = props.h;
    const live = h.live?.last_checkin_at ? `your last checkin arrived ${ago(h.live.last_checkin_at)}` : "new checkins appear here moments after you check in";
    if (h.state === "waiting") return `Waiting on Foursquare's hourly limit; carries on ${resumes(h.resumes_at)}. ${cap(live)}.`;
    if (h.state === "syncing") return `Syncing ${n(h.queued)} items. ${cap(live)}.`;
    if (h.state === "up_to_date") return `Up to date (checked ${ago(h.last_update)}); ${live}.`;
    return "";
  };
  return <Show when={text()}><p class="text-xs text-muted-foreground" data-testid="sync-live">{text()}</p></Show>;
}
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

const ago = (t?: number) => {
  if (!t) return "never";
  const s = Date.now() / 1000 - t;
  return s < 90 ? "just now" : s < 5400 ? `${Math.round(s / 60)} min ago` : s < 129600 ? `${Math.round(s / 3600)} h ago` : date(t);
};

export function SyncProgress(props: { target: Target }) {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["progress", props.target.key], queryFn: () => get(props.target.progress),
    refetchInterval: (x: any) => (x.state.data && !x.state.data.complete ? 5_000 : 60_000) }));
  const [confirmFull, setConfirmFull] = createSignal(false);
  const restart = useMutation(() => ({ mutationFn: (full: boolean) => post(props.target.restart, { full }),
    onSuccess: () => { setConfirmFull(false); if (!props.target.admin) kickSync(); },
    onSettled: () => { qc.invalidateQueries({ queryKey: ["progress", props.target.key] }); qc.invalidateQueries({ queryKey: ["admin-users"] }); } }));
  const p = () => q.data;
  const detailed = () => Boolean(props.target.admin);   // members get the plain view; the administrator the details
  const health = useQuery(() => ({ queryKey: ["sync-health"], enabled: !props.target.admin, queryFn: () => get("/api/v1/sync/health"),
    refetchInterval: 60_000 }));
  const stages = createMemo(() => (p()?.sync?.stages ?? []).filter((x: any) => x.total));
  const overall = createMemo(() => {
    const t = stages().reduce((a: any, x: any) => ({ done: a.done + x.done, total: a.total + x.total }), { done: 0, total: 0 });
    return t.total ? Math.round((100 * t.done) / t.total) : p()?.complete ? 100 : 0;
  });
  const state = () => STATE[p()?.error || p()?.state === "auth_error" ? (p()?.state === "auth_error" ? "auth_error" : "error")
    : p()?.stuck ? "stuck" : p()?.complete ? "finished" : activePause(p()?.pause)?.blocked ? "paused"
    : p()?.state === "paused" ? "running" : p()?.state ?? ""] ?? [p()?.state ?? "Not started", "default"];
  return (
    <Show when={p()} fallback={<p class="text-sm text-muted-foreground">Loading progress…</p>}>
      <div class="space-y-4 text-sm" data-testid={`progress-${props.target.key}`}>
        <div class="flex flex-wrap items-center gap-2">
          <Badge variant={state()[1]}>{state()[0]}</Badge>
          <span class="text-muted-foreground">Run {p().run || "—"}{p().full ? " · full re-sync" : ""} · last activity {ago(p().last_tick)}</span>
        </div>
        <ProblemNotice p={p()} />
        <PauseNotice pause={p().pause} />
        <div>
          <div class="mb-1 flex justify-between text-xs text-muted-foreground"><span>{p().message || "—"}</span><span class="tabular-nums">{overall()}%</span></div>
          <Progress value={overall()} aria-label="Overall sync progress" />
        </div>
        <div class="grid grid-cols-3 gap-2 text-center">
          <For each={[["checkins", "Checkins"], ["venues", "Places"], ["saved", "Saved"]] as const}>{([k, label]) => (
            <div class="rounded-xl bg-muted/50 py-2"><div class="font-semibold tabular-nums">{n(p().totals?.[k] ?? 0)}</div><div class="text-xs text-muted-foreground">{label}</div></div>
          )}</For>
        </div>
        <Show when={p().sync?.checkins_stored < p().sync?.profile_checkins}>
          <p class="text-xs text-muted-foreground">History: {n(p().sync.checkins_stored)} of {n(p().sync.profile_checkins)} checkins · about {p().sync.eta_text} left</p>
        </Show>
        <Show when={!detailed() && health.data}><LiveLine h={health.data} /></Show>
        <Show when={detailed() && p().rate?.length}><RateStats rate={p().rate} calls={p().calls_last_hour} /></Show>
        <Show when={detailed()}><details class="rounded-xl border px-3 py-2">
          <summary class="cursor-pointer text-xs font-medium">Stages ({stages().length})</summary>
          <div class="mt-2 space-y-2">
            <For each={stages()} fallback={<p class="text-xs text-muted-foreground">Nothing queued.</p>}>{(x: any) => (
              <div><div class="flex justify-between text-xs"><span>{x.label}</span>
                <span class="tabular-nums text-muted-foreground">{n(x.done)}/{n(x.total)}{x.failed ? ` · ${x.failed} failed` : ""}{x.skipped ? ` · ${n(x.skipped)} skipped` : ""}</span></div>
                <Progress value={x.pct} /></div>
            )}</For>
          </div>
        </details></Show>
        <div class="flex flex-wrap gap-2">
          <Button disabled={restart.isPending} onClick={() => restart.mutate(false)}>
            <RefreshCw class={`h-4 w-4 ${restart.isPending ? "animate-spin" : ""}`} />{p().complete ? "Sync now" : "Resume sync"}</Button>
          <Show when={confirmFull()} fallback={<Button variant="outline" onClick={() => setConfirmFull(true)}><RotateCcw class="h-4 w-4" />Re-sync everything</Button>}>
            <Button variant="outline" class="ring-warn" disabled={restart.isPending} onClick={() => restart.mutate(true)}>Yes, re-fetch all history</Button>
            <Button variant="ghost" onClick={() => setConfirmFull(false)}>Cancel</Button>
          </Show>
        </div>
        <Show when={confirmFull()}><p class="text-xs text-muted-foreground">Re-reads every checkin and list from Foursquare. Your data stays in place and is updated as it arrives; a big history takes a few hours.</p></Show>
        <Show when={restart.isError}><p class="text-xs text-bad">{String(restart.error?.message ?? "").replace(/^\d+ /, "")}</p></Show>
      </div>
    </Show>
  );
}

type Cand = { key: string; title: string; kind: string; cc: string | null; country: string | null; places: number; list_id?: string | null;
  published: number; queued: number; url: string | null; selected: boolean };

export function ListPublisher(props: { target: Target; writes: boolean }) {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["lists-publish", props.target.key], queryFn: () => get(props.target.lists),
    refetchInterval: (x: any) => (x.state.data?.lists?.some((l: Cand) => l.queued) ? 10_000 : false) }));
  const [picked, setPicked] = createSignal<Set<string> | null>(null);
  const initial = createMemo(() => {   // scopes implied by what's already selected
    const s = new Set<string>();
    for (const l of (q.data?.lists ?? []) as Cand[]) if (l.selected) s.add(l.kind === "world" || l.kind === "top" ? l.kind : `country:${l.cc}`);
    return s;
  });
  const sel = () => picked() ?? initial();
  const toggle = (scope: string) => { const s = new Set(sel()); s.has(scope) ? s.delete(scope) : s.add(scope); setPicked(s); };
  const groups = createMemo(() => {
    const out: { scope: string; label: string; lists: Cand[] }[] = [];
    const by = new Map<string, Cand[]>();
    for (const l of (q.data?.lists ?? []) as Cand[]) {
      const scope = l.kind === "world" || l.kind === "top" ? l.kind : `country:${l.cc}`;
      if (!by.has(scope)) by.set(scope, []);
      by.get(scope)!.push(l);
    }
    for (const [scope, lists] of by) out.push({ scope, lists,
      label: scope === "world" ? "Best of the World" : scope === "top" ? "Best of my saved places" : lists[0].country ?? scope });
    return out;
  });
  const [term, setTerm] = createSignal("");
  const shown = () => groups().filter((g) => g.scope === "world" || g.scope === "top" || !term() || g.label.toLowerCase().includes(term().toLowerCase()));
  const dispatch = useMutation(() => ({ mutationFn: () => post(props.target.publish, { scopes: [...sel()] }),
    onSuccess: () => { setPicked(null); if (!props.target.admin) kickSync(); },
    onSettled: () => { qc.invalidateQueries({ queryKey: ["lists-publish", props.target.key] }); qc.invalidateQueries({ queryKey: ["progress", props.target.key] }); } }));
  const changed = () => picked() !== null && [...sel()].sort().join() !== [...initial()].sort().join();
  const [confirmRecreate, setConfirmRecreate] = createSignal(false);
  const recreate = useMutation(() => ({ mutationFn: () => post(props.target.admin ? `${props.target.publish}/recreate` : "/api/v1/lists/recreate"),
    onSuccess: () => { setConfirmRecreate(false); if (!props.target.admin) kickSync(); },
    onSettled: () => { qc.invalidateQueries({ queryKey: ["lists-publish", props.target.key] }); qc.invalidateQueries({ queryKey: ["progress", props.target.key] }); } }));
  const published = () => ((q.data?.lists ?? []) as Cand[]).some((l) => l.list_id);
  return (
    <div class="space-y-3 text-sm" data-testid={`lists-${props.target.key}`}>
      <Show when={props.writes} fallback={<p class="text-muted-foreground">{props.target.admin
        ? "This member hasn't turned on Foursquare writes, so lists can't be published for them."
        : "Turn on “Save & publish on my Foursquare account” above to publish lists."}</p>}>
        <Show when={q.data?.ready} fallback={<p class="text-muted-foreground">{q.isLoading ? "Loading lists…" : "Available once the first sync has read your lists."}</p>}>
          <p class="text-muted-foreground">Pick what to publish as public lists on {props.target.admin ? "their" : "your"} Foursquare account.
            Each holds up to 200 places rated 8.8+; big countries split by region. The sync adds places gradually within Foursquare's rate limits.</p>
          <input type="search" placeholder="Filter countries" value={term()} onInput={(e) => setTerm(e.currentTarget.value)}
            class="w-full rounded-full border bg-background px-3 py-1.5" aria-label="Filter countries" />
          <div class="max-h-80 divide-y overflow-auto rounded-xl border">
            <For each={shown()}>{(g) => {
              const places = () => g.lists.reduce((a, l) => a + l.places, 0);
              const published = () => g.lists.reduce((a, l) => a + Math.min(l.published, l.places), 0);
              const queued = () => g.lists.reduce((a, l) => a + l.queued, 0);
              return (
                <label class="flex cursor-pointer items-start gap-3 px-3 py-2 hover:bg-muted/40">
                  <input type="checkbox" class="mt-1" checked={sel().has(g.scope)} onChange={() => toggle(g.scope)} aria-label={`Publish ${g.label}`} />
                  <div class="min-w-0 flex-1">
                    <div class="font-medium">{g.label} <span class="font-normal text-muted-foreground">· {g.lists.length > 1 ? `${g.lists.length} lists · ` : ""}{n(places())} places</span></div>
                    <Show when={published() || queued()}>
                      <div class="text-xs text-muted-foreground">{n(published())} published{queued() ? ` · ${n(queued())} updates queued` : ""}</div></Show>
                  </div>
                  <For each={g.lists.filter((l) => l.url).slice(0, 1)}>{(l) => (
                    <a href={l.url!} target="_blank" rel="noopener" class="text-primary" onClick={(e) => e.stopPropagation()} title="Open on Foursquare"><ExternalLink class="h-4 w-4" /></a>)}</For>
                </label>
              );
            }}</For>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <Button disabled={dispatch.isPending || !changed()} onClick={() => dispatch.mutate()}><ListPlus class="h-4 w-4" />
              {dispatch.isPending ? "Queuing…" : `Publish ${sel().size} selection${sel().size === 1 ? "" : "s"}`}</Button>
            <Show when={dispatch.data}><span role="status" class="text-muted-foreground">{n(dispatch.data.queued)} list updates queued</span></Show>
            <Show when={dispatch.isError}><span class="text-bad">{String(dispatch.error?.message ?? "").replace(/^\d+ /, "").replace(/^\{"detail":"|"\}$/g, "")}</span></Show>
          </div>
          <p class="text-xs text-muted-foreground">Unticking a list stops updating it; it stays on Foursquare until you delete it there.</p>
          <Show when={published() || recreate.data}>
            <div class="rounded-xl border border-bad/30 p-3">
              <Show when={confirmRecreate()} fallback={
                <Button size="sm" variant="outline" onClick={() => setConfirmRecreate(true)}>Delete all best-of lists & recreate</Button>}>
                <p class="text-xs">This deletes every best-of list the app made on {props.target.admin ? "their" : "your"} Foursquare account
                  (their URLs and followers are lost), then publishes fresh lists for the current selection.</p>
                <div class="mt-2 flex gap-2">
                  <Button size="sm" class="bg-bad text-white" disabled={recreate.isPending} onClick={() => recreate.mutate()}>Yes, delete and recreate</Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmRecreate(false)}>Cancel</Button>
                </div>
              </Show>
              <Show when={recreate.data}><p role="status" class="mt-2 text-xs text-muted-foreground">Deleting {recreate.data.deleting} lists; fresh ones are queued after.</p></Show>
              <Show when={recreate.isError}><p class="mt-2 text-xs text-bad">{String(recreate.error?.message ?? "").replace(/^\d+ /, "")}</p></Show>
            </div>
          </Show>
        </Show>
      </Show>
    </div>
  );
}
