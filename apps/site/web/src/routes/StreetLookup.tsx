/**
 * /places/street: type a US address and see who serves it and what it's like: where it is (state, county, city, tract),
 * its districts, who supplies power and water and takes the trash (from the authorities archive), flood and other
 * hazards (live from public services), and links to internet providers. The address is sent in a POST body and never
 * stored, logged or cached; the page keeps it only in memory.
 */
import { Link } from "@tanstack/solid-router";
import { useMutation } from "@tanstack/solid-query";
import { createSignal, For, Show } from "solid-js";
import { ArrowUpRight, BadgeCheck, CircleAlert, MapPin, Phone, Search } from "@lucide/solid";
import { errText, post } from "~/lib/api";
import { PageHeader } from "~/components/Stat";
import { t, tOr } from "~/lib/i18n";

export default function StreetLookup() {
  const [address, setAddress] = createSignal("");
  const m = useMutation(() => ({ mutationFn: (a: string) => post("/api/v1/public/street", { address: a }) }));
  const submit = (e: Event) => { e.preventDefault(); if (address().trim()) m.mutate(address().trim()); };
  return (
    <div class="space-y-8" data-testid="street-lookup">
      <PageHeader eyebrow={t("street.eyebrow")} title={t("street.title")} subtitle={t("street.subtitle")} />
      <form onSubmit={submit} class="flex flex-col gap-2 sm:flex-row" role="search">
        <label for="street-address" class="sr-only">{t("street.label")}</label>
        <input id="street-address" data-testid="street-address" value={address()} onInput={(e) => setAddress(e.currentTarget.value)} autocomplete="street-address"
          placeholder="1053 20th Pl, Vero Beach, FL" class="min-w-0 flex-1 rounded-2xl border bg-card px-4 py-3" maxlength={200} />
        <button type="submit" class="inline-flex items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-3 font-medium text-primary-foreground disabled:opacity-60" disabled={m.isPending}>
          <Search class="h-4 w-4" />{m.isPending ? t("street.looking") : t("street.lookUp")}</button>
      </form>
      <Show when={m.isError}><p class="flex items-center gap-2 text-sm text-destructive" role="alert"><CircleAlert class="h-4 w-4" />{errText(m.error)}</p></Show>
      <Show when={m.data}>{(r) => <Answer r={r()} />}</Show>
    </div>
  );
}

