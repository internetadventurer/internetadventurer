/**
 * Changes apps proposed to the member's places and check-ins: who asked, what would change and why, with Accept and
 * Decline. Nothing changes until the member accepts; the app hears the answer (the proposal.decided webhook).
 * Shown on Account. Server: features/extapi2.ts inbox() and decide().
 */
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { createSignal, For, Show } from "solid-js";
import { errText, get, post } from "~/lib/api";
import { date } from "~/lib/utils";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader } from "~/components/ui/card";

const show = (v: unknown) => (v == null || v === "" ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v));

export function Suggestions() {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["proposals"], queryFn: () => get<{ proposals: any[] }>("/api/v1/proposals") }));
  const [note, setNote] = createSignal("");
  const answer = async (p: any, accept: boolean) => {
    try { qc.setQueryData(["proposals"], await post(`/api/v1/proposals/${p.id}`, { accept })); setNote(accept ? "Applied." : "Declined; nothing changed."); qc.invalidateQueries({ queryKey: ["my-places"] }); }
    catch (e) { setNote(errText(e)); }
  };
  const waiting = () => (q.data?.proposals ?? []).filter((p) => p.state === "pending");
  const answered = () => (q.data?.proposals ?? []).filter((p) => p.state !== "pending").slice(0, 10);
  return (
    <Show when={(q.data?.proposals ?? []).length}>
      <Card data-testid="account-suggestions"><CardHeader title="Suggestions" subtitle="Changes your connected apps proposed to your places and check-ins. Nothing changes until you accept." />
        <CardContent class="space-y-3 text-sm">
          <Show when={waiting().length} fallback={<p class="text-muted-foreground">Nothing waiting.</p>}>
            <ul class="divide-y rounded-2xl border">
              <For each={waiting()}>{(p) => (
                <li class="space-y-2 px-4 py-3" data-testid="suggestion">
                  <div class="font-semibold">{p.app ?? "Your own key"} suggests a change to {p.kind === "place" ? "the place" : "your check-in at"} {p.target_name ?? p.target_id}</div>
                  <Show when={p.note}><p class="text-muted-foreground">“{p.note}”</p></Show>
                  <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
                    <For each={Object.entries(p.changes ?? {})}>{([k, v]) => <><dt class="text-muted-foreground">{k.replace(/_/g, " ")}</dt><dd class="font-mono">{show(v)}</dd></>}</For>
                  </dl>
                  <div class="flex gap-2"><Button size="sm" onClick={() => answer(p, true)}>Accept</Button><Button size="sm" variant="outline" onClick={() => answer(p, false)}>Decline</Button></div>
                </li>)}</For>
            </ul>
          </Show>
          <Show when={answered().length}>
            <details><summary class="cursor-pointer text-xs text-muted-foreground">Answered ({answered().length})</summary>
              <ul class="mt-2 space-y-1 text-xs text-muted-foreground"><For each={answered()}>{(p) => <li>{p.app ?? "Your key"} · {p.target_name ?? p.target_id} · {p.state} {date(p.decided_at)}</li>}</For></ul></details>
          </Show>
          <Show when={note()}><p role="status" class="text-xs text-muted-foreground">{note()}</p></Show>
        </CardContent></Card>
    </Show>
  );
}
