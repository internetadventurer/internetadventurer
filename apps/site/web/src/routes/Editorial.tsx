/**
 * /editorial: the editors' desk. Journeys waiting for review (the exact public copy, the author's story and any AI
 * draft beside it), with approve, ask for changes or decline; errors readers reported; corrections to published
 * journeys with a dated note; and, for the administrator, who the editors are.
 */
import { useQuery } from "@tanstack/solid-query";
import { Link } from "@tanstack/solid-router";
import { createSignal, For, Show } from "solid-js";
import { Check, Mail, X } from "@lucide/solid";
import { del, get, patch, post, put } from "~/lib/api";
import { date } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Skeleton } from "~/components/ui/skeleton";
import { PageHeader } from "~/components/Stat";
import { useSession } from "~/lib/session";
import { act } from "~/features/social/api";
import { Outcome, PersonName, Sure } from "~/features/social/people";
import { JourneyView } from "~/features/publishing/JourneyView";

const ACTION: Record<string, string> = { approve: "approved", changes: "asked for changes on", decline: "declined", correct: "corrected", fixed: "fixed a report on" };

export default function Editorial() {
  const ses = useSession();
  const q = useQuery(() => ({ queryKey: ["editorial"], queryFn: () => get("/api/v1/editorial"), enabled: Boolean(ses.data?.user?.is_editor) }));
  const a = act("journeys");
  const run = (fn: () => Promise<any>, ok: string) => a.run(async () => { await fn(); await q.refetch(); }, ok);
  const [who, setWho] = createSignal("");
  return (
    <Show when={ses.data?.user?.is_editor} fallback={<Show when={ses.data}><Card class="p-6 text-sm">Only editors can see this page.</Card></Show>}>
      <PageHeader title={<>Editorial <span class="vibrant-text">desk</span></>}
        subtitle="Nothing is public until an editor approves it. Read the exact copy readers will see, then decide; every decision is logged." />
      <div class="mb-4"><Outcome note={a.note()} err={a.err()} /></div>
      <Show when={q.data} fallback={<Skeleton class="h-96" />}>{(d) => <div class="space-y-6">
        <section aria-labelledby="ed-waiting" class="space-y-4">
          <h2 id="ed-waiting" class="text-lg font-semibold">Waiting for review ({d().waiting.length})</h2>
          <Show when={d().waiting.length} fallback={<p class="text-sm text-muted-foreground">Nothing waiting.</p>}>
            <For each={d().waiting}>{(j: any) => {
              const [note, setNote] = createSignal("");
              return <Card data-testid="review-item"><CardHeader title={j.title}
                subtitle={<>by <PersonName who={j.author} /> · sent {date(j.submitted_at)}</>} />
                <CardContent class="space-y-4">
                  <Show when={j.ai}><details class="rounded-xl border p-3 text-sm"><summary class="cursor-pointer font-medium">The AI draft it started from</summary>
                    <p class="mt-2 whitespace-pre-wrap text-muted-foreground">{j.ai.body}</p></details></Show>
                  <div class="rounded-2xl border p-4"><JourneyView journey={j.preview} summary={j.summary} body={j.body} preview /></div>
                  <form class="flex flex-wrap items-end gap-2" onSubmit={(e) => e.preventDefault()}>
                    <div class="min-w-64 flex-1"><label for={`note-${j.id}`} class="mb-1 block text-xs font-medium">Note to the author <span class="font-normal text-muted-foreground">(needed to ask for changes or decline)</span></label>
                      <Input id={`note-${j.id}`} value={note()} onInput={(e) => setNote(e.currentTarget.value)} maxlength={1000} /></div>
                    <Button type="button" onClick={() => run(() => post(`/api/v1/editorial/${j.id}/decide`, { decision: "approve", note: note() }), `Published “${j.title}”.`)}><Check class="h-4 w-4" />Approve and publish</Button>
                    <Button type="button" variant="outline" onClick={() => run(() => post(`/api/v1/editorial/${j.id}/decide`, { decision: "changes", note: note() }), "Sent back with your note.")}>Ask for changes</Button>
                    <Button type="button" variant="ghost" onClick={() => run(() => post(`/api/v1/editorial/${j.id}/decide`, { decision: "decline", note: note() }), "Declined.")}><X class="h-4 w-4" />Decline</Button>
                  </form>
                </CardContent></Card>;
            }}</For>
          </Show>
        </section>

        <Card data-testid="reports"><CardHeader title={`Reported errors (${d().reports.length})`} subtitle="Fix the journey with a correction below, then close the report." />
          <CardContent class="text-sm"><Show when={d().reports.length} fallback={<p class="text-muted-foreground">No open reports.</p>}>
            <ul class="space-y-3"><For each={d().reports}>{(r: any) => <li class="flex flex-wrap items-start gap-2">
              <span class="min-w-0 flex-1"><Link to="/journey/$slug" params={{ slug: r.slug }} class="font-medium hover:underline">{r.title}</Link>
                <span class="block text-muted-foreground">“{r.text}” · {date(r.at)}</span></span>
              <Button size="sm" variant="outline" onClick={() => run(() => post(`/api/v1/editorial/reports/${r.id}/close`, { state: "fixed" }), "Report closed as fixed.")}>Fixed</Button>
              <Button size="sm" variant="ghost" onClick={() => run(() => post(`/api/v1/editorial/reports/${r.id}/close`, { state: "dismissed" }), "Report dismissed.")}>Dismiss</Button>
            </li>}</For></ul></Show></CardContent></Card>

        <Card data-testid="published"><CardHeader title="Published" subtitle="Correct a journey's words; readers see your dated note." />
          <CardContent class="text-sm"><Show when={d().published.length} fallback={<p class="text-muted-foreground">Nothing published yet.</p>}>
            <ul class="divide-y"><For each={d().published}>{(j: any) => {
              const [open, setOpen] = createSignal(false), [body, setBody] = createSignal(j.body ?? ""), [title, setTitle] = createSignal(j.title), [cnote, setCnote] = createSignal("");
              return <li class="py-2.5">
                <div class="flex flex-wrap items-center gap-2"><Link to="/journey/$slug" params={{ slug: j.slug }} class="font-medium hover:underline">{j.title}</Link>
                  <span class="text-xs text-muted-foreground">by {j.author.name} · {date(j.published_at)}{j.corrected_at ? ` · corrected ${date(j.corrected_at)}` : ""}</span>
                  <Button size="sm" variant="ghost" class="ml-auto" onClick={() => setOpen(!open())}>{open() ? "Close" : "Correct"}</Button></div>
                <Show when={open()}>
                  <form class="mt-2 space-y-2" onSubmit={(e) => { e.preventDefault(); run(() => post(`/api/v1/editorial/${j.id}/correct`, { title: title(), body: body(), note: cnote() }), "Corrected."); }}>
                    <div><label for={`ct-${j.id}`} class="mb-1 block text-xs font-medium">Title</label><Input id={`ct-${j.id}`} value={title()} onInput={(e) => setTitle(e.currentTarget.value)} maxlength={120} /></div>
                    <div><label for={`cb-${j.id}`} class="mb-1 block text-xs font-medium">Story</label>
                      <textarea id={`cb-${j.id}`} rows="6" class="w-full rounded-3xl border bg-card px-3.5 py-2 font-mono text-xs" value={body()} onInput={(e) => setBody(e.currentTarget.value)} /></div>
                    <div><label for={`cn-${j.id}`} class="mb-1 block text-xs font-medium">What was corrected (readers see this)</label>
                      <Input id={`cn-${j.id}`} value={cnote()} onInput={(e) => setCnote(e.currentTarget.value)} maxlength={500} /></div>
                    <Button type="submit" size="sm">Save correction</Button>
                  </form>
                </Show>
              </li>; }}</For></ul></Show></CardContent></Card>

        <NewsletterDesk />

        <Card><CardHeader title="Recent decisions" />
          <CardContent class="text-sm"><Show when={d().recent.length} fallback={<p class="text-muted-foreground">None yet.</p>}>
            <ul class="space-y-1"><For each={d().recent}>{(e: any) => <li><span class="text-muted-foreground">{date(e.at)}</span> · {e.actor ?? "Someone"} {ACTION[e.action] ?? e.action} “{e.title}”
              <Show when={e.note}><span class="text-muted-foreground"> · {e.note}</span></Show></li>}</For></ul></Show></CardContent></Card>

        <Show when={d().editors}>{(eds) => <Card data-testid="editors"><CardHeader title="Editors" subtitle="You (the administrator) are always an editor. Editors see this desk and nothing else of the admin." />
          <CardContent class="space-y-3 text-sm">
            <ul class="space-y-1"><For each={eds()} fallback={<li class="text-muted-foreground">Only you so far.</li>}>{(e: any) => <li class="flex items-center gap-2"><PersonName who={e} />
              <button type="button" class="text-xs text-muted-foreground hover:underline" onClick={() => run(() => del(`/api/v1/editorial/editors/${e.id}`), `${e.name} is no longer an editor.`)}>Remove</button></li>}</For></ul>
            <form class="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (who().trim()) run(() => put("/api/v1/editorial/editors", { who: who() }), "Editor added."); setWho(""); }}>
              <div><label for="ed-who" class="mb-1 block text-xs font-medium">Add an editor by public name</label>
                <Input id="ed-who" placeholder="@name" value={who()} onInput={(e) => setWho(e.currentTarget.value)} autocomplete="off" autocapitalize="none" spellcheck={false} class="max-w-56" /></div>
              <Button type="submit">Add</Button>
            </form>
          </CardContent></Card>}</Show>
      </div>}</Show>
    </Show>
  );
}

