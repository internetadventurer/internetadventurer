/**
 * /my-journeys: the journeys you're publishing, and /my-journeys/$id: one of them. Write its title, summary and story,
 * choose what it shows, see exactly what readers will see, and send it to an editor. Nothing is public until an
 * editor approves it; you can take it down at any time.
 */
import { useQuery } from "@tanstack/solid-query";
import { Link, useNavigate, useParams } from "@tanstack/solid-router";
import { createSignal, For, Show } from "solid-js";
import { BookOpen, ExternalLink, Send, Sparkles } from "@lucide/solid";
import { del, get, patch, post } from "~/lib/api";
import { date } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Badge } from "~/components/ui/badge";
import { Skeleton } from "~/components/ui/skeleton";
import { PageHeader } from "~/components/Stat";
import { act } from "~/features/social/api";
import { Outcome, Sure } from "~/features/social/people";
import { JourneyView } from "~/features/publishing/JourneyView";

const tone = (s: string) => (s === "approved" ? "ok" : s === "changes" || s === "declined" ? "warn" : undefined) as any;
const ACTION: Record<string, string> = { submit: "Sent for review", approve: "Approved and published", changes: "Changes requested", decline: "Declined",
  correct: "Corrected by an editor", ai_draft: "AI draft suggested", ai_used: "AI draft used", unpublish: "Unpublished", report: "A reader reported an error", fixed: "Report fixed", dismissed: "Report dismissed" };

export default function MyJourneys() {
  const q = useQuery(() => ({ queryKey: ["my-journeys"], queryFn: () => get("/api/v1/publications") }));
  return (
    <>
      <PageHeader title={<>Your <span class="vibrant-text">journeys</span></>}
        subtitle="Trips you're turning into public stories. Nothing is public until an editor approves it, and you can take it down at any time." />
      <Card><CardContent class="pt-5 text-sm">
        <Show when={q.data?.journeys?.length} fallback={<p class="text-muted-foreground">None yet. Open a trip in <Link to="/trips" class="text-primary hover:underline">Trips</Link> and choose “Publish as a journey”.</p>}>
          <ul class="divide-y"><For each={q.data.journeys}>{(j: any) => <li class="flex flex-wrap items-center gap-3 py-2.5">
            <Link to="/my-journeys/$id" params={{ id: j.id }} class="font-medium hover:underline">{j.title}</Link>
            <Badge variant={tone(j.state)}>{j.state_label}</Badge>
            <span class="text-xs text-muted-foreground">updated {date(j.updated_at)}</span>
            <Show when={j.state === "approved"}><Link to="/journey/$slug" params={{ slug: j.slug }} class="ml-auto text-xs text-primary hover:underline">View it</Link></Show>
          </li>}</For></ul>
        </Show>
      </CardContent></Card>
    </>
  );
}

