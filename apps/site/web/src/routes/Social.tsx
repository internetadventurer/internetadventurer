/**
 * /social: the timelines. Yours (your check-ins, newest first) and the social one: your circles' check-ins in full and
 * public members' at city level.
 */
import { useQuery } from "@tanstack/solid-query";
import { createSignal, For, Show } from "solid-js";
import { Link } from "@tanstack/solid-router";
import { get } from "~/lib/api";
import { date } from "~/lib/utils";
import { PageHeader } from "~/components/Stat";
import { Card, CardContent } from "~/components/ui/card";

export default function Social() {
  const [tab, setTab] = createSignal<"social" | "you">("social");
  const feed = useQuery(() => ({ queryKey: ["feed"], queryFn: () => get("/api/v1/circles/feed"), enabled: tab() === "social" }));
  const mine = useQuery(() => ({ queryKey: ["timeline"], queryFn: () => get("/api/v1/timeline", { limit: 50 }), enabled: tab() === "you" }));
  const btn = (on: boolean) => `rounded-full px-3.5 py-1.5 text-sm ${on ? "bg-action text-on-action" : "bg-surface text-muted hover:text-ink"}`;
  return (
    <div class="space-y-6" data-testid="social">
      <PageHeader eyebrow="Together" title="Timeline" subtitle="Where your people have been, and where you have." />
      <div class="flex gap-2" role="group" aria-label="Whose check-ins">
        <button type="button" class={btn(tab() === "social")} aria-pressed={String(tab() === "social") as "true" | "false"} onClick={() => setTab("social")}>Your circles and the community</button>
        <button type="button" class={btn(tab() === "you")} aria-pressed={String(tab() === "you") as "true" | "false"} onClick={() => setTab("you")}>You</button>
      </div>
      <Card><CardContent class="pt-4">
        <Show when={tab() === "social"} fallback={
          <Show when={mine.data?.checkins?.length} fallback={<p class="text-sm text-muted">{mine.isLoading ? "Loading…" : "No check-ins yet."}</p>}>
            <ul class="divide-y text-sm"><For each={mine.data.checkins}>{(k: any) => (
              <li class="py-2"><span class="font-medium">{k.name ?? "A place"}</span><span class="text-muted">{k.city ? `, ${k.city}` : ""}</span>
                <span class="block text-xs text-muted">{[k.category, date(k.at, 16).replace("T", " ")].filter(Boolean).join(" · ")}</span>{k.note ? <p class="text-muted">“{k.note}”</p> : null}</li>)}</For></ul>
            <Link to="/checkins" class="mt-3 inline-block text-sm text-sky-ink hover:underline">Your whole history →</Link>
          </Show>}>
          <Show when={feed.data?.checkins?.length} fallback={<p class="text-sm text-muted">{feed.isLoading ? "Loading…" : "Nothing shared yet. Add people to your circles, or make your profile public to join the community."}</p>}>
            <ul class="divide-y text-sm"><For each={feed.data.checkins}>{(c: any) => (
              <li class="flex gap-3 py-2">
                <Show when={c.by.photo} fallback={<div class="h-8 w-8 shrink-0 rounded-full bg-surface" />}><img src={c.by.photo} alt="" class="h-8 w-8 shrink-0 rounded-full object-cover" referrerpolicy="no-referrer" /></Show>
                <div class="min-w-0"><b>{c.by.name}</b>{c.with?.length ? <> with {c.with.join(", ")}</> : null}
                  {c.name ? <> at <b>{c.name}</b>{c.city ? `, ${c.city}` : ""}</> : c.city ? <> in <b>{c.city}</b></> : null}
                  <span class="block text-xs text-muted">{date(c.at, 16).replace("T", " ")}{c.name ? "" : " · city only"}</span>
                  {c.note ? <p class="text-muted">“{c.note}”</p> : null}</div></li>)}</For></ul>
          </Show>
        </Show>
      </CardContent></Card>
      <p class="text-xs text-muted">Your circles see what you share with them; the community sees public check-ins at city level only. <Link to="/privacy-center" class="text-sky-ink hover:underline">Your privacy</Link></p>
    </div>
  );
}
