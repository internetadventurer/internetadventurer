/**
 * /place/$slug/guide: "Working with this place". Who handles what here, in the order someone moving in or starting a
 * business needs it: moving, home and utilities, property, taxes, work, safety, getting around, outdoors, family and
 * records. Each item names the body, how to reach it and the official source it came from, with the date it was
 * checked. What we haven't found yet is listed, so anyone can add it.
 */
import { Link, useParams } from "@tanstack/solid-router";
import { useQuery } from "@tanstack/solid-query";
import { createSignal, For, Show } from "solid-js";
import { ArrowUpRight, BadgeCheck, Mail, MapPin, Phone } from "@lucide/solid";
import { errText, get, post } from "~/lib/api";
import { num, t, tOr } from "~/lib/i18n";
import { approved, LOGIN, useSession } from "~/lib/session";
import { PageHeader } from "~/components/Stat";
import { Skeleton } from "~/components/ui/skeleton";

const fmt = (v: any, unit?: string | null) => (typeof v === "number" ? `${num(v)}${unit ? ` ${unit}` : ""}` : Array.isArray(v) ? v.join(", ") : String(v ?? ""));

export default function PlaceGuide() {
  const params = useParams({ strict: false }) as () => { slug: string };
  const q = useQuery(() => ({ queryKey: ["place-guide", params().slug], queryFn: () => get(`/api/v1/public/place/${params().slug}/guide`) }));
  return (
    <div class="space-y-8" data-testid="place-guide">
      <Show when={q.data} fallback={<Show when={q.isError} fallback={<Skeleton class="h-64" />}><p class="text-muted-foreground">{t("guide.none")}</p></Show>}>
        <PageHeader eyebrow={t("guide.eyebrow")} title={t("guide.title", { place: q.data.place.name })}
          crumbs={<Link to="/place/$slug" params={{ slug: params().slug }} class="stamp">{q.data.place.name}</Link>}
          subtitle={t("guide.subtitle")} />

        <Show when={q.data.street_lookup}>
          <Link to="/places/street" class="inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm font-medium hover:border-primary/40" data-testid="guide-street">
            {t("guide.street")}</Link>
        </Show>
        <section class="grid gap-3 sm:grid-cols-3" data-testid="guide-summary">
          <div class="rounded-3xl border bg-card p-4"><div class="text-2xl font-semibold">{num(q.data.summary.authorities)}</div><div class="text-xs text-muted-foreground">{t("guide.authorities")}</div></div>
          <div class="rounded-3xl border bg-card p-4"><div class="text-2xl font-semibold">{num(q.data.summary.topics)}</div><div class="text-xs text-muted-foreground">{t("guide.topics")}</div></div>
          <div class="rounded-3xl border bg-card p-4"><div class="text-2xl font-semibold">{num(q.data.summary.gaps)}</div><div class="text-xs text-muted-foreground">{t("guide.gaps")}</div></div>
        </section>

        <Show when={q.data.facts.length}>
          <section class="space-y-2" data-testid="guide-facts"><h2 class="text-lg font-semibold">{t("guide.glance")}</h2>
            <dl class="grid gap-2 sm:grid-cols-2 lg:grid-cols-4"><For each={q.data.facts}>{(f: any) => (
              <div class="rounded-2xl border bg-card px-4 py-3"><dt class="text-xs text-muted-foreground">{f.label}</dt><dd class="font-medium">{fmt(f.value, f.unit)}</dd>
                <Show when={f.source}><dd class="text-[11px] text-muted-foreground">{f.url ? <a href={f.url} target="_blank" rel="noopener" class="hover:text-primary">{f.source}</a> : f.source}{f.as_of ? ` · ${f.as_of}` : ""}</dd></Show></div>)}</For></dl>
          </section>
        </Show>

        <nav class="flex flex-wrap gap-2 text-sm" aria-label={t("guide.sections")}>
          <For each={q.data.sections}>{(s: any) => <a href={`#${s.id}`} class="rounded-full border px-3 py-1 hover:border-primary/40">{tOr(`section.${s.id}.title`, s.title)}</a>}</For>
        </nav>

        <For each={q.data.sections}>{(s: any) => (
          <section id={s.id} class="space-y-3" data-testid={`guide-${s.id}`}>
            <div><h2 class="text-lg font-semibold">{tOr(`section.${s.id}.title`, s.title)}</h2><p class="text-sm text-muted-foreground">{tOr(`section.${s.id}.lead`, s.lead)}</p></div>
            <ul class="grid gap-3 lg:grid-cols-2"><For each={s.items}>{(c: any) => (
              <li class="rounded-3xl border bg-card p-4">
                <div class="flex flex-wrap items-baseline justify-between gap-2"><span class="font-semibold">{tOr(`topic.${c.topic}`, c.label)}</span><span class="text-xs capitalize text-muted-foreground">{c.authority.level}</span></div>
                <div class="mt-1 text-sm"><BadgeCheck class="mr-1 inline h-4 w-4 text-primary" />
                  {c.url ? <a href={c.url} target="_blank" rel="noopener" class="font-medium hover:text-primary">{c.authority.name} <ArrowUpRight class="inline h-3 w-3" /></a> : <span class="font-medium">{c.authority.name}</span>}</div>
                <Show when={c.what}><p class="mt-1 text-sm">{c.what}</p></Show>
                <Show when={c.fees}><p class="mt-1 text-xs text-muted-foreground">{t("guide.fees", { fees: c.fees })}</p></Show>
                <Show when={c.authority.contact}>
                  <div class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <Show when={c.authority.contact.phone}><a href={`tel:${c.authority.contact.phone}`} class="hover:text-primary"><Phone class="mr-1 inline h-3 w-3" />{c.authority.contact.phone}</a></Show>
                    <Show when={c.authority.contact.email}><a href={`mailto:${c.authority.contact.email}`} class="hover:text-primary"><Mail class="mr-1 inline h-3 w-3" />{c.authority.contact.email}</a></Show>
                    <Show when={c.authority.contact.address}><span><MapPin class="mr-1 inline h-3 w-3" />{c.authority.contact.address}</span></Show>
                    <Show when={c.authority.contact.hours}><span>{c.authority.contact.hours}</span></Show>
                  </div>
                </Show>
                <div class="mt-2 text-[11px] text-muted-foreground">{t("common.checked", { date: c.checked ?? "—" })} · <For each={c.sources}>{(src: any, i) => <>{i() ? " · " : ""}<a href={src.url} target="_blank" rel="noopener" class="text-primary hover:underline">{src.title ?? t("common.source")}</a></>}</For></div>
              </li>)}</For></ul>
          </section>)}</For>

        <Show when={!q.data.sections.length}>
          <p class="text-muted-foreground">{t("guide.notResearched")}</p>
        </Show>

        <Show when={q.data.gaps.length}>
          <section class="space-y-2 rounded-3xl border border-dashed p-4" data-testid="guide-gaps"><h2 class="text-base font-semibold">{t("guide.gapsTitle")}</h2>
            <p class="text-sm text-muted-foreground">{t("guide.gapsLead")}</p>
            <ul class="flex flex-wrap gap-2 text-sm"><For each={q.data.gaps}>{(g: any) => <li class="rounded-full border px-3 py-1">{g.label}</li>}</For></ul>
          </section>
        </Show>
        <Suggest place={q.data.place.id} topics={q.data.topics ?? []} />
      </Show>
    </div>
  );
}

