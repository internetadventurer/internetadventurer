/**
 * Apps the member connected over OAuth: each one's logo, what it may do and at what precision, links to its privacy
 * policy and terms, and Disconnect. Disconnecting ends its tokens at once and tells the app (the app.disconnected webhook).
 * Shown on Account and in the privacy center. Server: features/oauth.ts connected() and disconnect().
 */
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { createSignal, For, Show } from "solid-js";
import { Link } from "@tanstack/solid-router";
import { BadgeCheck } from "@lucide/solid";
import { del, errText, get } from "~/lib/api";
import { date } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Sure } from "~/features/social/people";

export function ConnectedApps(props: { testid?: string }) {
  const qc = useQueryClient();
  const q = useQuery(() => ({ queryKey: ["oauth-connected"], queryFn: () => get<{ apps: any[] }>("/api/v1/oauth/connected") }));
  const [note, setNote] = createSignal("");
  return (
    <Card data-testid={props.testid ?? "privacy-apps"}><CardHeader title="Connected apps" subtitle="Apps you allowed on the consent screen. Each sees only what you ticked; disconnect one and its access ends at once." />
      <CardContent class="space-y-3 text-sm">
        <Show when={(q.data?.apps ?? []).length} fallback={<p class="text-muted-foreground">{q.isLoading ? "Loading…" : <>None yet. <Link to="/platform/gallery" class="text-primary hover:underline">Apps you could connect</Link></>}</p>}>
          <ul class="divide-y rounded-2xl border">
            <For each={q.data!.apps}>{(c: any) => (
              <li class="flex flex-wrap items-center gap-3 px-4 py-3" data-testid="connected-app">
                <Show when={c.logo_url} fallback={<span class="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-ice font-display text-lg font-semibold text-primary" aria-hidden="true">{c.name.slice(0, 1)}</span>}>
                  <img src={c.logo_url} alt="" class="h-10 w-10 shrink-0 rounded-xl border object-cover" loading="lazy" referrerpolicy="no-referrer" /></Show>
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-1 font-semibold">{c.name}<Show when={c.verified}><BadgeCheck class="h-4 w-4 text-primary" aria-label="Verified" /></Show></div>
                  <div class="text-xs text-muted-foreground">{c.scopes.join(", ")} · {c.precision === "city" ? "cities only" : "exact places"} · since {date(c.created_at)}{c.last_used_at ? ` · last used ${date(c.last_used_at)}` : ""}</div>
                  <div class="mt-0.5 flex gap-3 text-xs">
                    <Show when={c.website}><a href={c.website} target="_blank" rel="noopener" class="text-primary hover:underline">Website</a></Show>
                    <Show when={c.privacy_url}><a href={c.privacy_url} target="_blank" rel="noopener" class="text-primary hover:underline">Privacy policy</a></Show>
                    <Show when={c.terms_url}><a href={c.terms_url} target="_blank" rel="noopener" class="text-primary hover:underline">Terms</a></Show>
                  </div>
                </div>
                <Sure label="Disconnect" sure={`Disconnect ${c.name}?`} onDo={async () => {
                  try { await del(`/api/v1/oauth/connected/${c.id}`); setNote(`${c.name} is disconnected; its tokens no longer work.`); qc.invalidateQueries({ queryKey: ["oauth-connected"] }); }
                  catch (e) { setNote(errText(e)); } }} />
              </li>)}</For>
          </ul>
        </Show>
        <Show when={note()}><p role="status" class="text-xs text-muted-foreground">{note()}</p></Show>
      </CardContent></Card>
  );
}
