/** Check-ins shared with you: from your connections' circles, and (with federation on) people you follow elsewhere. */
import { useQuery } from "@tanstack/solid-query";
import { For, Show } from "solid-js";
import { get } from "~/lib/api";
import { date } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { qk } from "~/features/social/api";

/** Check-ins your connections shared with a circle you're in. */
export function CircleFeed() {
  const q = useQuery(() => ({ queryKey: qk.feed, queryFn: () => get("/api/v1/circles/feed") }));
  return (
    <Card data-testid="circle-feed"><CardHeader title="From your circles" subtitle="Check-ins your people shared with you, the last two months." />
      <CardContent class="text-sm">
        <Show when={q.data?.checkins?.length} fallback={<p class="text-muted-foreground">Nothing shared with you yet.</p>}>
          <ul class="space-y-2"><For each={q.data.checkins}>{(c: any) => <li><b>{c.by.name}</b>{c.remote ? <span class="text-xs text-muted-foreground"> {c.by.handle}</span> : null}{c.with?.length ? <> with {c.with.join(", ")}</> : null}{c.name ? <> at <b>{c.name}</b>{c.city ? `, ${c.city}` : ""}</> : null}
            <span class="text-xs text-muted-foreground"> · {date(c.at, 16).replace("T", " ")}</span>{c.note ? <p class="text-muted-foreground">{c.remote ? c.note : `“${c.note}”`}</p> : null}
            {c.remote && c.url ? <a href={c.url} target="_blank" rel="noopener" class="text-xs text-primary hover:underline">open on their server</a> : null}</li>}</For></ul>
        </Show>
      </CardContent></Card>
  );
}
