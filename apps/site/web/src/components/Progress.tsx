/**
 * Explorer levels and badges outside the Progress page: the shelf on a public explorer page (opted in), the community's
 * levels, and the teaser on Your story.
 */
import { useQuery } from "@tanstack/solid-query";
import { Link } from "@tanstack/solid-router";
import { For, Show } from "solid-js";
import { Medal } from "@lucide/solid";
import { get } from "~/lib/api";

const TIER: Record<string, string> = { bronze: "bg-[#c98b4f]/15 text-[#a8672f]", silver: "bg-slate-400/15 text-slate-500",
  gold: "bg-amber-400/20 text-amber-600", platinum: "bg-cyan-400/15 text-cyan-600" };

/** A public explorer's level and earned badges (only when they opted in; no values behind them). */
export function ProfileProgress(props: { p?: { level: { n: number; name: string }; badges: { id: string; label: string; tier: string }[]; special: { id: string; label: string }[]; milestones: number } | null }) {
  return (
    <Show when={props.p}>{(p) => (
      <section class="rounded-[24px] border bg-card p-5 md:p-6" data-testid="explorer-progress">
        <div class="eyebrow text-glow">Explorer level</div>
        <p class="font-display mt-2 text-2xl">Level {p().level.n} · <b>{p().level.name}</b> · {p().milestones} milestones</p>
        <div class="mt-3 flex flex-wrap gap-2">
          <For each={p().badges}>{(b) => <span class={`rounded-full px-3 py-1 text-xs font-semibold ${TIER[b.tier] ?? "bg-muted"}`}>{b.label} · <span class="capitalize">{b.tier}</span></span>}</For>
          <For each={p().special}>{(s) => <span class="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary"><Medal class="mr-1 inline h-3 w-3" />{s.label}</span>}</For>
        </div>
      </section>)}</Show>
  );
}

/** Explorer levels across members who opted in. */
export function CommunityLevels() {
  const q = useQuery(() => ({ queryKey: ["community-levels"], queryFn: () => get("/api/v1/community/levels"), staleTime: 300_000 }));
  return (
    <Show when={q.data?.members}>
      <section class="rounded-[24px] border bg-card p-5 md:p-6" data-testid="community-levels">
        <div class="eyebrow text-glow">Explorer levels</div>
        <p class="mt-1 text-sm text-muted-foreground">{q.data.members.toLocaleString()} explorers chose to show their level. From Local explorer to Legend, every new place counts.</p>
        <div class="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-9">
          <For each={q.data.levels}>{(l: any) => (
            <div class="rounded-xl border p-2 text-center"><div class="font-display text-xl font-semibold">{l.members}</div>
              <div class="text-[10px] leading-tight text-muted-foreground">{l.n}. {l.name}</div></div>)}</For>
        </div>
        <Show when={q.data.top.length}>
          <ol class="mt-4 grid gap-1 text-sm sm:grid-cols-2">
            <For each={q.data.top}>{(t: any, i) => (
              <li class="flex items-center gap-2"><span class="w-6 text-right text-muted-foreground">{i() + 1}.</span>
                <Link to="/users/$handle" params={{ handle: t.handle }} class="font-medium hover:underline">{t.name}</Link>
                <span class="text-xs text-muted-foreground">Level {t.level} · {t.title} · {t.badges} badges</span></li>)}</For>
          </ol>
        </Show>
        <p class="mt-3 text-xs text-muted-foreground">Opt in from <Link to="/account" class="text-primary underline">Account › Privacy</Link>.</p>
      </section>
    </Show>
  );
}

/** On Your story: your level and the next step, linking to Progress. */
export function ProgressTeaser() {
  const q = useQuery(() => ({ queryKey: ["progress"], queryFn: () => get("/api/v1/progress") }));
  return (
    <Show when={q.data}>{(d) => (
      <Link to="/progress" class="flex items-center justify-between gap-3 rounded-[24px] border bg-card p-5 transition hover:border-primary/40" data-testid="progress-teaser">
        <div><div class="font-semibold">Level {d().level.n} · {d().level.name}</div>
          <div class="text-sm text-muted-foreground">{d().badges.filter((b: any) => b.tier).length} badges · {d().milestones.filter((m: any) => m.done).length} milestones
            {d().close[0] ? ` · next: ${d().close[0].label}` : ""}</div></div>
        <span class="text-sm font-medium text-primary">Progress →</span>
      </Link>)}</Show>
  );
}
