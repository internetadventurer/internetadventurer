/**
 * /journey/$slug: a published journey, for anyone. The author's story and the places they chose to show, approved by
 * an editor; a dated note when it was corrected; and a way to report an error. Unpublished journeys say they're gone.
 */
import { useQuery } from "@tanstack/solid-query";
import { Link, useParams } from "@tanstack/solid-router";
import { createSignal, Show } from "solid-js";
import { Flag as FlagIcon } from "@lucide/solid";
import { errText, get, post } from "~/lib/api";
import { date } from "~/lib/utils";
import { Card } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";
import { PageHeader } from "~/components/Stat";
import { JourneyView } from "~/features/publishing/JourneyView";

export default function JourneyPage() {
  const params = useParams({ strict: false }) as () => { slug: string };
  // a journey that's gone (410) or never was (404) is an answer, not a failure: say so on the page
  const q = useQuery(() => ({ queryKey: ["journey", params().slug], retry: false,
    queryFn: async () => { try { return { j: await get(`/api/v1/public/journeys/${params().slug}`) }; } catch (e) { return { gone: errText(e, { ref: false }) }; } } }));
  const [open, setOpen] = createSignal(false), [text, setText] = createSignal(""), [said, setSaid] = createSignal(""), [err, setErr] = createSignal("");
  const send = async (e: SubmitEvent) => {
    e.preventDefault(); setErr("");
    try { await post(`/api/v1/public/journeys/${params().slug}/report`, { text: text() }); setSaid("Thanks: an editor will look at it."); setText(""); setOpen(false); }
    catch (er) { setErr(errText(er)); }
  };
  return (
    <Show when={q.data} fallback={<Skeleton class="h-96" />}>{(r) =>
      <Show when={r().j} fallback={<Card class="p-6 text-sm" data-testid="journey-gone">{r().gone} <Link to="/" class="text-primary hover:underline">Back home</Link></Card>}>{(j) => <div class="mx-auto max-w-3xl">
        <PageHeader eyebrow="Journey" title={j().title}
          subtitle={<>by {j().author.handle ? <Link to="/u/$handle" params={{ handle: j().author.handle }} class="hover:underline">{j().author.name}</Link> : j().author.name} · published {date(j().published_at)}</>} />
        <Show when={j().correction}><p role="note" class="mb-4 rounded-xl bg-muted px-3 py-2 text-sm" data-testid="correction">Corrected on {date(j().corrected_at)}: {j().correction}</p></Show>
        <JourneyView journey={j().journey} summary={j().summary} body={j().body} slug={j().slug} />
        <Show when={j().journey.photos}><p class="mt-4 text-xs text-muted-foreground">Photos: the author's own, from their Foursquare history.</p></Show>
        <div class="mt-8 border-t pt-4 text-sm">
          <Show when={said()}><p role="status" class="mb-2">{said()}</p></Show>
          <Show when={open()} fallback={<Button variant="ghost" size="sm" onClick={() => setOpen(true)}><FlagIcon class="h-3.5 w-3.5" />Report an error</Button>}>
            <form class="space-y-2" onSubmit={send}>
              <label for="report-text" class="block text-xs font-medium">What's wrong?</label>
              <textarea id="report-text" rows="3" maxlength={2000} required class="w-full rounded-2xl border bg-card px-3.5 py-2 text-sm" value={text()} onInput={(e) => setText(e.currentTarget.value)} />
              <div class="flex gap-2"><Button type="submit" size="sm">Send to the editors</Button><Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button></div>
              <Show when={err()}><p role="alert" class="text-xs text-bad">{err()}</p></Show>
            </form>
          </Show>
        </div>
      </div>}</Show>}
    </Show>
  );
}
