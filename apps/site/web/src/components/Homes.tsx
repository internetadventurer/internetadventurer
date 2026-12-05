/** Places you've lived: each home as a card on a timeline (from the trip detector's month-by-month home). */
import { useQuery } from "@tanstack/solid-query";
import { Link } from "@tanstack/solid-router";
import { createMemo, For, Show } from "solid-js";
import { Home } from "@lucide/solid";
import { get } from "~/lib/api";
import { Flag } from "~/components/Flag";

const ym = (s: string) => { const [y, m] = s.split("-").map(Number); return y * 12 + (m - 1); };
const label = (s: string) => new Date(Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, 1)).toLocaleDateString("en", { month: "short", year: "numeric", timeZone: "UTC" });
const span = (months: number) => months >= 12 ? `${Math.round(months / 12 * 10) / 10} yr${months >= 18 ? "s" : ""}` : `${months} mo`;

/** Merge back-to-back periods in the same place and drop stays under two months (those are trips, not homes). */
export function homesOf(raw: any[]) {
  const out: any[] = [];
  for (const h of raw ?? []) {
    const last = out.at(-1);
    if (last && last.name === h.name && last.cc === h.cc) { last.to = h.to; continue; }
    out.push({ ...h });
  }
  return out.map((h, i) => ({ ...h, months: ym(h.to) - ym(h.from) + 1, now: i === out.length - 1 }))
    .filter((h) => h.months >= 2 || h.now);
}

/** The member's homes, fetched (for pages that don't already have the trips data). */
export function MyHomes(props: { class?: string }) {
  const q = useQuery(() => ({ queryKey: ["trips", "summary"], queryFn: () => get("/api/v1/trips", { view: "summary" }), staleTime: 300_000 }));
  return <Show when={q.data}>{(d) => <HomesTimeline homes={d().homes} class={props.class} />}</Show>;
}

export function HomesTimeline(props: { homes: any[]; title?: string; class?: string; compact?: boolean }) {
  const homes = createMemo(() => homesOf(props.homes ?? []));
  const total = createMemo(() => homes().reduce((a, h) => a + h.months, 0) || 1);
  return (
    <Show when={homes().length}>
      <section class={`band-navy rounded-[24px] p-5 md:p-6 ${props.class ?? ""}`} data-testid="homes">
        <div class="flex flex-wrap items-end justify-between gap-2">
          <div><div class="t-label text-sea"><Home class="mr-1 inline h-3.5 w-3.5" />Places you've lived</div>
            <h2 class="font-display mt-1 text-2xl font-semibold text-white md:text-3xl">{props.title ?? `${homes().length} home${homes().length === 1 ? "" : "s"}, ${span(total())}`}</h2></div>
          <Show when={!props.compact}><Link to="/story" class="text-sm font-medium text-sea hover:underline">Eras of your story →</Link></Show>
        </div>
        <div class="mt-4 flex h-2 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
          <For each={homes()}>{(h, i) => <span style={{ width: `${(100 * h.months) / total()}%` }} class={i() % 2 ? "bg-sea/60" : "bg-sea"} />}</For>
        </div>
        <ol class="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <For each={[...homes()].reverse()}>{(h) => (
            <li class={`rounded-2xl p-3 ring-1 ${h.now ? "bg-white/15 ring-sea/60" : "bg-white/5 ring-white/10"}`}>
              <div class="flex items-center gap-2 font-semibold text-white"><Flag cc={h.cc} />{h.name}
                <Show when={h.now}><span class="rounded-full bg-sea px-2 py-0.5 text-[10px] font-bold text-navy">Home now</span></Show></div>
              <div class="mt-0.5 text-xs text-white/65">{label(h.from)} – {h.now ? "now" : label(h.to)} · {span(h.months)}{h.country ? ` · ${h.country}` : ""}</div>
            </li>)}</For>
        </ol>
      </section>
    </Show>
  );
}
