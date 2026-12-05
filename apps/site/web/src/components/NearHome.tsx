/**
 * @purpose Privacy Center: what apps see near your home (leave out your privacy zones, a wider area around them, or
 *   nothing; and whether an app may ask for everything), and whether your check-ins count in community activity.
 * @why Both decide how much of your daily pattern leaves your account; they belong beside the privacy zones they build on.
 */
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { createSignal, For, Show } from "solid-js";
import { errText, get, put } from "~/lib/api";
import { Card, CardContent, CardHeader } from "~/components/ui/card";

const FILTERS: [string, string, string][] = [
  ["zones", "Leave out my privacy zones", "The default: places inside your zones never reach an app."],
  ["area", "Leave out the area around them", "Also leaves out everything within a few kilometres, so patterns near home (your usual park) stay private."],
  ["none", "Leave nothing out", "Apps see your places near home too (homes themselves are never shown)."],
];

export function NearHomeCard() {
  const qc = useQueryClient();
  const s = useQuery(() => ({ queryKey: ["api-privacy"], queryFn: () => get("/api/v1/account/api-privacy") }));
  const c = useQuery(() => ({ queryKey: ["community-activity"], queryFn: () => get("/api/v1/account/community-activity") }));
  const [msg, setMsg] = createSignal("");
  const save = async (b: object) => {
    try { await put("/api/v1/account/api-privacy", b); setMsg("Saved."); qc.invalidateQueries({ queryKey: ["api-privacy"] }); qc.invalidateQueries({ queryKey: ["haunts"] }); }
    catch (e) { setMsg(errText(e)); }
  };
  const count = async (on: boolean) => {
    try { await put("/api/v1/account/community-activity", { counted: on }); setMsg(on ? "Your check-ins now count in community activity." : "Your check-ins no longer count, and were removed from it."); qc.invalidateQueries({ queryKey: ["community-activity"] }); }
    catch (e) { setMsg(errText(e)); }
  };
  return (
    <Card data-testid="near-home"><CardHeader title="Near home" subtitle="What apps see of your places, check-ins and stats near your privacy zones, and what the community map counts." />
      <CardContent class="space-y-4 text-sm">
        <Show when={s.data}>{(d) => (
          <fieldset class="space-y-2"><legend class="font-medium">What apps see</legend>
            <For each={FILTERS}>{([k, label, hint]) => (
              <label class="flex cursor-pointer items-start gap-2"><input type="radio" name="near-home" class="mt-1" checked={d().filter === k} onChange={() => save({ filter: k })} />
                <span>{label}<span class="block text-xs text-muted">{hint}</span></span></label>)}</For>
            <Show when={d().filter === "area"}>
              <label class="ml-6 flex items-center gap-2">Within <input type="number" min="1" max="50" value={d().area_km} class="w-16 rounded-lg border border-field-border px-2 py-1"
                onChange={(e) => save({ area_km: Number(e.currentTarget.value) })} /> km of each zone</label>
            </Show>
            <label class="flex cursor-pointer items-start gap-2 pt-1"><input type="checkbox" class="mt-1" checked={d().allow_raw} onChange={(e) => save({ allow_raw: e.currentTarget.checked })} />
              <span>Let apps ask for everything<span class="block text-xs text-muted">An app you've connected may then request the unfiltered view (privacy=raw). Off by default.</span></span></label>
          </fieldset>)}
        </Show>
        <Show when={c.data}>{(d) => (
          <label class="flex cursor-pointer items-start gap-2 border-t pt-3"><input type="checkbox" class="mt-1" checked={d().counted} onChange={(e) => count(e.currentTarget.checked)} />
            <span>Count my check-ins in community activity<span class="block text-xs text-muted">The map's busy areas, live layer and what's popular. Only ever as counts where at least 3 different people were; never your home or private check-ins. Turning it off removes yours at once.</span></span></label>)}
        </Show>
        <Show when={msg()}><p role="status" class="rounded-xl bg-surface px-3 py-2">{msg()}</p></Show>
      </CardContent></Card>
  );
}
