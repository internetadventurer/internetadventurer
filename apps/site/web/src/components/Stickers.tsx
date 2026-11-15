/** Swarm stickers: a sticker chip, your collection (with rarity), and the community boards (rarest / most collected). */
import { useQuery } from "@tanstack/solid-query";
import { Link } from "@tanstack/solid-router";
import { createSignal, For, Show } from "solid-js";
import { get } from "~/lib/api";
import { date, n } from "~/lib/utils";

const rarityLabel = (holders: number, collectors: number) => {
  if (!collectors) return null;
  const p = holders / collectors;
  return holders <= 1 ? "Only you" : p <= 0.1 ? "Ultra rare" : p <= 0.25 ? "Rare" : p <= 0.5 ? "Uncommon" : "Common";
};

/** A sticker image; if Foursquare's CDN fails, the archived copy (kept for resilience) takes over. */
function StickerImg(props: { image?: string | null; name: string; size?: number; id?: string }) {
  const s = () => props.size ?? 48;
  const fallback = (e: Event) => { const img = e.currentTarget as HTMLImageElement;
    if (props.id && !img.dataset.archived) { img.dataset.archived = "1"; img.src = `/api/v1/public/media/sticker/${encodeURIComponent(props.id)}`; } };
  return (
    <Show when={props.image} fallback={<div class="grid place-items-center rounded-full bg-muted text-xs" style={{ width: `${s()}px`, height: `${s()}px` }}>{props.name.slice(0, 2)}</div>}>
      <img src={props.image!} alt={props.name} title={props.name} loading="lazy" referrerpolicy="no-referrer" onError={fallback}
        style={{ width: `${s()}px`, height: `${s()}px` }} class="object-contain drop-shadow" />
    </Show>
  );
}

/** Your Swarm sticker collection: most used, rarest among explorers, and the ones still to unlock. */
export function MyStickers() {
  const q = useQuery(() => ({ queryKey: ["stickers"], queryFn: () => get("/api/v1/stickers"), staleTime: 300_000 }));
  const [view, setView] = createSignal<"used" | "rarest" | "missing">("used");
  return (
    <Show when={q.data?.total}>
      {(_) => { const d = q.data!;
        const rows = () => view() === "rarest" ? [...d.stickers].sort((a: any, b: any) => a.holders - b.holders || a.uses - b.uses)
          : view() === "missing" ? d.missing : d.stickers;
        return (
          <section class="rounded-[24px] border bg-card p-5 md:p-6" data-testid="my-stickers">
            <div class="flex flex-wrap items-end justify-between gap-3">
              <div><div class="eyebrow text-glow">Swarm stickers</div>
                <h2 class="font-display mt-1 text-3xl font-semibold">{n(d.total)} stickers unlocked · used {n(d.uses)} times</h2>
                <p class="text-sm text-muted-foreground">Rarity is how many of {n(d.collectors)} explorers have each one.
                  {d.unlocked_from === "checkins" ? " Counted from your checkins: Foursquare doesn't share the unlocked list for your account." : ""}</p></div>
              <div class="flex gap-1.5" role="tablist">
                <For each={[["used", "Unlocked"], ["rarest", "Rarest"], ["missing", `Still to unlock (${d.missing.length})`]] as const}>{([k, l]) => (
                  <button role="tab" aria-selected={view() === k ? "true" : "false"} onClick={() => setView(k)}
                    class={`rounded-full px-3 py-1.5 text-xs font-medium ${view() === k ? "aurora" : "ring-1 ring-border text-muted-foreground hover:bg-muted"}`}>{l}</button>
                )}</For>
              </div>
            </div>
            <div class="mt-5 grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
              <For each={rows()} fallback={<p class="col-span-full text-sm text-muted-foreground">Nothing here yet.</p>}>{(s: any) => (
                <div class={`flex flex-col items-center rounded-2xl border p-3 text-center ${view() === "missing" ? "opacity-60 grayscale" : ""}`}
                  title={(view() === "missing" ? s.tease : s.unlock) ?? s.name}>
                  <StickerImg id={s.id} image={s.image} name={s.name} size={56} />
                  <div class="mt-2 line-clamp-1 text-xs font-semibold">{s.name}</div>
                  <Show when={view() !== "missing"} fallback={<div class="line-clamp-2 text-[10px] text-muted-foreground">{s.tease ?? `${s.holders} explorers`}</div>}>
                    <div class="text-[10px] text-muted-foreground">{s.uses ? `${n(s.uses)}× · since ${date(s.first_at)}` : "unlocked · never used"}</div>
                    <span class="mt-1 rounded-full bg-ok-soft px-2 py-0.5 text-[10px] font-semibold text-ok-fg">{rarityLabel(s.holders, d.collectors)}</span>
                  </Show>
                </div>
              )}</For>
            </div>
          </section>
        ); }}
    </Show>
  );
}

