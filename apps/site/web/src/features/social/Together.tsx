/**
 * Check-ins with friends (server: features/together.ts).
 * - WithPicker: on the check-in page, add people from your circles, or a plain name for someone without an account.
 * - WithYou: in the privacy center, check-ins others added you to (approve, decline, remove yourself) and how you take
 *   being added, overall and per circle.
 */
import { useQuery } from "@tanstack/solid-query";
import { createSignal, For, Show } from "solid-js";
import { X } from "@lucide/solid";
import { del, get, post, put } from "~/lib/api";
import { date } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { act } from "./api";

export type WithWhom = { member_id?: string; name: string; asks?: boolean };
export const CHOICE: Record<string, string> = {
  ask: "Ask me first", auto: "Add me automatically", never: "Don't let anyone add me", default: "Use my overall choice",
};

export function WithPicker(props: { value: WithWhom[]; onChange: (v: WithWhom[]) => void }) {
  const [q, setQ] = createSignal("");
  const people = useQuery(() => ({ queryKey: ["checkin-with", q().trim()], queryFn: () => get<{ people: any[] }>("/api/v1/checkin/with", q().trim() ? { q: q().trim() } : undefined),
    staleTime: 30_000 }));
  const chosen = (id: string) => props.value.some((w) => w.member_id === id);
  const add = (w: WithWhom) => { if (props.value.length < 10) props.onChange([...props.value, w]); setQ(""); };
  const typed = () => q().trim().replace(/\s+/g, " ").slice(0, 60);
  const offers = () => (people.data?.people ?? []).filter((p) => !chosen(p.id)).slice(0, 6);
  return (
    <fieldset class="space-y-2" data-testid="checkin-with">
      <legend class="mb-1 text-xs font-medium">Who were you with? <span class="font-normal text-muted-foreground">(optional)</span></legend>
      <Show when={props.value.length}>
        <ul class="flex flex-wrap gap-1.5" aria-label="With you">
          <For each={props.value}>{(w, i) => (
            <li class="inline-flex items-center gap-1 rounded-full bg-muted py-1 pl-3 pr-1 text-xs">
              {w.name}{w.member_id ? (w.asks ? <span class="text-muted-foreground"> · asked first</span> : null) : <span class="text-muted-foreground"> · name only</span>}
              <button type="button" class="rounded-full p-1 hover:bg-background" aria-label={`Remove ${w.name}`}
                onClick={() => props.onChange(props.value.filter((_, j) => j !== i()))}><X class="h-3 w-3" /></button>
            </li>)}</For>
        </ul>
      </Show>
      <label for="ci-with" class="sr-only">Find someone in your circles, or type a name</label>
      <Input id="ci-with" value={q()} onInput={(e) => setQ(e.currentTarget.value)} placeholder="Someone in your circles, or a name" autocomplete="off"
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); const o = offers(); if (o.length === 1) add({ member_id: o[0].id, name: o[0].name, asks: o[0].asks }); else if (typed()) add({ name: typed() }); } }} />
      <div class="flex flex-wrap gap-1.5">
        <For each={offers()}>{(p) => <button type="button" class="rounded-full px-3 py-1 text-xs ring-1 ring-border hover:bg-muted"
          onClick={() => add({ member_id: p.id, name: p.name, asks: p.asks })}>+ {p.name}</button>}</For>
        <Show when={typed() && !offers().some((p) => p.name.toLowerCase() === typed().toLowerCase())}>
          <button type="button" class="rounded-full px-3 py-1 text-xs ring-1 ring-dashed ring-border hover:bg-muted" onClick={() => add({ name: typed() })}>
            + “{typed()}” as a name</button>
        </Show>
      </div>
      <p class="text-xs text-muted-foreground">People from your circles are asked first unless they chose otherwise; once they say yes, it joins their history too and your audience sees they were there. A name is shown as you type it.</p>
    </fieldset>
  );
}

const where = (x: any) => (x.place ? `${x.place.name}${x.place.city ? `, ${x.place.city}` : ""}` : "a place");

