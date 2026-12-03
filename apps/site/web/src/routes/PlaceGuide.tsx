/**
 * /place/$slug/guide: "Working with this place". Who handles what here, in the order someone moving in or starting a
 * business needs it: moving, home and utilities, property, taxes, work, safety, getting around, outdoors, family and
 * records. Each item names the body, how to reach it and the official source it came from, with the date it was
 * checked. What we haven't found yet is listed, so anyone can add it.
 */
import { Link, useParams } from "@tanstack/solid-router";
import { useQuery } from "@tanstack/solid-query";
import { For, Show } from "solid-js";
import { ArrowUpRight, BadgeCheck, Mail, MapPin, Phone } from "@lucide/solid";
import { get } from "~/lib/api";
import { PageHeader } from "~/components/Stat";
import { Skeleton } from "~/components/ui/skeleton";

const fmt = (v: any, unit?: string | null) => (typeof v === "number" ? `${v.toLocaleString()}${unit ? ` ${unit}` : ""}` : Array.isArray(v) ? v.join(", ") : String(v ?? ""));

export default function PlaceGuide() {
  const params = useParams({ strict: false }) as () => { slug: string };
  const q = useQuery(() => ({ queryKey: ["place-guide", params().slug], queryFn: () => get(`/api/v1/public/place/${params().slug}/guide`) }));
  return (
    <div class="space-y-8" data-testid="place-guide">
      <Show when={q.data} fallback={<Show when={q.isError} fallback={<Skeleton class="h-64" />}><p class="text-muted-foreground">We don't have a guide for that place yet.</p></Show>}>
        <PageHeader eyebrow="Working with this place" title={`Living and working in ${q.data.place.name}`}
          crumbs={<Link to="/place/$slug" params={{ slug: params().slug }} class="stamp">{q.data.place.name}</Link>}
          subtitle="Who handles what here, how to reach them, and where each answer comes from. Nearest office first." />

        <Show when={q.data.street_lookup}>
          <Link to="/places/street" class="inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm font-medium hover:border-primary/40" data-testid="guide-street">
            Look up any address here: who supplies power and water, who takes the trash, the flood zone →</Link>
        </Show>
        <section class="grid gap-3 sm:grid-cols-3" data-testid="guide-summary">
          <div class="rounded-3xl border bg-card p-4"><div class="text-2xl font-semibold">{q.data.summary.authorities}</div><div class="text-xs text-muted-foreground">offices and bodies</div></div>
          <div class="rounded-3xl border bg-card p-4"><div class="text-2xl font-semibold">{q.data.summary.topics}</div><div class="text-xs text-muted-foreground">topics answered</div></div>
          <div class="rounded-3xl border bg-card p-4"><div class="text-2xl font-semibold">{q.data.summary.gaps}</div><div class="text-xs text-muted-foreground">still to find</div></div>
        </section>

        <Show when={q.data.facts.length}>
          <section class="space-y-2" data-testid="guide-facts"><h2 class="text-lg font-semibold">At a glance</h2>
            <dl class="grid gap-2 sm:grid-cols-2 lg:grid-cols-4"><For each={q.data.facts}>{(f: any) => (
              <div class="rounded-2xl border bg-card px-4 py-3"><dt class="text-xs text-muted-foreground">{f.label}</dt><dd class="font-medium">{fmt(f.value, f.unit)}</dd>
                <Show when={f.source}><dd class="text-[11px] text-muted-foreground">{f.url ? <a href={f.url} target="_blank" rel="noopener" class="hover:text-primary">{f.source}</a> : f.source}{f.as_of ? ` · ${f.as_of}` : ""}</dd></Show></div>)}</For></dl>
          </section>
        </Show>

        <nav class="flex flex-wrap gap-2 text-sm" aria-label="Sections">
          <For each={q.data.sections}>{(s: any) => <a href={`#${s.id}`} class="rounded-full border px-3 py-1 hover:border-primary/40">{s.title}</a>}</For>
        </nav>

        <For each={q.data.sections}>{(s: any) => (
          <section id={s.id} class="space-y-3" data-testid={`guide-${s.id}`}>
            <div><h2 class="text-lg font-semibold">{s.title}</h2><p class="text-sm text-muted-foreground">{s.lead}</p></div>
            <ul class="grid gap-3 lg:grid-cols-2"><For each={s.items}>{(c: any) => (
              <li class="rounded-3xl border bg-card p-4">
                <div class="flex flex-wrap items-baseline justify-between gap-2"><span class="font-semibold">{c.label}</span><span class="text-xs capitalize text-muted-foreground">{c.authority.level}</span></div>
                <div class="mt-1 text-sm"><BadgeCheck class="mr-1 inline h-4 w-4 text-primary" />
                  {c.url ? <a href={c.url} target="_blank" rel="noopener" class="font-medium hover:text-primary">{c.authority.name} <ArrowUpRight class="inline h-3 w-3" /></a> : <span class="font-medium">{c.authority.name}</span>}</div>
                <Show when={c.what}><p class="mt-1 text-sm">{c.what}</p></Show>
                <Show when={c.fees}><p class="mt-1 text-xs text-muted-foreground">Fees: {c.fees}</p></Show>
                <Show when={c.authority.contact}>
                  <div class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <Show when={c.authority.contact.phone}><a href={`tel:${c.authority.contact.phone}`} class="hover:text-primary"><Phone class="mr-1 inline h-3 w-3" />{c.authority.contact.phone}</a></Show>
                    <Show when={c.authority.contact.email}><a href={`mailto:${c.authority.contact.email}`} class="hover:text-primary"><Mail class="mr-1 inline h-3 w-3" />{c.authority.contact.email}</a></Show>
                    <Show when={c.authority.contact.address}><span><MapPin class="mr-1 inline h-3 w-3" />{c.authority.contact.address}</span></Show>
                    <Show when={c.authority.contact.hours}><span>{c.authority.contact.hours}</span></Show>
                  </div>
                </Show>
                <div class="mt-2 text-[11px] text-muted-foreground">Checked {c.checked ?? "—"} · <For each={c.sources}>{(src: any, i) => <>{i() ? " · " : ""}<a href={src.url} target="_blank" rel="noopener" class="text-primary hover:underline">{src.title ?? "source"}</a></>}</For></div>
              </li>)}</For></ul>
          </section>)}</For>

        <Show when={!q.data.sections.length}>
          <p class="text-muted-foreground">We haven't researched who handles what here yet.</p>
        </Show>

        <Show when={q.data.gaps.length}>
          <section class="space-y-2 rounded-3xl border border-dashed p-4" data-testid="guide-gaps"><h2 class="text-base font-semibold">Still to find</h2>
            <p class="text-sm text-muted-foreground">We haven't found an official source for these here yet.</p>
            <ul class="flex flex-wrap gap-2 text-sm"><For each={q.data.gaps}>{(g: any) => <li class="rounded-full border px-3 py-1">{g.label}</li>}</For></ul>
            <p class="text-sm"><Link to="/open/source" class="text-primary hover:underline">Add one →</Link></p>
          </section>
        </Show>
      </Show>
    </div>
  );
}