/** Community sticker boards: rarest stickers (and who has them) and the most collected. */
export function CommunityStickers() {
  const q = useQuery(() => ({ queryKey: ["community-stickers"], queryFn: () => get("/api/v1/community/stickers"), staleTime: 300_000 }));
  const [view, setView] = createSignal<"rarest" | "popular">("rarest");
  return (
    <Show when={(q.data?.rarest ?? []).length}>
      <section class="rounded-[24px] border bg-card p-5 md:p-6" data-testid="community-stickers">
        <div class="flex flex-wrap items-end justify-between gap-3">
          <div><div class="eyebrow text-glow">Stickers</div>
            <h2 class="font-display mt-1 text-3xl font-semibold">{view() === "rarest" ? "Rarest stickers" : "Most collected stickers"}</h2>
            <p class="text-sm text-muted-foreground">{n(q.data!.known)} stickers seen across {n(q.data!.collectors)} explorers.</p></div>
          <div class="flex gap-1.5" role="tablist">
            <For each={[["rarest", "Rarest"], ["popular", "Most collected"]] as const}>{([k, l]) => (
              <button role="tab" aria-selected={view() === k ? "true" : "false"} onClick={() => setView(k)}
                class={`rounded-full px-3 py-1.5 text-xs font-medium ${view() === k ? "aurora" : "ring-1 ring-border text-muted-foreground hover:bg-muted"}`}>{l}</button>
            )}</For>
          </div>
        </div>
        <div class="mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <For each={view() === "rarest" ? q.data!.rarest : q.data!.popular}>{(s: any) => (
            <div class="flex items-center gap-3 rounded-2xl border px-3 py-2.5">
              <StickerImg id={s.id} image={s.image} name={s.name} size={44} />
              <div class="min-w-0 flex-1">
                <div class="truncate text-sm font-semibold">{s.name}</div>
                <div class="text-xs text-muted-foreground">{n(s.holders)} explorer{s.holders === 1 ? "" : "s"} ({s.pct}%) · used {n(s.uses)}×</div>
                <Show when={(s.explorers ?? []).length}>
                  <div class="mt-1 flex flex-wrap gap-1">
                    <For each={s.explorers}>{(e: any) => (
                      <Link to="/u/$handle" params={{ handle: e.handle }} class="rounded-full bg-muted px-2 py-0.5 text-[10px] hover:text-primary">{e.name}</Link>
                    )}</For>
                  </div>
                </Show>
              </div>
            </div>
          )}</For>
        </div>
      </section>
    </Show>
  );
}

/** A public profile's sticker shelf: favourites and their rarest. */
export function ProfileStickers(props: { s: { total: number; used?: number; unlocked?: any[]; favourites: any[]; rarest: any[] } | null | undefined }) {
  return (
    <Show when={props.s?.total}>
      <section class="rounded-[24px] border bg-card p-5 md:p-6" data-testid="explorer-stickers">
        <div class="eyebrow text-glow">Stickers</div>
        <p class="font-display mt-2 text-2xl"><b>{n(props.s!.total)}</b> Swarm stickers unlocked
          <Show when={props.s!.used != null}><span class="text-base text-muted-foreground"> · {n(props.s!.used!)} used on checkins</span></Show></p>
        <div class="mt-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Rarest</div>
        <div class="mt-2 flex flex-wrap gap-3">
          <For each={props.s!.rarest}>{(x: any) => (
            <div class="flex flex-col items-center text-center" title={`${x.name} · ${x.holders} explorer${x.holders === 1 ? "" : "s"}`}>
              <StickerImg id={x.id} image={x.image} name={x.name} size={52} />
              <span class="mt-1 max-w-[5rem] truncate text-[10px]">{x.name}</span>
            </div>
          )}</For>
        </div>
        <Show when={(props.s!.unlocked ?? []).length}>
          <div class="mt-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Unlocked</div>
          <div class="mt-2 flex flex-wrap gap-2" data-testid="explorer-unlocked">
            <For each={props.s!.unlocked}>{(x: any) => <StickerImg id={x.id} image={x.image} name={x.name} size={36} />}</For>
          </div>
        </Show>
        <div class="mt-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Favourites</div>
        <div class="mt-2 flex flex-wrap gap-2">
          <For each={props.s!.favourites}>{(x: any) => (
            <div class="relative" title={`${x.name} · used ${x.uses}×`}>
              <StickerImg id={x.id} image={x.image} name={x.name} size={40} />
              <span class="absolute -bottom-1 -right-1 rounded-full bg-card px-1 text-[9px] font-bold ring-1 ring-border">{x.uses}</span>
            </div>
          )}</For>
        </div>
      </section>
    </Show>
  );
}