/** Newsletter issues: drafted from journeys published since the last issue, sent only when an editor presses send. */
function NewsletterDesk() {
  const q = useQuery(() => ({ queryKey: ["editorial-newsletter"], queryFn: () => get("/api/v1/editorial/newsletter") }));
  const a = act("journeys");
  const run = (fn: () => Promise<any>, ok: string | ((r: any) => string)) => a.run(async () => { const r = await fn(); await q.refetch(); return r; }, ok);
  return (
    <Card data-testid="newsletter-desk"><CardHeader title={<><Mail class="mr-1.5 inline h-4 w-4" />Newsletter</>}
      subtitle={q.data ? `${q.data.subscribers.confirmed} confirmed subscriber${q.data.subscribers.confirmed === 1 ? "" : "s"} · ${q.data.subscribers.pending} waiting to confirm` : ""}
      action={<Button size="sm" variant="outline" onClick={() => run(() => post("/api/v1/editorial/newsletter", {}), "Draft started from recent journeys.")}>New issue</Button>} />
      <CardContent class="space-y-4 text-sm">
        <Outcome note={a.note()} err={a.err()} />
        <Show when={q.data?.issues.length} fallback={<p class="text-muted-foreground">No issues yet. A new issue starts with the journeys published since the last one.</p>}>
          <For each={q.data.issues}>{(i: any) => {
            const [subject, setSubject] = createSignal(i.subject), [intro, setIntro] = createSignal(i.intro);
            return <div class="rounded-2xl border p-4" data-testid="issue">
              <Show when={i.state === "draft"} fallback={<p><b>{i.subject}</b> <span class="text-muted-foreground">· sent {date(i.sent_at)} to {i.sent_count}{i.failed_count ? ` (${i.failed_count} failed)` : ""}</span></p>}>
                <form class="space-y-2" onSubmit={(e) => { e.preventDefault(); run(() => patch(`/api/v1/editorial/newsletter/${i.id}`, { subject: subject(), intro: intro() }), "Issue saved."); }}>
                  <div><label for={`is-${i.id}`} class="mb-1 block text-xs font-medium">Subject</label><Input id={`is-${i.id}`} value={subject()} maxlength={150} onInput={(e) => setSubject(e.currentTarget.value)} /></div>
                  <div><label for={`ii-${i.id}`} class="mb-1 block text-xs font-medium">Introduction <span class="font-normal text-muted-foreground">(Markdown)</span></label>
                    <textarea id={`ii-${i.id}`} rows="4" class="w-full rounded-3xl border bg-card px-3.5 py-2 text-sm" value={intro()} onInput={(e) => setIntro(e.currentTarget.value)} /></div>
                  <p class="text-xs font-medium">Journeys in this issue</p>
                  <ul class="space-y-1"><For each={i.items} fallback={<li class="text-xs text-muted-foreground">None: nothing published since the last issue.</li>}>{(it: any) =>
                    <li class="flex items-center gap-2"><a href={it.url} target="_blank" rel="noopener" class="hover:underline">{it.title}</a>
                      <button type="button" class="text-xs text-muted-foreground hover:underline" onClick={() => run(() => patch(`/api/v1/editorial/newsletter/${i.id}`, { slugs: i.items.filter((x: any) => x.slug !== it.slug).map((x: any) => x.slug) }), "Removed from the issue.")}>Remove</button></li>}</For></ul>
                  <div class="flex flex-wrap gap-2">
                    <Button type="submit" size="sm" variant="outline">Save</Button>
                    <Sure label="Approve and send" sure={`Send to ${q.data.subscribers.confirmed} now?`} class="ml-auto"
                      onDo={() => run(() => post(`/api/v1/editorial/newsletter/${i.id}/send`), (r: any) => `Sent to ${r.sent}${r.failed ? `; ${r.failed} failed` : ""}.`)} />
                  </div>
                </form>
              </Show>
            </div>;
          }}</For>
        </Show>
      </CardContent></Card>
  );
}