/** @public loaded by name from the router */
export function MyJourney() {
  const params = useParams({ strict: false }) as () => { id: string };
  const id = () => params().id;
  const navigate = useNavigate();
  const q = useQuery(() => ({ queryKey: ["my-journey", id()], queryFn: () => get(`/api/v1/publications/${id()}`) }));
  const a = act("journeys");
  const p = () => q.data;
  const [draft, setDraft] = createSignal<{ title?: string; summary?: string; body?: string }>({});
  const field = (k: "title" | "summary" | "body") => draft()[k] ?? p()?.[k] ?? "";
  const refresh = () => { setDraft({}); void q.refetch(); };
  const save = (extra: any = {}) => a.run(async () => { await patch(`/api/v1/publications/${id()}`, { ...draft(), ...extra }); refresh(); }, "Saved.");
  const opt = (k: string, v: any) => save({ options: { [k]: v } });
  const aiOk = useQuery(() => ({ queryKey: ["ai-status"], queryFn: () => get<{ available: boolean }>("/api/v1/publications/ai/status"), staleTime: 60_000 }));

  return (
    <Show when={p()} fallback={<Skeleton class="h-96" />}>
      <PageHeader crumbs={<Link to="/my-journeys" class="hover:underline">Your journeys</Link>} title={p().title}
        subtitle={<><Badge variant={tone(p().state)}>{p().state_label}</Badge>
          <Show when={p().state === "approved"}><Link to="/journey/$slug" params={{ slug: p().slug }} class="ml-2 inline-flex items-center gap-1 text-primary hover:underline">
            <ExternalLink class="h-3.5 w-3.5" />View it</Link></Show></>} />
      <div class="mb-4"><Outcome note={a.note()} err={a.err()} /></div>
      <Show when={p().note && (p().state === "changes" || p().state === "declined")}>
        <p role="note" class="mb-4 rounded-xl bg-warn/10 px-3 py-2 text-sm" data-testid="editor-note"><b>From the editor:</b> {p().note}</p></Show>
      <Show when={p().editable && (aiOk.data?.available || p().ai)}>
        <Card class="mb-6" data-testid="ai-draft"><CardHeader title="A first draft with AI" subtitle="Written only from what readers would see (your places, cities and dates) and your own words. Nothing changes until you use it; an editor still reviews what you send." />
          <CardContent class="space-y-3 text-sm">
            <Show when={aiOk.data?.available}><Button variant="outline" disabled={a.pending()} onClick={() => a.run(async () => { await post(`/api/v1/publications/${id()}/suggest`); refresh(); }, "Draft ready below.")}>
              <Sparkles class="h-4 w-4" />{p().ai ? "Suggest another draft" : "Suggest a story"}</Button></Show>
            <Show when={p().ai}>{(d) => <div class="space-y-2 rounded-2xl border p-4">
              <p class="font-semibold">{d().title}</p><Show when={d().summary}><p>{d().summary}</p></Show>
              <p class="whitespace-pre-wrap text-muted-foreground">{d().body}</p>
              <Show when={d().check?.length}><div><p class="text-xs font-medium">Check or add before you send it:</p>
                <ul class="list-disc pl-5 text-xs"><For each={d().check}>{(c: string) => <li>{c}</li>}</For></ul></div></Show>
              <p class="text-xs text-muted-foreground">From: {d().sources?.join("; ")} · {d().model}</p>
              <Button size="sm" onClick={() => a.run(async () => { await post(`/api/v1/publications/${id()}/use-draft`); refresh(); }, "Draft copied into your story: edit it as you like.")}>Use this draft</Button>
            </div>}</Show>
          </CardContent></Card>
      </Show>
      <div class="grid gap-6 lg:grid-cols-[1fr_1fr]">
        <Card><CardHeader title="Your words" subtitle={p().editable ? "Saved when you leave a field." : p().state === "approved" ? "Published: unpublish it to change it, or ask an editor for a correction." : "Waiting for an editor: you can change it once they've answered."} />
          <CardContent>
            <fieldset disabled={!p().editable} class="space-y-3 text-sm">
              <div><label for="j-title" class="mb-1 block text-xs font-medium">Title</label>
                <Input id="j-title" value={field("title")} maxlength={120} onInput={(e) => setDraft({ ...draft(), title: e.currentTarget.value })} onChange={() => save()} /></div>
              <div><label for="j-summary" class="mb-1 block text-xs font-medium">Summary <span class="font-normal text-muted-foreground">(one or two sentences)</span></label>
                <textarea id="j-summary" rows="2" maxlength={300} class="w-full rounded-3xl border bg-card px-3.5 py-2 text-sm" value={field("summary")}
                  onInput={(e) => setDraft({ ...draft(), summary: e.currentTarget.value })} onChange={() => save()} /></div>
              <div><label for="j-body" class="mb-1 block text-xs font-medium">Your story <span class="font-normal text-muted-foreground">(Markdown)</span></label>
                <textarea id="j-body" rows="10" maxlength={20000} class="w-full rounded-3xl border bg-card px-3.5 py-2 font-mono text-xs" value={field("body")}
                  onInput={(e) => setDraft({ ...draft(), body: e.currentTarget.value })} onChange={() => save()} /></div>
              <fieldset class="space-y-1.5"><legend class="mb-1 text-xs font-medium">What it shows</legend>
                <For each={[["places", "The places, day by day"], ["route", "The route on a map"], ["photos", "My photos from the trip"], ["notes", "My notes on check-ins"]] as const}>{([k, label]) =>
                  <label class="flex items-center gap-2"><input type="checkbox" checked={p().options[k]} onChange={(e) => opt(k, e.currentTarget.checked)} />{label}</label>}</For>
                <div class="flex items-center gap-2"><label for="j-precision">Dates</label>
                  <select id="j-precision" class="rounded-full border bg-card px-3 py-1 text-xs" value={p().options.precision} onChange={(e) => opt("precision", e.currentTarget.value)}>
                    <option value="day">each day's date</option><option value="month">the month only</option></select></div>
                <p class="text-xs text-muted-foreground">Never shown: times, who you were with, your home, or anything inside your privacy zones.</p>
              </fieldset>
            </fieldset>
            <div class="mt-4 flex flex-wrap gap-2 border-t pt-4">
              <Show when={p().editable}><Button onClick={() => a.run(async () => { await post(`/api/v1/publications/${id()}/submit`); refresh(); }, "Sent to the editors.")}>
                <Send class="h-4 w-4" />Send for review</Button></Show>
              <Show when={p().state === "approved" || p().state === "submitted"}>
                <Sure label="Unpublish" sure="Take it down now?" onDo={() => a.run(async () => { await post(`/api/v1/publications/${id()}/unpublish`); refresh(); }, "Taken down.")} /></Show>
              <Show when={!p().published_at && p().state !== "submitted"}>
                <Sure label="Delete" sure="Delete this draft?" onDo={() => a.run(async () => { await del(`/api/v1/publications/${id()}`); void navigate({ to: "/my-journeys" }); })} /></Show>
            </div>
          </CardContent></Card>
        <Card data-testid="journey-preview"><CardHeader title="What readers will see" subtitle={p().state === "submitted" || p().state === "approved" ? "As sent for review." : "Updates as you change it."} />
          <CardContent>
            <Show when={p().preview} fallback={<p class="text-sm text-muted-foreground">This trip has changed since you started; pick it again from Trips.</p>}>
              <h2 class="mb-2 text-xl font-semibold">{field("title")}</h2>
              <JourneyView journey={p().preview} summary={field("summary")} body={field("body")} preview />
            </Show>
          </CardContent></Card>
      </div>
      <Show when={p().events.length}>
        <Card class="mt-6"><CardHeader title="History" />
          <CardContent><ul class="space-y-1 text-sm"><For each={p().events}>{(e: any) => <li><span class="text-muted-foreground">{date(e.at, 16).replace("T", " ")}</span> · {ACTION[e.action] ?? e.action}
            <Show when={e.note}><span class="text-muted-foreground"> · “{e.note}”</span></Show></li>}</For></ul></CardContent></Card>
      </Show>
      <p class="mt-4 text-xs text-muted-foreground"><BookOpen class="mr-1 inline h-3.5 w-3.5" />Published journeys appear on their destinations' pages and may be featured on the homepage.</p>
    </Show>
  );
}
