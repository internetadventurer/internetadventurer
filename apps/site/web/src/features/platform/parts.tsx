/**
 * Pieces the developer dashboard and Admin › Developers share: an app's logo, and an app's (or the platform's) usage.
 */
import { createSignal, For, Show } from "solid-js";
import { cn } from "~/lib/utils";
import { Badge } from "~/components/ui/badge";
import { Stat } from "~/components/Stat";

/** The app's logo, or its initial on a tint when there's none (or it fails to load). */
export function AppLogo(props: { app: { name: string; logo_url?: string | null }; size?: "sm" | "lg" }) {
  const [broken, setBroken] = createSignal(false);
  const box = () => (props.size === "lg" ? "h-14 w-14 rounded-2xl text-2xl" : "h-10 w-10 rounded-xl text-lg");
  return (
    <Show when={props.app.logo_url && !broken()} fallback={<span class={cn("grid shrink-0 place-items-center bg-ice font-display font-semibold text-primary", box())} aria-hidden="true">{props.app.name.slice(0, 1).toUpperCase()}</span>}>
      <img src={props.app.logo_url!} alt="" class={cn("shrink-0 border object-cover", box())} loading="lazy" referrerpolicy="no-referrer" onError={() => setBroken(true)} />
    </Show>
  );
}

/** Requests a day as one bar series, with the numbers in a table beside it for anyone who can't read the bars. */
export function UsageView(props: { u: any; log?: boolean }) {
  const max = () => Math.max(1, ...props.u.by_day.map((d: any) => d.requests));
  const opMax = () => Math.max(1, ...props.u.by_op.map((o: any) => o.requests));
  return (
    <div class="space-y-4 text-sm">
      <div class="grid gap-3 sm:grid-cols-4">
        <Stat label="Requests" value={props.u.total.toLocaleString()} hint={`last ${props.u.days} days`} />
        <Stat label="Errors" value={props.u.errors.toLocaleString()} hint={`${props.u.error_rate}% of requests`} />
        <Stat label="Endpoints used" value={props.u.by_op.length} />
        <Stat label="Rate limited" value={props.u.by_day.reduce((n: number, d: any) => n + (d.limited ?? 0), 0)} hint="429 answers" />
      </div>
      <Show when={props.u.by_day.length} fallback={<p class="text-muted-foreground">No requests yet.</p>}>
        <figure>
          <figcaption class="mb-2 text-xs font-medium text-muted-foreground">Requests a day</figcaption>
          <div class="flex h-32 items-end gap-0.5 border-b" role="img" aria-label="Requests a day; the table below has the numbers">
            <For each={props.u.by_day}>{(d: any) => (
              <div class="group relative flex h-full flex-1 items-end" title={`${d.day}: ${d.requests} requests, ${d.errors ?? 0} errors, ${d.avg_ms ?? 0} ms average`}>
                <div class="w-full rounded-t-[4px] bg-primary" style={{ height: `${Math.max(2, (100 * d.requests) / max())}%` }} />
              </div>)}</For>
          </div>
        </figure>
        <table class="w-full text-left text-xs"><caption class="sr-only">Requests by endpoint</caption>
          <thead><tr class="text-muted-foreground"><th scope="col" class="py-1">Endpoint</th><th scope="col" class="w-1/3"><span class="sr-only">Share</span></th>
            <th scope="col" class="text-right">Requests</th><th scope="col" class="text-right">Errors</th><th scope="col" class="text-right">Avg ms</th></tr></thead>
          <tbody><For each={props.u.by_op}>{(o: any) => (
            <tr class="border-t" data-testid="usage-op"><th scope="row" class="py-1.5 font-mono font-normal">{o.op}</th>
              <td><div class="h-1.5 rounded-full bg-primary" style={{ width: `${(100 * o.requests) / opMax()}%` }} /></td>
              <td class="text-right tabular-nums">{o.requests.toLocaleString()}</td><td class="text-right tabular-nums">{o.errors ?? 0}</td><td class="text-right tabular-nums">{o.avg_ms ?? "–"}</td></tr>)}</For></tbody>
        </table>
        <div class="flex flex-wrap gap-2 text-xs">
          <For each={props.u.by_status}>{(s: any) => <Badge variant="outline">{s.status} · {s.requests.toLocaleString()}</Badge>}</For>
        </div>
      </Show>
      <Show when={props.log !== false && props.u.recent.length}>
        <details><summary class="cursor-pointer text-xs font-medium">The last {props.u.recent.length} requests</summary>
          <div class="mt-2 max-h-80 overflow-auto">
            <table class="w-full text-left text-xs"><caption class="sr-only">Recent requests</caption>
              <thead><tr class="text-muted-foreground"><th scope="col">When</th><th scope="col">Request</th><th scope="col">Status</th><th scope="col" class="text-right">ms</th></tr></thead>
              <tbody><For each={props.u.recent}>{(r: any) => (
                <tr class="border-t" data-testid="usage-request"><td class="whitespace-nowrap py-1 pr-2">{new Date(r.at * 1000).toLocaleString()}</td>
                  <td class="font-mono">{r.method} {r.path}<Show when={r.error}><span class="block text-bad">{r.error}</span></Show></td>
                  <td class={r.status >= 400 ? "text-bad" : ""}>{r.status}</td><td class="text-right tabular-nums">{r.ms}</td></tr>)}</For></tbody>
            </table>
          </div></details>
      </Show>
    </div>
  );
}
