/**
 * /progress: your explorer level, the milestones behind it, your badges and how you stand in the community, and the
 * nearest next steps. Encouraging by design: every page ends with somewhere new to go. Showing it to the community is
 * opt-in (Account › Privacy).
 */
import { useQuery } from "@tanstack/solid-query";
import { Link } from "@tanstack/solid-router";
import { For, Show } from "solid-js";
import { Award, Check, Lock, Medal, Sparkles } from "@lucide/solid";
import { get } from "~/lib/api";
import { useSession } from "~/lib/session";
import { PageHeader } from "~/components/Stat";

const TIER = { bronze: "bg-[#c98b4f]/15 text-[#a8672f]", silver: "bg-slate-400/15 text-slate-500", gold: "bg-amber-400/20 text-amber-600", platinum: "bg-cyan-400/15 text-cyan-600" } as const;
const pct = (a: number, b: number) => (b ? Math.max(0, Math.min(100, Math.round((100 * a) / b))) : 0);

export default function Progress() {
  const q = useQuery(() => ({ queryKey: ["progress"], queryFn: () => get("/api/v1/progress") }));
  const ses = useSession();
  const groups = (ms: any[]) => [...new Set(ms.map((m) => m.group))].map((g) => ({ g, items: ms.filter((m) => m.group === g) }));
  return (
    <div data-testid="progress">
      <PageHeader title="Progress" subtitle="Your explorer level, the milestones behind it, and where to go next." />
      <Show when={q.data}>{(d) => (
        <div class="space-y-6">
          <section class="night topo rounded-[28px] p-7 text-white ring-1 ring-white/10" data-testid="level">
            <div class="eyebrow text-mint">Level {d().level.n} of {d().levels.length}</div>
            <h2 class="font-display mt-1 text-4xl font-semibold">{d().level.name}</h2>
            <p class="mt-1 text-white/75">{d().level.pitch}</p>
            <div class="mt-5 h-3 overflow-hidden rounded-full bg-white/15">
              <div class="aurora h-full rounded-full" style={{ width: `${d().level.next ? pct(d().level.xp - d().level.floor, d().level.next.xp - d().level.floor) : 100}%` }} /></div>
            <p class="mt-2 text-sm text-white/75">{d().level.xp.toLocaleString()} XP
              <Show when={d().level.next}>{(n) => <> · {n().need.toLocaleString()} XP to <b class="text-white">{n().name}</b></>}</Show></p>
            <Show when={d().close.length}>
              <div class="mt-5 grid gap-2 sm:grid-cols-3" data-testid="next-steps">
                <For each={d().close}>{(c: any) => (
                  <div class="rounded-2xl bg-white/[0.07] p-3 ring-1 ring-white/10"><Sparkles class="h-4 w-4 text-mint" />
                    <div class="mt-1 text-sm font-semibold">{c.label}</div>
                    <div class="text-xs text-white/70">{c.need.toLocaleString()} to go · +{c.xp} XP</div></div>)}</For>
              </div>
            </Show>
          </section>

          <section class="rounded-[24px] border bg-card p-5 md:p-6">
            <h2 class="font-display text-2xl font-semibold"><Award class="mr-1 inline h-5 w-5 text-primary" />Badges</h2>
            <p class="mt-1 text-sm text-muted-foreground">Bronze, silver, gold and platinum for how you stand in the community (top half, quarter,
              tenth and hundredth), or for fixed milestones until the community is big enough to compare.</p>
            <div class="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3" data-testid="badges">
              <For each={d().badges}>{(b: any) => (
                <div class={`rounded-2xl border p-4 ${b.tier ? "" : "opacity-70"}`}>
                  <div class="flex items-center justify-between gap-2"><span class="font-semibold">{b.label}</span>
                    <span class={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${b.tier ? TIER[b.tier as keyof typeof TIER] : "bg-muted text-muted-foreground"}`}>{b.tier ?? "not yet"}</span></div>
                  <p class="mt-1 text-xs text-muted-foreground">{b.blurb}: {b.value.toLocaleString()} {b.unit}</p>
                  <Show when={b.ahead != null}><p class="mt-1 text-xs">Ahead of {Math.round(b.ahead * 100)}% of {b.members.toLocaleString()} members</p></Show>
                  <Show when={b.next}>{(n) => <p class="mt-1 text-xs text-muted-foreground"><span class="capitalize">{n().tier}</span> in {n().need.toLocaleString()} more</p>}</Show>
                </div>)}</For>
              <For each={d().special}>{(s: any) => (
                <div class="rounded-2xl border border-primary/40 bg-primary/5 p-4"><div class="flex items-center gap-2 font-semibold"><Medal class="h-4 w-4 text-primary" />{s.label}</div>
                  <p class="mt-1 text-xs text-muted-foreground">{s.blurb}: {s.value.toLocaleString()}</p></div>)}</For>
            </div>
          </section>

          <section class="rounded-[24px] border bg-card p-5 md:p-6">
            <h2 class="font-display text-2xl font-semibold">Milestones</h2>
            <div class="mt-4 grid gap-4 lg:grid-cols-2" data-testid="milestones">
              <For each={groups(d().milestones)}>{(g) => (
                <div><h3 class="text-sm font-semibold uppercase tracking-wider text-muted-foreground">{g.g}</h3>
                  <ul class="mt-2 space-y-1.5">
                    <For each={g.items}>{(m: any) => (
                      <li class="flex items-center gap-3 text-sm">
                        <span class={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${m.done ? "bg-good/15 text-good" : "bg-muted text-muted-foreground"}`}>
                          {m.done ? <Check class="h-3.5 w-3.5" /> : <Lock class="h-3 w-3" />}</span>
                        <span class={m.done ? "font-medium" : "text-muted-foreground"}>{m.label}</span>
                        <Show when={!m.done && m.progress && m.progress[1] > 1}>
                          <span class="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
                            <span class="h-1.5 w-20 overflow-hidden rounded-full bg-muted"><span class="block h-full bg-primary" style={{ width: `${pct(m.progress[0], m.progress[1])}%` }} /></span>
                            {m.progress[0]}/{m.progress[1]}</span></Show>
                        <Show when={m.done}><span class="ml-auto text-xs text-muted-foreground">+{m.xp} XP</span></Show>
                      </li>)}</For>
                  </ul></div>)}</For>
            </div>
          </section>

          <section class="rounded-[24px] border bg-card p-5 text-sm md:p-6">
            <h2 class="font-display text-2xl font-semibold">The levels</h2>
            <ol class="mt-3 grid gap-2 sm:grid-cols-3">
              <For each={d().levels}>{(l: any) => (
                <li class={`rounded-xl border px-3 py-2 ${l.n === d().level.n ? "border-primary bg-primary/5 font-semibold" : ""}`}>{l.n}. {l.name}
                  <span class="ml-1 text-xs text-muted-foreground">{l.xp.toLocaleString()} XP</span></li>)}</For>
            </ol>
            <p class="mt-4 text-muted-foreground">{(ses.data as any)?.user?.show_level
              ? "The community counts your level, and your public page shows your level and earned badges."
              : "Only you can see this. Turn on \"Show my explorer level and badges\" in "}
              <Show when={!(ses.data as any)?.user?.show_level}><Link to="/account" class="text-primary underline">Account › Privacy</Link> to join the community's levels.</Show></p>
          </section>
        </div>)}</Show>
    </div>
  );
}
