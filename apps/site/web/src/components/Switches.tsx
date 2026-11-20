/**
 * Admin › Sources › Use cases: every data use that isn't plainly defensible, each with its own off switch and,
 * once off, a purge of what it stored (typed confirmation). Links out, open data and members' own data have no switch:
 * they are always on.
 */
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { createSignal, For, Show } from "solid-js";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { errText, get, post } from "~/lib/api";

export function SwitchesPanel() {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["admin-switches"], queryFn: () => get("/api/v1/admin/switches") }));
  const [busy, setBusy] = createSignal("");
  const [note, setNote] = createSignal("");
  const [confirm, setConfirm] = createSignal<Record<string, string>>({});
  const [reason, setReason] = createSignal<Record<string, string>>({});
  const flip = async (key: string, on: boolean) => {
    setBusy(key); setNote("");
    try { qc.setQueryData(["admin-switches"], await post(`/api/v1/admin/switches/${key}`, { on, reason: reason()[key] ?? "" })); qc.invalidateQueries({ queryKey: ["admin-settings"] }); qc.invalidateQueries({ queryKey: ["admin-sources"] }); }
    catch (e: any) { setNote(errText(e)); } finally { setBusy(""); }
  };
  const purge = async (key: string) => {
    setBusy(`purge:${key}`); setNote("");
    try {
      const r = await post(`/api/v1/admin/switches/${key}/purge`, { confirm: confirm()[key] ?? "", reason: reason()[key] ?? "" });
      qc.setQueryData(["admin-switches"], { switches: r.switches });
      setConfirm({ ...confirm(), [key]: "" });
      setNote(`Purged ${r.removed.toLocaleString()} stored rows.`);
    } catch (e: any) { setNote(errText(e)); } finally { setBusy(""); }
  };
  return (
    <Card class="mb-6" data-testid="admin-switches">
      <CardHeader title="Use cases" subtitle="Each restricted way we use a source has its own entry, off by default. On takes effect within about 30 seconds; off hides it everywhere and stops fetching; purge deletes what it stored. Every change is logged with its reason, alongside the sources below." />
      <CardContent><Show when={q.data}>{(d) => (
        <div class="space-y-3 text-sm">
          <For each={d().switches}>{(s: any) => (
            <div class={`rounded-2xl border p-4 ${s.on ? "border-warn/50 bg-warn/5" : ""}`} data-testid={`switch-${s.key}`}>
              <div class="flex flex-wrap items-center justify-between gap-3">
                <div><div class="font-medium">{s.label}</div><p class="mt-0.5 text-xs text-muted-foreground">{s.what}</p></div>
                <Show when={s.ready} fallback={<span class="rounded-full bg-muted px-3 py-1.5 text-xs font-semibold text-muted-foreground">Defined for later</span>}>
                <button type="button" role="switch" aria-checked={s.on} aria-label={`${s.label}: ${s.on ? "on" : "off"}`} disabled={!!busy()}
                  onClick={() => flip(s.key, !s.on)}
                  class={`rounded-full px-3 py-1.5 text-xs font-semibold ring-1 disabled:opacity-50 ${s.on ? "bg-good/15 text-good ring-good/40" : "bg-warn/15 text-warn ring-warn/40"}`}>
                  {busy() === s.key ? "Saving…" : s.on ? "On — switch off" : "Off — switch on"}</button>
                </Show>
              </div>
              <p class="mt-2 text-xs"><span class="font-medium">When off: </span>{s.off}</p>
              <Show when={s.ready}><input aria-label={`Reason for ${s.label}`} class="mt-2 w-full max-w-md rounded-lg border bg-background px-2 py-1 text-xs" placeholder="Reason (e.g. written exemption, 2026-11-20)"
                value={reason()[s.key] ?? ""} onInput={(e) => setReason({ ...reason(), [s.key]: e.currentTarget.value })} /></Show>
              <p class="mt-1 text-xs text-muted-foreground">Stored now: {s.stored == null ? "unknown" : s.stored.toLocaleString()}</p>
              <Show when={!s.on && s.purgeable && s.stored}>
                <div class="mt-2 flex flex-wrap items-center gap-2">
                  <label class="flex items-center gap-2 text-xs">Type PURGE to delete it for every member
                    <input class="w-24 rounded-lg border bg-background px-2 py-1" value={confirm()[s.key] ?? ""}
                      onInput={(e) => setConfirm({ ...confirm(), [s.key]: e.currentTarget.value })} /></label>
                  <button type="button" disabled={!!busy() || confirm()[s.key] !== "PURGE"} onClick={() => purge(s.key)}
                    class="rounded-full bg-bad/90 px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-40">
                    {busy() === `purge:${s.key}` ? "Purging…" : "Purge"}</button>
                </div>
              </Show>
            </div>)}</For>
          <Show when={note()}><p role="status" class="text-xs">{note()}</p></Show>
        </div>)}</Show></CardContent>
    </Card>
  );
}