/** Add who handles a topic here, with its official source; an editor reviews it (server/features/contribute.ts). */
function Suggest(p: { place: string; topics: { id: string; label: string }[] }) {
  const ses = useSession();
  const [topic, setTopic] = createSignal(p.topics[0]?.id ?? "");
  const [sent, setSent] = createSignal(false);
  const [err, setErr] = createSignal("");
  const submit = async (e: SubmitEvent) => {
    e.preventDefault(); setErr("");
    const f = new FormData(e.currentTarget as HTMLFormElement);
    try { await post(`/api/v1/places/${p.place}/guide-suggest`, { ...Object.fromEntries(f), topic: topic() }); setSent(true); }
    catch (x) { setErr(errText(x)); }
  };
  const field = "w-full rounded-2xl border bg-background px-3 py-2 text-sm";
  return (
    <section class="space-y-3 rounded-3xl border p-5" data-testid="guide-suggest">
      <div><h2 class="text-lg font-semibold">{t("guide.suggestTitle")}</h2><p class="text-sm text-muted-foreground">{t("guide.suggestLead")}</p></div>
      <Show when={approved(ses.data)} fallback={<a href={LOGIN} class="text-sm text-primary hover:underline">{t("guide.suggestSignIn")}</a>}>
        <Show when={!sent()} fallback={<p class="text-sm font-medium" role="status" data-testid="guide-suggest-sent">{t("guide.suggestSent")}</p>}>
          <form onSubmit={submit} class="grid gap-3 sm:grid-cols-2">
            <label class="space-y-1 text-sm">{t("guide.suggestTopic")}
              <select class={field} value={topic()} onChange={(e) => setTopic(e.currentTarget.value)} required data-testid="guide-suggest-topic">
                <For each={p.topics}>{(x) => <option value={x.id}>{tOr(`topic.${x.id}`, x.label)}</option>}</For></select></label>
            <label class="space-y-1 text-sm">{t("guide.suggestAuthority")}<input name="authority" class={field} required minlength={2} maxlength={160} data-testid="guide-suggest-authority" /></label>
            <label class="space-y-1 text-sm sm:col-span-2">{t("guide.suggestWhat")}<input name="what" class={field} maxlength={500} /></label>
            <label class="space-y-1 text-sm">{t("guide.suggestPhone")}<input name="phone" type="tel" class={field} maxlength={40} /></label>
            <label class="space-y-1 text-sm">{t("guide.suggestWebsite")}<input name="website" type="url" class={field} placeholder="https://" /></label>
            <label class="space-y-1 text-sm sm:col-span-2">{t("guide.suggestSource")}<input name="source_url" type="url" class={field} required placeholder="https://" data-testid="guide-suggest-source" /></label>
            <div class="sm:col-span-2"><button type="submit" class="rounded-2xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground" data-testid="guide-suggest-send">{t("guide.suggestSend")}</button></div>
            <Show when={err()}><p class="text-sm text-destructive sm:col-span-2" role="alert">{err()}</p></Show>
          </form>
        </Show>
      </Show>
    </section>
  );
}
