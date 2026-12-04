/**
 * @purpose Account › Live updates to your site: the member's own webhook endpoints (up to three).
 * @why "Bring every source" on the atlas promises a callback. Each delivery is signed the Standard Webhooks way, so the
 *   member's site can prove it came from here; the events are thin (what changed, and when), and the site reads details
 *   through the API with a key the member makes. Server: features/webhooks.ts (MEMBER_EVENTS), routes/account.ts.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/solid-query";
import { createSignal, For, Show } from "solid-js";
import { Radio } from "@lucide/solid";
import { del, errText, get, post } from "~/lib/api";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";

const KEY = ["account-callbacks"];
const when = (s?: number | null) => (s ? new Date(s * 1000).toLocaleString() : "never");

export function LiveUpdatesCard() {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: KEY, queryFn: () => get("/api/v1/account/callbacks") }));
  const [url, setUrl] = createSignal("");
  const [secret, setSecret] = createSignal<string | null>(null);
  const [tested, setTested] = createSignal<Record<string, string>>({});
  const add = useMutation(() => ({ mutationFn: () => post("/api/v1/account/callbacks", { url: url() }),
    onSuccess: (v: any) => { qc.setQueryData(KEY, v); setSecret(v.secret); setUrl(""); } }));
  const remove = useMutation(() => ({ mutationFn: (id: string) => del(`/api/v1/account/callbacks/${id}`), onSuccess: (v) => qc.setQueryData(KEY, v) }));
  const test = useMutation(() => ({ mutationFn: (id: string) => post(`/api/v1/account/callbacks/${id}/test`),
    onSuccess: (v: any, id) => setTested({ ...tested(), [id]: v.delivery?.state === "delivered" ? `Delivered (${v.delivery.response_code})` : `Not delivered: ${v.delivery?.response_code ?? v.delivery?.response_body ?? "no answer"}. We'll retry.` }) }));

  return (
    <Card id="live-updates" data-testid="live-updates">
      <CardHeader title={<><Radio class="mr-1.5 inline h-4 w-4" />Live updates to your site</>}
        subtitle="Your site hears about new check-ins and trail points as they arrive, signed so it knows they're from here" />
      <CardContent class="space-y-3 text-sm">
        <For each={q.data?.webhooks ?? []}>{(w: any) => (
          <div class="rounded-xl border p-3" data-testid="callback">
            <div class="flex flex-wrap items-center gap-2">
              <code class="min-w-0 flex-1 break-all">{w.url}</code>
              <Button size="sm" variant="outline" onClick={() => test.mutate(w.id)}>Send a test</Button>
              <Button size="sm" variant="ghost" onClick={() => remove.mutate(w.id)}>Remove</Button>
            </div>
            <p class="mt-1 text-xs text-muted">{w.active ? "On" : "Off after repeated failures: send a test to turn it back on"} · last answer {w.last_status || "none"}, {when(w.last_at)}</p>
            <Show when={tested()[w.id]}><p class="mt-1 text-xs" role="status">{tested()[w.id]}</p></Show>
          </div>)}</For>
        <Show when={secret()}>
          <div class="rounded-xl bg-sea-soft p-3" role="status" data-testid="callback-secret">
            <p class="font-bold">Copy your signing secret now</p>
            <p class="text-xs text-muted">Your site checks each delivery's <code>webhook-signature</code> with it. It's shown once; you can make a new one later.</p>
            <code class="mt-1 block break-all">{secret()}</code>
          </div>
        </Show>
        <Show when={(q.data?.webhooks?.length ?? 0) < 3}>
          <form class="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
            <label class="min-w-64 flex-1 text-xs font-medium">Your endpoint (https)
              <Input class="mt-1" type="url" required placeholder="https://example.com/ia-updates" value={url()} onInput={(e) => setUrl(e.currentTarget.value)} /></label>
            <Button type="submit" variant="outline" disabled={add.isPending}>Add a callback</Button>
          </form>
        </Show>
        <Show when={add.error}><p class="text-danger" role="alert">{errText(add.error)}</p></Show>
        <p class="text-xs text-muted">Events: a check-in made here or removed, a sync that brought in check-ins, and points added to your trail.
          Each says what changed and when; read the details with an API key from <a href="/platform" class="text-sky-ink underline">Developers</a>.</p>
      </CardContent>
    </Card>
  );
}
