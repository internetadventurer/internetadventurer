/** Privacy center › Apps that can read: a summary of your developer apps and live credentials; they are managed in the
 * developer dashboard (/platform/developers/dashboard). */
import { useQuery } from "@tanstack/solid-query";
import { For, Show } from "solid-js";
import { get } from "~/lib/api";
import { Card, CardContent, CardHeader } from "~/components/ui/card";

export function ApiKeys() {
  const q = useQuery(() => ({ queryKey: ["developer-apps"], queryFn: () => get<{ apps: any[] }>("/api/v1/developer/apps") }));
  const live = () => (q.data?.apps ?? []).filter((a) => a.keys.length);
  return (
    <Card data-testid="privacy-api-keys"><CardHeader title="Your own keys" action={<a href="/platform/developers/dashboard" class="text-sm text-primary hover:underline">Manage in the dashboard</a>} />
      <CardContent class="text-sm">
        <Show when={live().length} fallback={<p class="text-muted-foreground">None. Nothing outside this site can read your places or check in for you.</p>}>
          <ul class="space-y-1"><For each={live()}>{(a) => <li><b>{a.name}</b>: {a.keys.map((k: any) => `${k.name} (${k.scopes.join(", ")}; ${k.precision === "city" ? "cities only" : "exact"})`).join("; ")}</li>}</For></ul>
        </Show>
      </CardContent></Card>
  );
}