export function WithYou() {
  const q = useQuery(() => ({ queryKey: ["checkin-with-you"], queryFn: () => get<any>("/api/v1/checkin/with-you") }));
  const a = act("checkin");
  const run = (f: () => Promise<any>, msg: string) => a.run(async () => { const r = await f(); void q.refetch(); return r; }, msg);
  return (
    <Card class="lg:col-span-2" data-testid="privacy-with-you"><CardHeader title="Check-ins with you" subtitle="When someone adds you to a check-in. Nothing joins your history, and nobody sees your name on it, until you say yes (or chose to be added automatically)." />
      <CardContent class="space-y-5 text-sm">
        <Show when={q.data}>{(d) => <>
          <section aria-labelledby="wy-waiting">
            <h3 id="wy-waiting" class="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Waiting for you</h3>
            <Show when={d().waiting.length} fallback={<p class="text-muted-foreground">Nothing waiting.</p>}>
              <ul class="divide-y" data-testid="with-you-waiting">
                <For each={d().waiting}>{(x: any) => (
                  <li class="flex flex-wrap items-center gap-2 py-2">
                    <span class="min-w-0 flex-1"><b>{x.by.name}</b> was with you at <b>{where(x)}</b>
                      <span class="block text-xs text-muted-foreground">{date(x.at, 16).replace("T", " ")}</span></span>
                    <Button size="sm" onClick={() => run(() => post(`/api/v1/checkin/with-you/${x.id}/approve`, {}), `Added to your history.`)}>Yes, I was there</Button>
                    <Button size="sm" variant="outline" onClick={() => run(() => post(`/api/v1/checkin/with-you/${x.id}/decline`, {}), "Declined.")}>No</Button>
                  </li>)}</For>
              </ul>
            </Show>
          </section>
          <Show when={d().joined.length}>
            <section aria-labelledby="wy-joined">
              <h3 id="wy-joined" class="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">You joined lately</h3>
              <ul class="divide-y" data-testid="with-you-joined">
                <For each={d().joined}>{(x: any) => (
                  <li class="flex flex-wrap items-center gap-2 py-2">
                    <span class="min-w-0 flex-1">With <b>{x.by.name}</b> at {where(x)}{x.auto ? <span class="text-xs text-muted-foreground"> · added automatically</span> : null}</span>
                    <Button size="sm" variant="ghost" onClick={() => run(() => del(`/api/v1/checkin/with-you/${x.id}`), "Removed: it left your history and your name is off it.")}>Remove me</Button>
                  </li>)}</For>
              </ul>
            </section>
          </Show>
          <section aria-labelledby="wy-settings" class="space-y-3" data-testid="with-you-settings">
            <h3 id="wy-settings" class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">When someone adds you</h3>
            <label class="flex flex-wrap items-center gap-2"><span class="w-40">Everyone</span>
              <select class="rounded-lg border bg-background px-2 py-1.5" value={d().settings.overall}
                onChange={(e) => run(() => put("/api/v1/checkin/with-you/settings", { overall: e.currentTarget.value }), "Saved.")}>
                <For each={d().settings.choices}>{(c: string) => <option value={c}>{CHOICE[c]}</option>}</For>
              </select></label>
            <For each={d().settings.circles}>{(c: any) => (
              <label class="flex flex-wrap items-center gap-2"><span class="w-40 truncate">People in {c.name}</span>
                <select class="rounded-lg border bg-background px-2 py-1.5" value={c.choice}
                  onChange={(e) => run(() => put("/api/v1/checkin/with-you/settings", { circles: { [c.id]: e.currentTarget.value } }), "Saved.")}>
                  <For each={["default", "ask", "auto", "never"]}>{(v) => <option value={v}>{CHOICE[v]}</option>}</For>
                </select></label>)}</For>
            <p class="text-xs text-muted-foreground">If someone is in several of your circles: "don't" wins, then "automatically", then "ask".</p>
          </section>
          <Show when={a.note()}><p role="status" class="text-xs text-muted-foreground">{a.note()}</p></Show>
          <Show when={a.err()}><p role="alert" class="text-xs text-bad">{a.err()}</p></Show>
        </>}</Show>
      </CardContent></Card>
  );
}