function Answer(p: { r: any }) {
  const r = () => p.r;
  return (
    <div class="space-y-6" data-testid="street-answer">
      <section class="rounded-3xl border bg-card p-5">
        <div class="flex items-start gap-2"><MapPin class="mt-1 h-5 w-5 text-primary" /><div>
          <div class="text-lg font-semibold" data-testid="street-matched">{r().address}</div>
          <div class="text-sm text-muted-foreground">{[r().where.place?.name, r().where.county?.name, r().where.state?.name].filter(Boolean).join(" · ")}{r().where.tract ? ` · ${r().where.tract.name}` : ""}</div>
          <div class="mt-2 flex flex-wrap gap-2 text-sm">
            <Show when={r().pages.city}><Link to="/place/$slug/guide" params={{ slug: r().pages.city.slug }} class="rounded-full border px-3 py-1 hover:border-primary/40">{t("street.workingWith", { place: r().pages.city.name })}</Link></Show>
            <Show when={r().pages.state}><Link to="/place/$slug/guide" params={{ slug: r().pages.state.slug }} class="rounded-full border px-3 py-1 hover:border-primary/40">{t("street.workingWith", { place: r().pages.state.name })}</Link></Show>
          </div>
        </div></div>
      </section>

      <section class="space-y-3" data-testid="street-services"><h2 class="text-lg font-semibold">{t("street.serves")}</h2>
        <Show when={r().services.length} fallback={<p class="text-sm text-muted-foreground">{t("street.noServices")} <Link to="/open/contribute" class="text-primary hover:underline">{t("street.helpAdd")}</Link></p>}>
          <ul class="grid gap-3 lg:grid-cols-2"><For each={r().services}>{(c: any) => <Card c={c} />}</For></ul>
        </Show>
        <ul class="space-y-1 text-sm"><For each={r().links}>{(l: any) => (
          <li><a href={l.url} target="_blank" rel="noopener" class="text-primary hover:underline">{l.label} <ArrowUpRight class="inline h-3 w-3" /></a> <span class="text-xs text-muted-foreground">({l.source}, {t("common.newTab")})</span></li>)}</For></ul>
      </section>

      <Show when={r().safety.length}>
        <section class="space-y-3" data-testid="street-safety"><h2 class="text-lg font-semibold">{t("street.safety")}</h2>
          <ul class="grid gap-3 lg:grid-cols-2"><For each={r().safety}>{(c: any) => <Card c={c} />}</For></ul></section>
      </Show>

      <section class="space-y-3" data-testid="street-answers"><h2 class="text-lg font-semibold">{t("street.live")}</h2>
        <ul class="grid gap-3 sm:grid-cols-2"><For each={r().answers}>{(a: any) => (
          <li class="rounded-3xl border bg-card p-4" data-testid={`street-${a.id}`}>
            <div class="text-xs text-muted-foreground">{a.group}</div><div class="font-semibold">{a.label}</div>
            <Show when={a.status === "ok"}><ul class="mt-1 text-sm"><For each={a.items}>{(i: any) => <li><span class="font-medium">{i.name}</span>{i.detail ? <span class="text-muted-foreground"> · {i.detail}</span> : null}{i.basis ? <span class="text-muted-foreground"> · {t(`street.basis.${i.basis}` as any)}</span> : null}</li>}</For></ul></Show>
            <Show when={a.status === "ok" && a.noteKey}><p class="mt-1 text-xs text-muted-foreground" data-testid={`street-note-${a.id}`}>{t(`street.note.${a.noteKey}` as any)}</p></Show>
            <Show when={a.status === "none"}><p class="mt-1 text-sm text-muted-foreground" data-testid={`street-note-${a.id}`}>{a.noteKey ? t(`street.note.${a.noteKey}` as any) : t("street.nothing")}</p></Show>
            <Show when={a.status === "error"}><p class="mt-1 text-sm text-muted-foreground">{a.note}</p></Show>
            <a href={a.source.url} target="_blank" rel="noopener" class="mt-2 inline-block text-[11px] text-primary hover:underline">{a.source.name}</a>
          </li>)}</For></ul>
      </section>

      <Show when={r().districts.length}>
        <section class="space-y-2" data-testid="street-districts"><h2 class="text-lg font-semibold">{t("street.districts")}</h2>
          <dl class="grid gap-2 sm:grid-cols-2"><For each={r().districts}>{(d: any) => <div class="rounded-2xl border bg-card px-4 py-3"><dt class="text-xs text-muted-foreground">{d.kind}</dt><dd class="font-medium">{d.name}</dd></div>}</For></dl>
          <p class="text-[11px] text-muted-foreground">{t("street.fromCensus")}</p>
        </section>
      </Show>
    </div>
  );
}

function Card(p: { c: any }) {
  return (
    <li class="rounded-3xl border bg-card p-4">
      <div class="flex flex-wrap items-baseline justify-between gap-2"><span class="font-semibold">{tOr(`topic.${p.c.topic}`, p.c.label)}</span><span class="text-xs capitalize text-muted-foreground">{p.c.authority.level}</span></div>
      <div class="mt-1 text-sm"><BadgeCheck class="mr-1 inline h-4 w-4 text-primary" />
        {p.c.url ? <a href={p.c.url} target="_blank" rel="noopener" class="font-medium hover:text-primary">{p.c.authority.name} <ArrowUpRight class="inline h-3 w-3" /></a> : <span class="font-medium">{p.c.authority.name}</span>}</div>
      <Show when={p.c.what}><p class="mt-1 text-sm">{p.c.what}</p></Show>
      <Show when={p.c.authority.contact?.phone}><a href={`tel:${p.c.authority.contact.phone}`} class="mt-1 inline-block text-xs text-muted-foreground hover:text-primary"><Phone class="mr-1 inline h-3 w-3" />{p.c.authority.contact.phone}</a></Show>
      <div class="mt-2 text-[11px] text-muted-foreground">{t("common.checked", { date: p.c.checked ?? "—" })} · <For each={p.c.sources}>{(s: any, i) => <>{i() ? " · " : ""}<a href={s.url} target="_blank" rel="noopener" class="text-primary hover:underline">{s.title ?? t("common.source")}</a></>}</For></div>
    </li>
  );
}
