/**
 * Account › Held out of community counts: the records that stay in your own history but out of leaderboards, place
 * counts and published stats, each with the reason (a trip faster than any flight, or many check-ins at one moment).
 */
import { useQuery } from "@tanstack/solid-query";
import { For, Show } from "solid-js";
import { ShieldCheck } from "@lucide/solid";
import { get } from "~/lib/api";
import { date, n } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";

const WHY: Record<string, string> = { impossible_travel: "Faster than any flight", mass_checkins: "Many check-ins at one moment" };

export function HeldOutCard() {
  const q = useQuery(() => ({ queryKey: ["held"], queryFn: () => get("/api/v1/account/held") }));
  const any = () => Boolean(q.data && (q.data.checkins.length || q.data.points.length));
  return (
    <Card data-testid="held-out"><CardHeader title={<><ShieldCheck class="mr-1.5 inline h-4 w-4" />Held out of community counts</>}
      subtitle="Kept in your own history, never deleted, but left out of leaderboards, place counts and your public stats." />
      <CardContent class="space-y-3 text-sm">
        <Show when={any()} fallback={<p class="text-muted-foreground">Nothing. Everything you've recorded counts.</p>}>
          <Show when={q.data.checkins.length}>
            <div><div class="mb-1 font-semibold">Check-ins · {n(q.data.checkins.length)}</div>
              <ul class="divide-y text-xs"><For each={q.data.checkins.slice(0, 50)}>{(c: any) => (
                <li class="flex flex-wrap gap-2 py-1" data-testid="held-checkin"><span class="tabular-nums text-muted-foreground">{date(c.t, 16).replace("T", " ")}</span>
                  <span class="font-medium">{c.venue ?? "A place"}</span><span class="text-muted-foreground">{WHY[c.reason] ?? c.reason}: {c.detail}</span></li>)}</For></ul></div>
          </Show>
          <Show when={q.data.points.length}>
            <div><div class="mb-1 font-semibold">Points</div>
              <ul class="divide-y text-xs"><For each={q.data.points.slice(0, 50)}>{(p: any) => (
                <li class="flex flex-wrap gap-2 py-1" data-testid="held-points"><span class="tabular-nums text-muted-foreground">{p.day}</span>
                  <span class="font-medium">{n(p.n)} {p.n === 1 ? "point" : "points"} from {p.src.startsWith("import:") ? "an import" : p.src}</span>
                  <span class="text-muted-foreground">{WHY[p.reason] ?? p.reason}: {p.detail}</span></li>)}</For></ul></div>
          </Show>
          <p class="text-xs text-muted-foreground">Late offline batches keep their own times and count whenever the travel between them is possible.</p>
        </Show>
      </CardContent></Card>
  );
}
