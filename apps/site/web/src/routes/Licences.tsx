/**
 * /places/licences and /places/licences/$topic: who does what, compared everywhere we have it. Driving, boating and
 * pilot licences, paragliding, skydiving and diving (law where there is one, the recognised federation where there
 * isn't), residence for remote workers, starting a company, and every other topic in the authorities archive. Every
 * entry names its official source and the day it was checked.
 */
import { Link, useParams } from "@tanstack/solid-router";
import { useQuery } from "@tanstack/solid-query";
import { For, Show } from "solid-js";
import { ArrowUpRight, BadgeCheck, Scale } from "@lucide/solid";
import { get } from "~/lib/api";
import { Flag } from "~/components/Flag";
import { PageHeader } from "~/components/Stat";
import { Skeleton } from "~/components/ui/skeleton";


export default function Licences() {
  const q = useQuery(() => ({ queryKey: ["licences"], queryFn: () => get("/api/v1/public/licences") }));
  return (
    <div class="space-y-8" data-testid="licences">
      <PageHeader eyebrow="Who does what" title="Licences, permits and who issues them"
        subtitle="Who issues a driving, boating or pilot's licence; where paragliding, skydiving and diving are set by law and where by a recognised federation; who decides residence for remote workers. From official sources, dated." />
      <Show when={q.data} fallback={<Skeleton class="h-64" />}>
        <section class="space-y-3"><h2 class="text-lg font-semibold">Licences and permits</h2>
          <ul class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" data-testid="licence-topics">
            <For each={q.data.licences}>{(l: any) => (
              <li><Link to="/places/licences/$topic" params={{ topic: l.topic }} class="flex items-center justify-between rounded-2xl border bg-card px-4 py-3 hover:border-primary/40">
                <span class="font-medium">{l.label}</span><span class="text-xs text-muted-foreground">{l.jurisdictions ? `${l.jurisdictions} ${l.jurisdictions === 1 ? "jurisdiction" : "jurisdictions"}` : "not yet researched"}</span></Link></li>)}</For>
          </ul></section>
        <section class="space-y-3"><h2 class="text-lg font-semibold">Every topic</h2>
          <div class="grid gap-3 md:grid-cols-2 xl:grid-cols-3"><For each={q.data.groups}>{(g: any) => (
            <div class="rounded-3xl border bg-card p-4"><h3 class="mb-2 text-sm font-semibold text-muted-foreground">{g.group}</h3>
              <ul class="space-y-1 text-sm"><For each={g.topics}>{(t: any) => <li><Link to="/places/licences/$topic" params={{ topic: t.topic }} class="hover:text-primary">{t.label}</Link> <span class="text-xs text-muted-foreground">· {t.jurisdictions}</span></li>}</For></ul></div>)}</For></div>
        </section>
        <p class="text-xs text-muted-foreground">{q.data.jurisdictions} jurisdictions and {q.data.authorities} authorities so far. Each place's page shows who does what there. <Link to="/open/source" class="text-primary hover:underline">Add a jurisdiction</Link></p>
      </Show>
    </div>
  );
}

/** @public loaded by name from the router */
export function LicenceTopic() {
  const params = useParams({ strict: false }) as () => { topic: string };
  const q = useQuery(() => ({ queryKey: ["licence", params().topic], queryFn: () => get(`/api/v1/public/licences/${params().topic}`) }));
  return (
    <div class="space-y-6" data-testid="licence-topic">
      <Show when={q.data} fallback={<Show when={q.isError} fallback={<Skeleton class="h-64" />}><p class="text-muted-foreground">We don't have that topic yet. <Link to="/places/licences" class="text-primary hover:underline">Every topic →</Link></p></Show>}>
        <PageHeader eyebrow={`Who does what · ${q.data.group}`} title={q.data.label}
          crumbs={<Link to="/places/licences" class="stamp">Licences and permits</Link>}
          subtitle={`Who handles ${q.data.label.toLowerCase()} in each jurisdiction we have, how, and the law behind it.`} />
        <ul class="grid gap-3 lg:grid-cols-2">
          <For each={q.data.items}>{(r: any) => (
            <li class="rounded-3xl border bg-card p-4">
              <div class="flex flex-wrap items-baseline justify-between gap-2"><span class="font-semibold"><Flag cc={r.cc} /> {r.jurisdiction_name}</span><span class="text-xs capitalize text-muted-foreground">{r.level}</span></div>
              <div class="mt-1 text-sm"><BadgeCheck class="mr-1 inline h-4 w-4 text-primary" />{r.authority_website ? <a href={r.authority_website} target="_blank" rel="noopener" class="font-medium hover:text-primary">{r.authority_name}</a> : <span class="font-medium">{r.authority_name}</span>}
                {r.authority_kind === "association" ? <span class="ml-1 text-xs text-muted-foreground">(federation or association, not a government licence)</span> : null}</div>
              <p class="mt-1 text-sm">{r.what}</p>
              <Show when={r.how}><p class="mt-1 text-sm text-muted-foreground">{r.how}</p></Show>
              <Show when={r.fees}><p class="mt-1 text-xs text-muted-foreground">Fees: {r.fees}</p></Show>
              <div class="mt-2 text-[11px] text-muted-foreground">Checked {r.checked} · <For each={r.sources}>{(s: any, i) => <>{i() ? " · " : ""}<a href={s.url} target="_blank" rel="noopener" class="text-primary hover:underline">{s.title ?? "source"} <ArrowUpRight class="inline h-3 w-3" /></a></>}</For></div>
            </li>)}</For>
        </ul>
        <Show when={q.data.laws.length}>
          <section class="space-y-2"><h2 class="text-lg font-semibold"><Scale class="mr-1 inline h-4 w-4 text-primary" />The law behind it</h2>
            <ul class="space-y-2"><For each={q.data.laws}>{(l: any) => <li class="rounded-2xl border bg-card p-3 text-sm"><a href={l.url} target="_blank" rel="noopener" class="font-medium hover:text-primary">{l.title}</a> <span class="text-xs text-muted-foreground">· {l.jurisdiction_name}</span><Show when={l.summary}><p class="text-muted-foreground">{l.summary}</p></Show></li>}</For></ul></section>
        </Show>
        <p class="text-xs text-muted-foreground">Missing a jurisdiction? <Link to="/open/source" class="text-primary hover:underline">How to add it, with its official sources</Link></p>
      </Show>
    </div>
  );
}
