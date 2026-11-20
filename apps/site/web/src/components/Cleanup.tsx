/**
 * Admin › Operations › Clean-up: which places it can clean here (app data and storage everywhere; Vercel or
 * Kubernetes, Neon and GitHub when they're in use), a dry run listing everything it would remove, Run with a typed
 * confirmation, and the log of past runs. The same thing runs monthly on the scheduler and from `ia cleanup`.
 */
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { createSignal, For, Show } from "solid-js";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { errText, get, post } from "~/lib/api";

const size = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : b >= 1e3 ? `${Math.round(b / 1e3)} kB` : b ? `${b} B` : "");
const when = (t: number | null | undefined) => (t ? new Date(t * 1000).toLocaleString() : "never");

export function CleanupPanel() {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["admin-cleanup"], queryFn: () => get("/api/v1/admin/cleanup") }));
  const [plan, setPlan] = createSignal<any>(null);
  const [busy, setBusy] = createSignal("");
  const [note, setNote] = createSignal("");
  const [confirm, setConfirm] = createSignal("");
  const dry = async () => {
    setBusy("plan"); setNote("");
    try { setPlan(await post("/api/v1/admin/cleanup/plan", {})); } catch (e: any) { setNote(errText(e)); } finally { setBusy(""); }
  };
  const run = async () => {
    setBusy("run"); setNote("");
    try {
      const r = await post("/api/v1/admin/cleanup/run", { confirm: confirm() });
      qc.setQueryData(["admin-cleanup"], r); setConfirm(""); setPlan(null);
      const removed = r.run.results.reduce((a: number, x: any) => a + x.done, 0);
      setNote(r.run.finished ? `Done: removed ${removed}.` : `Removed ${removed} so far; the scheduler carries on with the rest.`);
    } catch (e: any) { setNote(errText(e)); } finally { setBusy(""); }
  };
  return (
    <Card class="mb-6" data-testid="admin-cleanup">
      <CardHeader title="Clean-up" subtitle="Stale resources wherever the app runs: app data and storage on any cloud, plus deployments, database branches and CI runs where those platforms are in use. Runs on the 1st of each month and emails a report." />
      <CardContent><Show when={q.data}>{(d) => (
        <div class="space-y-4 text-sm">
          <p class={`rounded-xl px-3 py-2 text-xs ${d().policy.aggressive ? "bg-warn/10 text-warn" : "bg-muted"}`}>
            {d().policy.aggressive
              ? `Aggressive (${d().policy.mode} mode): keeps only the live deployment and one to roll back to, one daily, one weekly, one monthly and the newest yearly backup, no previews.`
              : `Normal: keeps ${d().policy.deployments.keep} deployments, previews for ${d().policy.deployments.previewDays} days, backups by the Backups keep counts. Change these in Settings › Clean-up.`}
            {" "}Monthly run: {d().monthly ? `on (last ${when(d().monthly_at)})` : "off"}.
          </p>
          <div class="grid gap-2 sm:grid-cols-3">
            <For each={d().providers}>{(p: any) => (
              <div class={`rounded-2xl border p-3 ${p.ready ? "" : "opacity-70"}`}>
                <div class="flex items-center justify-between gap-2"><span class="font-medium">{p.label}</span>
                  <span class={`text-xs ${p.ready ? "text-good" : "text-muted-foreground"}`}>{p.ready ? "ready" : "off"}</span></div>
                <p class="mt-1 text-xs text-muted-foreground">{p.why}</p>
              </div>)}</For>
          </div>
          <Show when={d().current}>{(c) => (
            <p role="status" class="text-xs">A run started {when(c().started)} is still going (the scheduler carries it on).{" "}
              <button type="button" class="underline" onClick={async () => qc.setQueryData(["admin-cleanup"], await post("/api/v1/admin/cleanup/cancel", {}))}>Forget it</button></p>)}</Show>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" disabled={!!busy()} onClick={dry} class="rounded-full px-3 py-1.5 text-xs ring-1 ring-border hover:bg-muted disabled:opacity-50">
              {busy() === "plan" ? "Looking…" : "Dry run"}</button>
            <Show when={plan()}>
              <label class="flex items-center gap-2 text-xs">Type CLEAN UP to delete everything listed
                <input value={confirm()} onInput={(e) => setConfirm(e.currentTarget.value)} class="w-28 rounded-lg border bg-background px-2 py-1" aria-label="Confirmation" /></label>
              <button type="button" disabled={confirm() !== "CLEAN UP" || !!busy()} onClick={run}
                class="rounded-full bg-bad px-3 py-1.5 text-xs text-primary-foreground disabled:opacity-40">{busy() === "run" ? "Cleaning…" : "Run clean-up"}</button>
            </Show>
          </div>
          <Show when={plan()}>{(p) => (
            <div class="space-y-2" data-testid="cleanup-plan">
              <p class="text-xs text-muted-foreground">{p().total.count.toLocaleString()} item(s){p().total.bytes ? `, ${size(p().total.bytes)}` : ""} would go.</p>
              <For each={p().errors}>{(e: any) => <p class="text-xs text-bad">{e.provider}: {e.error}</p>}</For>
              <For each={p().findings} fallback={<p class="text-xs">Nothing is stale.</p>}>{(f: any) => (
                <details class="rounded-2xl border px-3 py-2">
                  <summary class="cursor-pointer text-xs"><span class="font-medium">{f.label}</span> · {f.count.toLocaleString()}{f.bytes ? ` · ${size(f.bytes)}` : ""}</summary>
                  <p class="mt-1 text-xs text-muted-foreground">{f.why}</p>
                  <ul class="mt-1 max-h-48 overflow-auto text-xs tabular-nums">
                    <For each={f.targets}>{(t: any) => <li class="truncate">{t.label}{t.at ? ` · ${new Date(t.at * 1000).toLocaleDateString()}` : ""}</li>}</For>
                  </ul>
                </details>)}</For>
            </div>)}</Show>
          <Show when={d().runs.length}>
            <div><div class="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Past runs</div>
              <div class="divide-y rounded-2xl border text-xs">
                <For each={d().runs}>{(r: any) => (
                  <div class="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5">
                    <span>{when(r.started)} · {r.by === "schedule" ? "monthly" : r.by.startsWith("admin") ? "Admin" : r.by} · {r.mode}{r.aggressive ? " (aggressive)" : ""}</span>
                    <span class="tabular-nums">{r.results.reduce((a: number, x: any) => a + x.done, 0)} removed{r.results.some((x: any) => x.failed) ? ` · ${r.results.reduce((a: number, x: any) => a + x.failed, 0)} failed` : ""}</span>
                  </div>)}</For>
              </div></div></Show>
          <Show when={note()}><p role="status" class="text-xs">{note()}</p></Show>
        </div>)}</Show></CardContent>
    </Card>
  );
}
